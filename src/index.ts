/**
 * `dsh-observe` — the observability exporter for DeepSeek Harness: turns
 * the `session/event` stream into OTLP/HTTP traces + metrics and Langfuse
 * observations. Turn/step lifecycle spans, tool-call spans (duration,
 * status, derived retries), LLM generation spans with sanitized
 * prompt/completion, and per-model token and cost metrics; async batching,
 * a bounded durable offline buffer (storage-domain), retry with backoff,
 * and a pre-send sanitization layer. Off by default — `enabled: true` plus
 * at least one backend is an explicit opt-in.
 *
 * Function plugin — no default export (the Loader unwraps
 * `exports.default ?? exports`, and a stray default would discard
 * `name`/`inject`/`Config`/`apply`).
 * @module dsh-observe
 */

import type { Context } from '@deepseek-ai/cordis'
import type { Domain } from '@deepseek-ai/dsh-storage-domain'
import type { Session, SessionEvent } from '@deepseek-ai/dsh-session'
import { Config, resolveConfig } from './config.ts'
import type { ExportRecord, MetricRecord, SpanRecord } from './model.ts'
import { observeDomainSpec, openSpool, DroppingSpool, type ObserveDomainSpec, type SpoolSurface } from './spool.ts'
import { OtlpSink, LangfuseSink } from './sinks.ts'
import { Pipeline } from './pipeline.ts'
import { Collector } from './collector.ts'
import type { TokenMeterService } from './collector.ts'
import { observeRemotePlugin } from './remote.ts'
import type { ObserveStatus } from './wire.ts'

export const name = 'observe'
/** The durable offline buffer needs the host's storage-domain facility. */
export const inject = ['storageDomain']

export { Config, resolveConfig } from './config.ts'
export type { ResolvedConfig, PricingRule, SanitizeConfig, BatchConfig, RetryConfig, OtlpConfig, LangfuseConfig } from './config.ts'
export { VERSION } from './version.ts'
export { REDACTED, sanitizeJson, sanitizeJsonText, sanitizeText, truncate } from './sanitize.ts'
/** Service Definition — the public wire contract: span/metric/export records and the remote ObserveStatus interface. */
export type { SpanRecord, MetricRecord, ExportRecord, TokenCounts, SpanKind } from './model.ts'
export type { ObserveStatus, ObserveSetEnabledResult } from './wire.ts'
export {
  OTEL_GENAI_SEMCONV_SNAPSHOT,
  SUPPORTED_SEMCONV_SNAPSHOTS,
  WAL_FILE_MODE,
  isRestrictedWalMode,
  resolveGenAiMessageCapture,
  deduplicateRootSpanTokens,
  classifySubprocessSpanStatus,
  DualCapQueue,
} from './semconv.ts'
export type { GenAiSemConvSnapshot } from './semconv.ts'

/**
 * Mount the exporter. The resolved config is validated first (fail loud);
 * with `enabled: false` the plugin registers nothing and stays inert.
 * @param ctx - the plugin context (host).
 * @param config - raw plugin config.
 * @returns resolution after the offline-buffer domain is open.
 */
