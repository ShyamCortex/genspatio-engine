/**
 * Eval harness, offline. A stand-in model and the saved Phase 1-3 replies stand
 * in for the live one; no network, no key.
 *
 * Held to account:
 *   - the harness measures what it says (cost sums, null when the provider did
 *     not report, latency from the injected clock);
 *   - a replay refuses a recording that no longer matches what the pipeline asks;
 *   - on OSHA, replaying the saved live replies gives the numbers Phase 1-3
 *     reported (so the harness agrees with the CLI);
 *   - a failed extraction stops the SOP there instead of compiling a guess;
 *   - every planted defect, including the order defect, is caught.
 *
 * The committed table (docs/generator/evals/) is checked by `committed.test.ts`.
 */

import { describe, expect, it } from 'vitest'
import spec from '../../src/modules/gen-osha-appa/spec.json'
import en from '../../src/modules/gen-osha-appa/locales/en.json'
import te from '../../src/modules/gen-osha-appa/locales/te.json'
import hi from '../../src/modules/gen-osha-appa/locales/hi.json'
import review from '../../src/modules/gen-osha-appa/review.json'
import { ModuleSpecSchema } from '../../src/spec/schema'
import type { Review } from '../compile/compile'
import type { LlmFn, LlmReply } from '../llm'
import type { GeneratedModule } from '../validate/checks'
import { PLANTS } from '../validate/plant'
import extractRun from '../fixtures/replies/osha-appA.sonnet-5.5.run.json'
import compileRun from '../fixtures/replies/osha-appA.sonnet-5.5.compile.json'
import gold from '../fixtures/gold/osha-appA.ir.json'
import sopRaw from '../fixtures/osha-1910-147-appA.txt?raw'
import { CASES } from './cases'
import { evaluate } from './evaluate'
import { recordingLlm, replayLlm, runCase, runPlanted, spend, StaleRecordingError } from './harness'
import type { Entry } from './harness'
import { renderMarkdown } from './report'

const good: GeneratedModule = {
  spec: ModuleSpecSchema.parse(spec),
  locales: { en, te, hi },
  review: review as unknown as Review,
}

const reply = (text: string, cost: number | null = 0.01, promptTokens = 100, completionTokens = 10): LlmReply => ({
  text,
  requestedModel: 'stand-in',
  model: 'stand-in',
  finishReason: 'stop',
  usage: { promptTokens, completionTokens, totalTokens: promptTokens + completionTokens, costUsd: cost },
})
const entry = (schemaName: string, r: LlmReply, latencyMs = 1000, user = 'u'): Entry => ({
  schemaName,
  request: { system: 's', user },
  reply: r,
  latencyMs,
})

/** The saved live OSHA extract + compile answers, as a recording. */
const savedOsha: Entry[] = [
  {
    schemaName: 'procedure_ir',
    request: { system: '', user: '' },
    reply: {
      text: extractRun.replyText,
      requestedModel: extractRun.model.requested,
      model: extractRun.model.served,
      finishReason: extractRun.finishReason,
      usage: extractRun.usage,
    },
    latencyMs: 1,
  },
  ...compileRun.calls.map((c) => ({ ...c, latencyMs: 1 }) as Entry),
]
/** Answers by schema name, ignoring the request: the saved replies are for the same prompts. */
const bySchema = (entries: Entry[]): LlmFn => async (req) => {
  const e = entries.find((x) => x.schemaName === req.schemaName)
  if (!e) throw new Error(`no saved reply for ${req.schemaName}`)
  return e.reply
}

describe('spend', () => {
  it('sums calls, tokens, dollars and time', () => {
    expect(spend([entry('a', reply('x', 0.1)), entry('b', reply('y', 0.2), 500)])).toEqual({
      calls: 2,
      promptTokens: 200,
      completionTokens: 20,
      costUsd: 0.3, // not 0.30000000000000004
      latencyMs: 1500,
    })
  })

  it('is null for cost the moment one call did not report it, never an estimate', () => {
    const s = spend([entry('a', reply('x', 0.1)), entry('b', reply('y', null))])
    expect(s.costUsd).toBeNull()
    expect(s.calls).toBe(2)
  })

  it('no calls is zero spend, not unknown', () => {
    expect(spend([])).toEqual({ calls: 0, promptTokens: 0, completionTokens: 0, costUsd: 0, latencyMs: 0 })
  })
})

