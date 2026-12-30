/**
 * Sanitized evaluation & trajectory exporters for Harbor and SkillsBench.
 *
 * Converts closed {@link SpanRecord} batches into reproducible, secret-free
 * JSON/JSONL evaluation artifacts suitable for benchmark scoring.
 * @module dsh-observe/eval-export
 */

import type { ResolvedSanitize } from './config.ts'
import { resolveConfig } from './config.ts'
import type { SpanRecord } from './model.ts'
import { sanitizeText } from './sanitize.ts'

const DEFAULT_SANITIZE: ResolvedSanitize = resolveConfig({}).sanitize

export interface EvalExportOptions {
  /** Maximum characters retained for sanitized tool inputs/outputs. Default 512. */
  maxFieldLength?: number
  /** Optional sanitization policy override; defaults to resolved built-in policy. */
  sanitize?: ResolvedSanitize
}

export interface HarborEventSummary {
  kind: SpanRecord['kind']
  turn: number
  step?: number
  status: SpanRecord['status']
  durationMs: number
  toolName?: string
  model?: string
}

export interface HarborEvalRecord {
  schema: 'harbor.eval.v1'
  sessionId: string
  turns: number
  steps: number
  toolCalls: number
  toolErrors: number
  totalDurationMs: number
  totalInputTokens: number
  totalOutputTokens: number
  totalCostUsd: number
  outcome: 'ok' | 'error'
  events: HarborEventSummary[]
}

export interface SkillsBenchRecord {
  schema: 'skillsbench.v1'
  sessionId: string
  turn: number
  step?: number
  skillOrTool: string
  status: 'ok' | 'error'
  attempts: number
  retries: number
  durationMs: number
  errorCode?: string
  sanitizedInput?: string
  sanitizedOutput?: string
}

function spanDurationMs(span: SpanRecord): number {
  const delta = span.endUnixNano - span.startUnixNano
  if (!Number.isFinite(delta) || delta <= 0) return 0
  return Math.round((delta / 1_000_000) * 1000) / 1000
}

/**
 * Aggregate closed spans by `sessionId` into Harbor evaluation trajectory records.
 */
export function exportHarborRecords(spans: readonly SpanRecord[]): HarborEvalRecord[] {
  const bySession = new Map<string, SpanRecord[]>()
  for (const span of spans) {
    const list = bySession.get(span.sessionId)
    if (list) list.push(span)
    else bySession.set(span.sessionId, [span])
  }

  const results: HarborEvalRecord[] = []
  for (const [sessionId, list] of bySession.entries()) {
    let turns = 0
    let steps = 0
    let toolCalls = 0
    let toolErrors = 0
    let totalDurationMs = 0
    let totalInputTokens = 0
    let totalOutputTokens = 0
    let totalCostUsd = 0
    let hasError = false
    const events: HarborEventSummary[] = []

    for (const span of list) {
      const durationMs = spanDurationMs(span)
      totalDurationMs += durationMs
      if (span.status === 'error') hasError = true
      if (span.kind === 'turn') turns += 1
      if (span.kind === 'step') steps += 1
      if (span.kind === 'tool') {
        toolCalls += 1
        if (span.status === 'error' || span.tool?.status === 'error') toolErrors += 1
      }
      if (span.kind === 'llm' && span.llm) {
        if (span.llm.usage) {
          totalInputTokens += span.llm.usage.input
          totalOutputTokens += span.llm.usage.output
        }
        if (typeof span.llm.costUsd === 'number') {
          totalCostUsd += span.llm.costUsd
        }
      }

      events.push({
        kind: span.kind,
        turn: span.turn,
        ...(span.step !== undefined ? { step: span.step } : {}),
        status: span.status,
        durationMs,
        ...(span.tool?.name !== undefined ? { toolName: span.tool.name } : {}),
        ...(span.llm?.model !== undefined ? { model: span.llm.model } : {}),
      })
    }

    results.push({
      schema: 'harbor.eval.v1',
      sessionId,
      turns,
      steps,
      toolCalls,
      toolErrors,
      totalDurationMs: Math.round(totalDurationMs * 1000) / 1000,
      totalInputTokens,
      totalOutputTokens,
      totalCostUsd: Math.round(totalCostUsd * 1_000_000) / 1_000_000,
      outcome: hasError ? 'error' : 'ok',
      events,
    })
  }

  return results
}

/**
 * Extract tool/skill execution records formatted for SkillsBench evaluation.
 */
export function exportSkillsBenchRecords(
  spans: readonly SpanRecord[],
  options: EvalExportOptions = {},
): SkillsBenchRecord[] {
  const maxLen = options.maxFieldLength ?? 512
  const policy = options.sanitize ?? DEFAULT_SANITIZE
  const records: SkillsBenchRecord[] = []

  for (const span of spans) {
    if (span.kind !== 'tool' || span.tool === undefined) continue
    const tool = span.tool
    records.push({
      schema: 'skillsbench.v1',
      sessionId: span.sessionId,
      turn: span.turn,
      ...(span.step !== undefined ? { step: span.step } : {}),
      skillOrTool: tool.name,
      status: tool.status,
      attempts: tool.attempt,
      retries: tool.retries,
      durationMs: spanDurationMs(span),
      ...(tool.errorCode !== undefined ? { errorCode: tool.errorCode } : {}),
      ...(tool.input !== undefined ? { sanitizedInput: sanitizeText(tool.input, maxLen, policy) } : {}),
      ...(tool.output !== undefined ? { sanitizedOutput: sanitizeText(tool.output, maxLen, policy) } : {}),
    })
  }

  return records
}

/** Serialize evaluation records to newline-delimited JSONL. */
export function toJsonl(records: readonly unknown[]): string {
  if (records.length === 0) return ''
  return records.map(r => JSON.stringify(r)).join('\n') + '\n'
}
