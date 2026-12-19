/**
 * v2.0 P0 telemetry safeguards for `dsh-observe`:
 * - Locks OTel GenAI Semantic Convention snapshot (`v1.40` / `v1.42`).
 * - Prevents 2x root-span token double-counting by aggregating leaf `llm` spans only.
 * - Enforces `gen_ai.input.messages` / `gen_ai.output.messages` opt-in OFF by default.
 * - Marks non-zero subprocess exit codes or signal terminations as OTel `ERROR`.
 * - Provides a bounded dual-cap queue (`maxRecords` AND `maxBytes`) + WAL `0o600` mode.
 *
 * @module dsh-observe/semconv
 */

import type { SpanRecord, TokenCounts } from './model.ts'

/** Pinned OpenTelemetry GenAI Semantic Conventions snapshot version. */
export const OTEL_GENAI_SEMCONV_SNAPSHOT = 'v1.40' as const

export const SUPPORTED_SEMCONV_SNAPSHOTS = ['v1.40', 'v1.42'] as const
export type GenAiSemConvSnapshot = (typeof SUPPORTED_SEMCONV_SNAPSHOTS)[number]

/** Required file permission mode for durable WAL / spool files on POSIX (`0600`). */
export const WAL_FILE_MODE = 0o600

/** Check whether a POSIX file mode restricts access strictly to owner read/write (`0600`). */
export function isRestrictedWalMode(mode: number): boolean {
  return (mode & 0o777) === WAL_FILE_MODE
}

/**
 * Resolve opt-in capture for `gen_ai.input.messages` / `gen_ai.output.messages`.
 * Privacy default: OFF unless explicitly opted in.
 */
export function resolveGenAiMessageCapture(optIn?: {
  readonly captureInputMessages?: boolean
  readonly captureOutputMessages?: boolean
}): { readonly inputMessages: boolean; readonly outputMessages: boolean } {
  return {
    inputMessages: optIn?.captureInputMessages === true,
    outputMessages: optIn?.captureOutputMessages === true,
  }
}

/**
 * Aggregate token counts across spans without 2x root-span double-counting:
 * counts ONLY leaf `llm` spans, ignoring rolled-up `turn`/`step` parent spans.
 */
export function deduplicateRootSpanTokens(spans: readonly SpanRecord[]): TokenCounts {
  const totals: TokenCounts = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, reasoning: 0 }
  for (const span of spans) {
    if (span.kind !== 'llm' || span.llm?.usage === undefined) continue
    totals.input += span.llm.usage.input
    totals.output += span.llm.usage.output
    totals.cacheRead += span.llm.usage.cacheRead
    totals.cacheWrite += span.llm.usage.cacheWrite
    totals.reasoning += span.llm.usage.reasoning
  }
  return totals
}

/** Map a subprocess exit code/signal to OTel span status (`1 = OK`, `2 = ERROR`). */
export function classifySubprocessSpanStatus(
  exitCode: number | null | undefined,
  signal?: string | null,
): { readonly status: 'ok' | 'error'; readonly otelCode: 1 | 2 } {
  if (signal !== undefined && signal !== null && signal !== '') {
    return { status: 'error', otelCode: 2 }
  }
  if (exitCode === 0) {
    return { status: 'ok', otelCode: 1 }
  }
  return { status: 'error', otelCode: 2 }
}

/**
 * Bounded dual-cap FIFO queue enforcing both `maxRecords` and `maxBytes`.
 * Evicts oldest items whenever either cap would be exceeded.
 */
export class DualCapQueue<T> {
  private readonly items: Array<{ readonly value: T; readonly bytes: number }> = []
  private totalBytes = 0

  constructor(
    private readonly maxRecords: number,
    private readonly maxBytes: number,
    private readonly sizeOf: (item: T) => number = item => Buffer.byteLength(JSON.stringify(item), 'utf8'),
  ) {
    if (maxRecords < 1 || maxBytes < 1) {
      throw new RangeError('DualCapQueue caps must be positive integers')
    }
  }

  get length(): number {
    return this.items.length
  }

  get bytes(): number {
    return this.totalBytes
  }

  /** Push an item; returns the number of evicted/dropped records. */
  push(value: T): number {
    const itemBytes = Math.max(1, this.sizeOf(value))
    if (itemBytes > this.maxBytes) {
      return 1
    }
    let dropped = 0
    while (this.items.length >= this.maxRecords || this.totalBytes + itemBytes > this.maxBytes) {
      const oldest = this.items.shift()
      if (oldest === undefined) break
      this.totalBytes -= oldest.bytes
      dropped += 1
    }
    this.items.push({ value, bytes: itemBytes })
    this.totalBytes += itemBytes
    return dropped
  }

  drain(limit = this.items.length): T[] {
    const count = Math.min(Math.max(0, limit), this.items.length)
    const slice = this.items.splice(0, count)
    for (const entry of slice) this.totalBytes -= entry.bytes
    return slice.map(entry => entry.value)
  }
}