describe('recording and replay', () => {
  const req = { system: 's', user: 'u', schemaName: 'x', schema: {} as never }

  it('records every call with the time the injected clock says it took', async () => {
    const entries: Entry[] = []
    let t = 0
    const clock = () => (t += 250)
    const llm = recordingLlm(async () => reply('{}'), entries, clock)
    await llm(req)
    expect(entries).toHaveLength(1)
    expect(entries[0]).toMatchObject({ schemaName: 'x', request: { system: 's', user: 'u' }, latencyMs: 250 })
  })

  it('replays calls in order', async () => {
    const { llm, used } = replayLlm([entry('x', reply('1')), entry('y', reply('2'))], 'run')
    expect((await llm(req)).text).toBe('1')
    expect((await llm({ ...req, schemaName: 'y' })).text).toBe('2')
    expect(used).toHaveLength(2)
  })

  it('refuses a call whose request changed since it was recorded', async () => {
    const { llm } = replayLlm([entry('x', reply('1'))], 'run')
    await expect(llm({ ...req, user: 'a different question' })).rejects.toThrow(StaleRecordingError)
  })

  it('refuses a call that was never recorded', async () => {
    const { llm } = replayLlm([], 'run')
    await expect(llm(req)).rejects.toThrow(/more model calls than were recorded/)
  })
})

describe('runCase on OSHA 1910.147 Appendix A, from the saved live replies', () => {
  const input = () => {
    const entries: Entry[] = []
    return { entries, llm: recordingLlm(bySchema(savedOsha), entries, () => 0) }
  }

  it('agrees with Phase 1 (12 of 13 against the draft gold, no quote errors), Phase 2 (7 compiled, 6 flagged) and Phase 3 (valid, no repair call)', async () => {
    const { entries, llm } = input()
    const r = await runCase(CASES[0], { sopRaw, goldRaw: gold, llm, entries })
    expect(r.split).toBe('dev')
    expect(r.goldStatus).toBe('DRAFT')
    expect(r.extraction).toMatchObject({ ok: true, steps: 13, matched: 12, goldSteps: 13, quoteErrors: 0 })
    expect(r.extraction.recall).toBeCloseTo(12 / 13)
    expect(r.extraction.precision).toBeCloseTo(12 / 13)
    expect(r.compile).toMatchObject({ ok: true, irSteps: 13, compiled: 7, flagged: 6, placedByRule: 7, placedBySearch: 0 })
    expect(r.validation).toMatchObject({ status: 'valid', retries: 0, remainingIssues: [] })
    expect(r.outcome).toBe('valid')
  })

  it('counts every model call, and splits the cost by stage', async () => {
    const { entries, llm } = input()
    const r = await runCase(CASES[0], { sopRaw, goldRaw: gold, llm, entries })
    expect(r.total.calls).toBe(5) // extract, search_assets, write_text, translate te, translate hi
    expect(r.extraction.spend.calls).toBe(1)
    expect(r.compile!.spend.calls).toBe(4)
    expect(r.validation!.spend.calls).toBe(0)
    expect(r.total.costUsd).toBeCloseTo(0.047584 + 0.066698, 6)
    expect(r.extraction.spend.costUsd! + r.compile!.spend.costUsd!).toBeCloseTo(r.total.costUsd!, 6)
  })

  it('stops at extraction when the reply is unusable, and does not compile a guess', async () => {
    const entries: Entry[] = []
    const llm = recordingLlm(async () => reply('this is not json'), entries, () => 0)
    const r = await runCase(CASES[0], { sopRaw, goldRaw: gold, llm, entries })
    expect(r.outcome).toBe('no_module')
    expect(r.extraction.ok).toBe(false)
    expect(r.extraction.recall).toBeNull()
    expect(r.compile).toBeNull()
    expect(r.validation).toBeNull()
    expect(r.total.calls).toBe(1)
  })

  it('stops at extraction when a quote is not in the SOP', async () => {
    const bad = JSON.parse(extractRun.replyText)
    bad.steps[0].source_quote = 'Email everyone first.'
    const entries: Entry[] = []
    const llm = recordingLlm(async () => reply(JSON.stringify(bad)), entries, () => 0)
    const r = await runCase(CASES[0], { sopRaw, goldRaw: gold, llm, entries })
    expect(r.extraction.ok).toBe(false)
    expect(r.extraction.quoteErrors).toBe(1)
    expect(r.outcome).toBe('no_module')
    expect(r.compile).toBeNull()
  })
})

