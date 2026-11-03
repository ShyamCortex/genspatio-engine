/**
 * Replays the one live OSHA run (3 Nov 2026) with NO network access.
 *
 * `fixtures/replies/osha-appA.sonnet-5.5.run.json` is the saved record of a
 * real call to anthropic/claude-sonnet-5.5 through OpenRouter. CI replays the
 * model's exact reply text through the same parsing, schema and quote checks
 * the live path uses, so the whole extractor is exercised without the API or a
 * key. Re-running the live call can change the reply; this file does not.
 *
 * Deliberately NOT asserted here: any score against the gold IR. The gold is a
 * DRAFT until the owner reviews it and a threshold is agreed (PLAN.md, Phase 1).
 */
import { describe, expect, it } from 'vitest'
import type { LlmFn } from '../llm'
import { extract, interpretReply, stripFixtureHeader } from './extract'
import run from '../fixtures/replies/osha-appA.sonnet-5.5.run.json'
import sopRaw from '../fixtures/osha-1910-147-appA.txt?raw'

const sop = stripFixtureHeader(sopRaw)

const savedReply = {
  text: run.replyText,
  requestedModel: run.model.requested,
  model: run.model.served,
  finishReason: run.finishReason,
  usage: run.usage,
}

describe('saved live run: OSHA 1910.147 App. A, claude-sonnet-5.5 via OpenRouter', () => {
  it('records what was asked and what it cost', () => {
    expect(run.model.requested).toBe('anthropic/claude-sonnet-5.5')
    expect(run.promptVersion).toBe('extract-v1')
    expect(run.usage.promptTokens).toBeGreaterThan(0)
    expect(run.usage.completionTokens).toBeGreaterThan(0)
    expect(run.finishReason).toBe('stop')
  })

  it('replays to a valid IR with every quote found in the SOP', () => {
    const r = interpretReply(sop, savedReply)
    expect(r.issues).toEqual([])
    expect(r.quoteErrors).toEqual([])
    expect(r.ok).toBe(true)
    expect(r.ir).toEqual(run.ir)
  })

  it('extracts the SOP\'s own structure: 8 lockout then 5 restore steps, in order', () => {
    const ir = interpretReply(sop, savedReply).ir!
    expect(ir.steps).toHaveLength(13)
    expect(ir.steps.map((s) => s.order)).toEqual(Array.from({ length: 13 }, (_, i) => i + 1))
    expect(ir.steps.filter((s) => s.section === 'Sequence of Lockout')).toHaveLength(8)
    expect(ir.steps.filter((s) => s.section === 'Restoring Equipment to Service')).toHaveLength(5)
  })

  it('invents no protective equipment, since the SOP names none', () => {
    expect(interpretReply(sop, savedReply).ir!.ppe).toEqual([])
  })

  it('goes through extract() end to end with a stand-in model that returns the saved reply', async () => {
    const llm: LlmFn = async () => savedReply
    const r = await extract(sop, llm)
    expect(r.ok).toBe(true)
    expect(r.ir).toEqual(run.ir)
  })

  it('has no secret in it', () => {
    expect(JSON.stringify(run)).not.toMatch(/sk-or|bearer|api[_-]?key/i)
  })
})
