import { describe, expect, it } from 'vitest'
import type { LlmFn, LlmReply, LlmRequest } from '../llm'
import { LLM_MODEL } from '../llm'
import { buildRunRecord, buildUserMessage, extract, interpretReply, stripFixtureHeader } from './extract'
import { ProcedureIRWireSchema, type ProcedureIR } from './ir'

const SOP = 'Step one: shut the valve.\nStep two: lock the valve with your own lock.'

const GOOD: ProcedureIR = {
  title: 'Valve lockout',
  hazards: [],
  ppe: [],
  tools: [],
  checks: [],
  steps: [
    {
      id: 's1',
      order: 1,
      section: '',
      verb: 'shut',
      action: 'Shut the valve.',
      source_quote: 'shut the valve',
      hazard_ids: [],
      ppe_ids: [],
      tool_ids: [],
      check_ids: [],
    },
    {
      id: 's2',
      order: 2,
      section: '',
      verb: 'lock',
      action: 'Lock the valve.',
      source_quote: 'lock the valve with your own lock',
      hazard_ids: [],
      ppe_ids: [],
      tool_ids: [],
      check_ids: [],
    },
  ],
}

const replyOf = (text: string, finishReason: string | null = 'stop'): LlmReply => ({
  text,
  requestedModel: LLM_MODEL,
  model: LLM_MODEL,
  finishReason,
  usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15, costUsd: 0.001 },
})

const fakeLlm = (text: string, seen?: LlmRequest[]): LlmFn => async (req) => {
  seen?.push(req)
  return replyOf(text)
}

describe('extract', () => {
  it('passes the SOP and the wire schema to the model, and accepts a good reply', async () => {
    const seen: LlmRequest[] = []
    const r = await extract(SOP, fakeLlm(JSON.stringify(GOOD), seen))
    expect(r.ok).toBe(true)
    expect(r.ir?.steps).toHaveLength(2)
    expect(r.issues).toEqual([])
    expect(r.quoteErrors).toEqual([])
    expect(seen).toHaveLength(1)
    expect(seen[0].user).toBe(buildUserMessage(SOP))
    expect(seen[0].user).toContain('lock the valve with your own lock')
    expect(seen[0].schema).toBe(ProcedureIRWireSchema)
  })

  it('does not trust a reply that is not JSON', () => {
    const r = interpretReply(SOP, replyOf('Sure! Here is the record: {'))
    expect(r).toMatchObject({ ok: false, ir: null })
    expect(r.issues[0]).toContain('not valid JSON')
  })

  it('says so when the reply was cut off at the token limit', () => {
    const r = interpretReply(SOP, replyOf('{"title": "x", "steps": [', 'length'))
    expect(r.issues[0]).toContain('cut off')
  })

  it('does not trust JSON of the wrong shape, even though the provider was told the schema', () => {
    const r = interpretReply(SOP, replyOf(JSON.stringify({ title: 'x', steps: 'none' })))
    expect(r.ok).toBe(false)
    expect(r.ir).toBeNull()
    expect(r.issues.length).toBeGreaterThan(0)
  })

  it('rejects a dangling reference found by the full schema', () => {
    const bad = structuredClone(GOOD)
    bad.steps[0].check_ids = ['c9']
    const r = interpretReply(SOP, replyOf(JSON.stringify(bad)))
    expect(r.ok).toBe(false)
    expect(r.issues.join('\n')).toContain('checks id "c9", which does not exist')
  })

  it('keeps the IR but reports ok=false when a quote is invented', () => {
    const bad = structuredClone(GOOD)
    bad.steps[1].source_quote = 'put on a hard hat'
    const r = interpretReply(SOP, replyOf(JSON.stringify(bad)))
    expect(r.ir).not.toBeNull()
    expect(r.ok).toBe(false)
    expect(r.quoteErrors).toHaveLength(1)
    expect(r.quoteErrors[0]).toMatchObject({ list: 'steps', id: 's2', reason: 'not-in-sop' })
  })

  it('lets an LLM error propagate to the caller', async () => {
    const llm: LlmFn = async () => {
      throw new Error('provider down')
    }
    await expect(extract(SOP, llm)).rejects.toThrow('provider down')
  })
})

describe('stripFixtureHeader', () => {
  it('drops the leading "# " provenance lines and nothing else', () => {
    const raw = '# Source: somewhere\n# Fetched: today\nFirst real line\n# not a header, it is in the body\nlast'
    expect(stripFixtureHeader(raw)).toBe('First real line\n# not a header, it is in the body\nlast')
  })
})

describe('buildRunRecord', () => {
  it('records model, tokens, cost, the raw reply and the outcome, and nothing secret', () => {
    const result = interpretReply(SOP, replyOf(JSON.stringify(GOOD)))
    const rec = buildRunRecord(result, { at: '2026-11-03T00:00:00.000Z', sopFile: 'x.txt', sopChars: SOP.length })
    expect(rec).toMatchObject({
      kind: 'extract',
      at: '2026-11-03T00:00:00.000Z',
      sop: { file: 'x.txt', chars: SOP.length },
      model: { requested: LLM_MODEL, served: LLM_MODEL },
      usage: { promptTokens: 10, completionTokens: 5, costUsd: 0.001 },
      ok: true,
    })
    expect(rec.replyText).toBe(JSON.stringify(GOOD))
    expect(JSON.stringify(rec)).not.toMatch(/sk-or-|Bearer|api[_-]?key/i)
  })
})