describe('runPlanted: every planted defect is caught', () => {
  const sopText = sopRaw.split('\n').filter((l) => !l.startsWith('# ')).join('\n').trim()
  /** A stand-in that returns no operations, so the repair loop can only fail. */
  const noOps = (entries: Entry[]) => recordingLlm(async () => reply(JSON.stringify({ ops: [] })), entries, () => 0)

  for (const kind of PLANTS) {
    it(`${kind}: the validator's first look fails`, async () => {
      const entries: Entry[] = []
      const r = await runPlanted(good, kind, { sopText, llm: noOps(entries), entries })
      expect(r.caught).toBe(true)
      expect(r.caughtBy.length).toBeGreaterThan(0)
    })
  }

  it('wrong-order is caught by the order check and by nothing else', async () => {
    const entries: Entry[] = []
    const r = await runPlanted(good, 'wrong-order', { sopText, llm: noOps(entries), entries })
    expect(r.caughtBy).toEqual(['order'])
    expect(r.status).toBe('repaired') // fixed by code, never by the model
    expect(r.retries).toBe(0)
    expect(r.spend.calls).toBe(0)
    expect(r.codeRepairs).toEqual(['reorder_steps: s1, s3, s7, s4, s5, s12, s13 -> s1, s3, s4, s5, s7, s12, s13'])
    expect(r.ops).toEqual([])
  })

  it('a model that asks to delete a rule is sent to a person after one call', async () => {
    const entries: Entry[] = []
    const del = recordingLlm(
      async () =>
        reply(JSON.stringify({ ops: [{ op: 'remove_rule', step_id: '', action_id: '', point_id: '', rule_id: 'lock-blocks-isolator', reason: 'silence it' }] })),
      entries,
      () => 0,
    )
    const r = await runPlanted(good, 'missing-point', { sopText, llm: del, entries })
    expect(r.status).toBe('needs_human')
    expect(r.spend.calls).toBe(1)
    expect(r.needsHumanBecause).toHaveLength(1)
    expect(r.ops).toEqual([{ op: 'remove_rule', target: 'rule lock-blocks-isolator', applied: false }])
  })
})

describe('evaluate + report', () => {
  const run = async () => {
    // A recording made from the stand-in, then replayed: the two must agree exactly.
    const noOps: LlmFn = async (req) =>
      req.schemaName === 'repair_module' ? reply(JSON.stringify({ ops: [] })) : bySchema(savedOsha)(req)
    let t = 0
    const live = await evaluate({
      date: '2026-01-01',
      cases: [{ case: CASES[0], sopRaw, goldRaw: gold }],
      plantBase: { module: good, sopRaw, label: 'the committed gen-osha-appa' },
      source: { kind: 'live', llm: noOps, clock: () => (t += 100), recordedAt: '2026-01-01T00:00:00.000Z' },
    })
    const replayed = await evaluate({
      date: '2026-01-01',
      cases: [{ case: CASES[0], sopRaw, goldRaw: gold }],
      plantBase: { module: good, sopRaw, label: 'the committed gen-osha-appa' },
      source: { kind: 'replay', recording: live.recording },
    })
    return { live, replayed }
  }

  it('a replay of a recording gives exactly the numbers the live run did', async () => {
    const { live, replayed } = await run()
    expect(replayed.results).toEqual({ ...live.results, mode: 'replay' })
    expect(renderMarkdown(replayed.results)).toContain('Mode: **replay**')
  })

  it('catches all planted defects (the order defect among them) and the control run needs no model', async () => {
    const { live } = await run()
    expect(live.results.planted.map((p) => p.kind)).toEqual([...PLANTS])
    expect(live.results.summary).toMatchObject({ plantedCaught: PLANTS.length, plantedTotal: PLANTS.length })
    expect(live.results.control).toEqual({ status: 'valid', calls: 0 })
  })

  it('a replay fails loudly if the recording is missing a run or the pipeline now asks something else', async () => {
    const { live } = await run()
    const missing = structuredClone(live.recording)
    delete missing.runs['planted:wrong-order']
    await expect(
      evaluate({ date: 'd', cases: [{ case: CASES[0], sopRaw, goldRaw: gold }], plantBase: { module: good, sopRaw, label: 'x' }, source: { kind: 'replay', recording: missing } }),
    ).rejects.toThrow(/no run "planted:wrong-order"/)

    const stale = structuredClone(live.recording)
    stale.runs['sop:osha-appa'][0].request.user = 'an older prompt'
    await expect(
      evaluate({ date: 'd', cases: [{ case: CASES[0], sopRaw, goldRaw: gold }], plantBase: { module: good, sopRaw, label: 'x' }, source: { kind: 'replay', recording: stale } }),
    ).rejects.toThrow(StaleRecordingError)
  })

  it('the page labels OSHA as dev, not held out, and says its gold is a draft', async () => {
    const { live } = await run()
    const md = renderMarkdown(live.results)
    expect(md).toContain('dev, not held out')
    expect(md).toContain('gold IR is a DRAFT')
    expect(md).toContain('Planted defects caught: **5 of 5**')
  })
})
