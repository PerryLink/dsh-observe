/**
 * v2.0 P0 tests: OTel GenAI SemConv snapshot, root-span token deduplication,
 * default-off gen_ai message capture, WAL 0600 mode check, subprocess ERROR
 * status mapping, and bounded DualCapQueue.
 */

import { describe, expect, it } from 'vitest'
import {
  DualCapQueue,
  OTEL_GENAI_SEMCONV_SNAPSHOT,
  WAL_FILE_MODE,
  classifySubprocessSpanStatus,
  deduplicateRootSpanTokens,
  isRestrictedWalMode,
  resolveGenAiMessageCapture,
} from '../src/semconv.ts'
import type { SpanRecord } from '../src/model.ts'

describe('dsh-observe v2.0 SemConv & safeguards', () => {
  it('locks SemConv snapshot and keeps gen_ai message capture off by default', () => {
    expect(OTEL_GENAI_SEMCONV_SNAPSHOT).toBe('v1.40')
    expect(resolveGenAiMessageCapture()).toEqual({ inputMessages: false, outputMessages: false })
    expect(resolveGenAiMessageCapture({ captureInputMessages: true })).toEqual({ inputMessages: true, outputMessages: false })
    expect(WAL_FILE_MODE).toBe(0o600)
    expect(isRestrictedWalMode(0o100600)).toBe(true)
    expect(isRestrictedWalMode(0o100644)).toBe(false)
  })

  it('prevents 2x token double-counting by summing leaf llm spans only', () => {
    const spans = [
      { kind: 'turn', sessionId: 's1', turn: 1, startUnixNano: 1, endUnixNano: 10, status: 'ok', attributes: {} },
      {
        kind: 'llm',
        sessionId: 's1',
        turn: 1,
        step: 1,
        startUnixNano: 2,
        endUnixNano: 5,
        status: 'ok',
        attributes: {},
        llm: { usage: { input: 100, output: 50, cacheRead: 20, cacheWrite: 0, reasoning: 0 } },
      },
    ] as unknown as SpanRecord[]
    expect(deduplicateRootSpanTokens(spans)).toEqual({ input: 100, output: 50, cacheRead: 20, cacheWrite: 0, reasoning: 0 })
  })

  it('marks non-zero subprocess exit codes or signals as ERROR', () => {
    expect(classifySubprocessSpanStatus(0)).toEqual({ status: 'ok', otelCode: 1 })
    expect(classifySubprocessSpanStatus(1)).toEqual({ status: 'error', otelCode: 2 })
    expect(classifySubprocessSpanStatus(null, 'SIGKILL')).toEqual({ status: 'error', otelCode: 2 })
  })

  it('enforces both record and byte caps in DualCapQueue', () => {
    const q = new DualCapQueue<string>(3, 20, s => s.length)
    expect(q.push('aaaaaaaaaa')).toBe(0) // 10 bytes
    expect(q.push('bbbbbbbbbb')).toBe(0) // 20 bytes
    expect(q.push('ccccc')).toBe(1) // evicts oldest 10-byte item -> 15 bytes
    expect(q.length).toBe(2)
    expect(q.bytes).toBe(15)
    expect(q.drain()).toEqual(['bbbbbbbbbb', 'ccccc'])
  })
})