export async function apply(ctx: Context, config: Config = {}): Promise<void> {
  const fiber = ctx.fiber as { isDisposed?: boolean; isLive?: boolean; uid?: number | null; signal?: AbortSignal } | undefined
  const isFiberDead = (): boolean =>
    fiber?.isDisposed === true ||
    (typeof fiber?.isLive === 'boolean' ? !fiber.isLive : fiber?.uid === null) ||
    fiber?.signal?.aborted === true
  if (isFiberDead()) return
  const resolved = resolveConfig(config)
  const logger = ctx.logger('observe')
  if (!resolved.enabled) {
    logger.info('disabled: enabled is false — no session data is captured or exported')
    return
  }

  // The runtime kill switch, flippable through the optional Typert remote.
  let enabled = true
  const isEnabled = () => enabled

  const otlpSink = resolved.otlp === undefined ? undefined : new OtlpSink(resolved.otlp, logger)

  /**
   * Structural face of the optional (experimental) `inspector` service. Read
   * structurally on purpose: the service is experimental and must never be
   * injected, and it is an extra outlet beside the OTLP sink, never the only
   * one.
   */
  interface InspectorLike {
    publish(topic: string, payload: unknown, monotonicMs?: number): void
  }
  const inspector = ctx.get('inspector') as InspectorLike | undefined
  const publishInspector = (topic: string, payload: unknown): void => {
    if (inspector === undefined || typeof inspector.publish !== 'function') return
    try {
      inspector.publish(topic, payload)
    } catch {
      // Diagnostics must never break the export hot path.
    }
  }

  const recordMetric = (metric: MetricRecord): void => {
    if (!isEnabled()) return
    otlpSink?.recordMetric(metric)
    publishInspector('observe.metric', metric)
  }

  // The durable offline buffer. Opening the domain can fail — storageDomain is
  // single-open per name, so a hot reload that races the previous instance's
  // close fails the second open — and failing the whole mount over a
  // best-effort buffer would take the exporter down with it. A failed open
  // degrades to a dropping spool with one warning; a disposal that lands while
  // the open is in flight closes the freshly opened handle immediately, or the
  // single-open reservation leaks into the next mount (A02).
  let domain: Domain<ObserveDomainSpec> | undefined
  let spool: SpoolSurface = new DroppingSpool()
  try {
    const opened = await ctx.storageDomain.open(observeDomainSpec)
    if (isFiberDead()) {
      await opened.close()
      return
    }
    domain = opened
    spool = openSpool(
      opened,
      resolved.batch.maxBufferRecords,
      count => recordMetric({
        name: 'observe.dropped',
        kind: 'counter',
        unit: 'records',
        value: count,
        attributes: { reason: 'buffer_overflow' },
      }),
      count => {
        logger.warn(`spool: ${count} stored record(s) failed validation and were dropped`)
      },
    )
  } catch (error) {
    logger.warn(
      `offline buffer unavailable (${error instanceof Error ? error.message : String(error)}); `
      + 'continuing without the durable spool — spilled records are dropped instead of persisted',
    )
  }

  const pipelines: Pipeline[] = []
  if (otlpSink !== undefined) {
    pipelines.push(new Pipeline({
      name: 'otlp',
      sink: otlpSink,
      spool,
      batch: resolved.batch,
      retry: resolved.retry,
      logger,
      isEnabled,
      onMetric: recordMetric,
    }))
  }
  if (resolved.langfuse !== undefined) {
    pipelines.push(new Pipeline({
      name: 'langfuse',
      sink: new LangfuseSink(resolved.langfuse, logger),
      spool,
      batch: resolved.batch,
      retry: resolved.retry,
      logger,
      isEnabled,
      onMetric: recordMetric,
    }))
  }

  const onSpan = (span: SpanRecord): void => {
    const record: ExportRecord = { kind: 'span', span }
    for (const pipeline of pipelines) pipeline.push(record)
  }

  const collector = new Collector(
    resolved,
    () => ctx.get('tokenMeter') as unknown as TokenMeterService | undefined,
    onSpan,
    recordMetric,
    logger,
  )

  // One effect owns every timer, the event subscriptions, and the teardown
  // order: stop the timers and unsubscribe first (so no event reaches the
  // collector after disposal), final-flush the pipelines (spilling failures
  // to the durable buffer), then close the domain. Keeping the listeners
  // inside the effect is what makes a mid-apply disposal safe: a listener
  // registered outside it would throw INACTIVE_EFFECT and take the remaining
  // registrations with it (A02).
  ctx.effect(() => {
    const fiber = (ctx as { fiber?: { isDisposed?: boolean; signal?: AbortSignal; task?: <T>(p: PromiseLike<T>) => PromiseLike<T> } }).fiber
    const trackTask = <T>(p: PromiseLike<T>): void => {
      if (typeof fiber?.task === 'function') fiber.task(p)
    }
    const timers: ReturnType<typeof setInterval>[] = [
      setInterval(() => {
        if (fiber?.isDisposed || fiber?.signal?.aborted) return
        for (const pipeline of pipelines) trackTask(pipeline.tick())
      }, resolved.batch.flushIntervalMs),
      setInterval(() => {
        if (fiber?.isDisposed || fiber?.signal?.aborted) return
        for (const pipeline of pipelines) trackTask(pipeline.drainSpool())
      }, resolved.batch.bufferRetryIntervalMs),
      ...(otlpSink === undefined
        ? []
        : [setInterval(() => {
            if (fiber?.isDisposed || fiber?.signal?.aborted) return
            trackTask(otlpSink.flushMetrics())
          }, resolved.batch.flushIntervalMs)]),
    ]
    for (const timer of timers) timer.unref?.()

    // Consumer — consumes the harness session/event stream (and the optional
    // tokenMeter) and feeds the export pipeline.
    const offEvent = ctx.on('session/event', (session: Session, event: SessionEvent) => {
      if (fiber?.isDisposed || fiber?.signal?.aborted) return
      try {
        collector.handleEvent(session, event)
      } catch (error) {
        logger.warn(`session "${session.id}": event handling failed: ${error instanceof Error ? error.message : String(error)}`)
      }
    })

    // Best-effort kick: the session-flush durability checkpoint must not wait
    // on a remote observability backend, so exports run in the background.
    const offFlush = ctx.on('session/flush', () => {
      if (fiber?.isDisposed || fiber?.signal?.aborted) return
      for (const pipeline of pipelines) pipeline.kick()
    })

    const offDisposed = ctx.on('session/disposed', (session: Session) => {
      if (fiber?.isDisposed || fiber?.signal?.aborted) return
      try {
        collector.handleSessionDisposed(session)
      } catch (error) {
        logger.warn(`session "${session.id}": disposal handling failed: ${error instanceof Error ? error.message : String(error)}`)
      }
      for (const pipeline of pipelines) pipeline.kick()
    })

    return async () => {
      for (const timer of timers) clearInterval(timer)
      offEvent()
      offFlush()
      offDisposed()
      await Promise.all(pipelines.map(pipeline => pipeline.dispose()))
      await domain?.close()
    }
  })

  if (resolved.remote) {
    // Service Provider — registers the optional Typert remote service (observe/status, observe/setEnabled) via ctx.plugin.
    const depthOf = (backend: 'otlp' | 'langfuse'): number =>
      pipelines.find(pipeline => pipeline.name === backend)?.depth ?? 0
    await ctx.plugin(observeRemotePlugin({
      getStatus: (): ObserveStatus => ({
        enabled,
        backends: {
          otlp: resolved.otlp !== undefined,
          langfuse: resolved.langfuse !== undefined,
        },
        queueDepth: { otlp: depthOf('otlp'), langfuse: depthOf('langfuse') },
        spool: spool.counts(),
      }),
      setEnabled: (value: boolean) => {
        enabled = value
        logger.info(value ? 'exporting re-enabled' : 'exporting disabled (kill switch): new records are dropped until re-enabled')
        if (value) {
          for (const pipeline of pipelines) pipeline.kick()
        }
      },
    }))
  }
}
