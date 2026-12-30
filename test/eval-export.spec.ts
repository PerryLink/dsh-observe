import { describe, expect, it } from 'vitest'
import {
  exportHarborRecords,
  exportSkillsBenchRecords,
  toJsonl,
} from '../src/eval-export.ts'
import type { SpanRecord } from '../src/model.ts'

const sampleSpans: SpanRecord[] = [
  {
    kind: 'turn',
    sessionId: 'sess-1',
    turn: 1,
    startUnixNano: 1_000_000_000,
    endUnixNano: 1_500_000_000,
    attributes: {},
    status: 'ok',
  },
  {
    kind: 'step',
    sessionId: 'sess-1',
    turn: 1,
    step: 1,
    startUnixNano: 1_000_000_000,
    endUnixNano: 1_200_000_000,
    attributes: {},
    status: 'ok',
  },
  {
    kind: 'llm',
    sessionId: 'sess-1',
    turn: 1,
    step: 1,
    startUnixNano: 1_010_000_000,
    endUnixNano: 1_110_000_000,
    attributes: {},
    status: 'ok',
    llm: {
      model: 'deepseek-chat',
      usage: { input: 120, output: 45, cacheRead: 0, cacheWrite: 0, reasoning: 0 },
      costUsd: 0.0012,
    },
  },
  {
    kind: 'tool',
    sessionId: 'sess-1',
    turn: 1,
    step: 1,
    callId: 'call-1',
    startUnixNano: 1_110_000_000,
    endUnixNano: 1_190_000_000,
    attributes: {},
    status: 'ok',
    tool: {
      name: 'skill_run',
      status: 'ok',
      attempt: 1,
      retries: 0,
      input: 'token=sk-12345678901234567890123456',
      output: 'done',
    },
  },
  {
    kind: 'tool',
    sessionId: 'sess-2',
    turn: 1,
    startUnixNano: 2_000_000_000,
    endUnixNano: 1_900_000_000, // negative duration edge case -> 0ms
    attributes: {},
    status: 'error',
    tool: {
      name: 'shell_exec',
      status: 'error',
      errorCode: 'EPERM',
      attempt: 2,
      retries: 1,
    },
  },
]

describe('eval-export (Wave 5D Harbor & SkillsBench)', () => {
  it('aggregates spans into Harbor evaluation records per session', () => {
    const records = exportHarborRecords(sampleSpans)
    expect(records).toHaveLength(2)

    const s1 = records.find(r => r.sessionId === 'sess-1')
    expect(s1).toBeDefined()
    expect(s1?.schema).toBe('harbor.eval.v1')
    expect(s1?.turns).toBe(1)
    expect(s1?.steps).toBe(1)
    expect(s1?.toolCalls).toBe(1)
    expect(s1?.toolErrors).toBe(0)
    expect(s1?.totalInputTokens).toBe(120)
    expect(s1?.totalOutputTokens).toBe(45)
    expect(s1?.totalCostUsd).toBe(0.0012)
    expect(s1?.outcome).toBe('ok')
    expect(s1?.events).toHaveLength(4)

    const s2 = records.find(r => r.sessionId === 'sess-2')
    expect(s2?.outcome).toBe('error')
    expect(s2?.toolErrors).toBe(1)
    expect(s2?.totalDurationMs).toBe(0)
  })

  it('extracts sanitized SkillsBench records from tool spans', () => {
    const records = exportSkillsBenchRecords(sampleSpans, { maxFieldLength: 128 })
    expect(records).toHaveLength(2)
    const [first, second] = records
    expect(first).toBeDefined()
    expect(second).toBeDefined()
    expect(first?.schema).toBe('skillsbench.v1')
    expect(first?.skillOrTool).toBe('skill_run')
    expect(first?.sanitizedInput).not.toContain('sk-12345678901234567890123456')
    expect(first?.sanitizedOutput).toBe('done')

    expect(second?.skillOrTool).toBe('shell_exec')
    expect(second?.status).toBe('error')
    expect(second?.errorCode).toBe('EPERM')
    expect(second?.retries).toBe(1)
    expect(second?.durationMs).toBe(0)
  })

  it('serializes records to JSONL and handles empty arrays', () => {
    expect(toJsonl([])).toBe('')
    const jsonl = toJsonl(exportSkillsBenchRecords(sampleSpans))
    const lines = jsonl.trim().split('\n')
    expect(lines).toHaveLength(2)
    const firstLine = lines[0] ?? ''
    const parsed = JSON.parse(firstLine) as { schema?: string }
    expect(parsed.schema).toBe('skillsbench.v1')
  })
})
