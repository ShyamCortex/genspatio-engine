/**
 * Compile, offline: a stand-in model, no network, no key.
 *
 * The input is the real IR from the one live OSHA extraction (saved in
 * fixtures/replies), so what is checked is how Compile treats real extracted
 * steps, not hand-picked ones. The stand-in model answers every request in the
 * right shape with plainly fake words; the point is to hold the CODE to account:
 *
 *   - which steps are placed, which are flagged, and why;
 *   - nothing in the module is invented: every id, action, effect, rule and
 *     world key is traceable to LOTO's spec, every asset to the catalog;
 *   - the result passes every check the engine has for a module (load-time
 *     validation, locale parity) and a headless perfect trainee passes it with
 *     no violation;
 *   - a model that lies (an asset that is not in the catalog, a step it was
 *     never asked about) is stopped, not believed.
 *
 * What the real model wrote is replayed in replay.test.ts.
 */

import { describe, expect, it } from 'vitest'
import { validateModuleConfig } from '../../src/spec/validate'
import { hydrateOnLotoRoom } from '../../src/spec/lotoRoom'
import { perfectRun } from '../../src/spec/perfectRun'
import { ModuleSpecSchema } from '../../src/spec/schema'
import assetsCatalog from '../../src/spec/catalog/assets.json'
import type { LlmFn } from '../llm'
import { ProcedureIRSchema } from '../extract/ir'
import type { IRStep, ProcedureIR } from '../extract/ir'
import run from '../fixtures/replies/osha-appA.sonnet-5.5.run.json'
import { CompileError, compileSop } from './compile'
import { MOVES, ROOM, classify, moveAssetIds, roomAction } from './moves'
import { applySuggestions, planByRules } from './plan'
import { ROOM_ASSET_IDS } from './text'

const osha: ProcedureIR = ProcedureIRSchema.parse(run.ir)

// ---------------------------------------------------------------------------
// A stand-in model
// ---------------------------------------------------------------------------

interface FakeOptions {
  /** Assets the stand-in suggests, by IR step id. Default: none for anything. */
  assets?: Record<string, string[]>
  /** Replace a reply body for a schema name. */
  override?: Record<string, (user: any) => unknown>
}

function fakeLlm(options: FakeOptions = {}): LlmFn {
  return async (req) => {
    const user = JSON.parse(req.user)
    let body: unknown
    if (options.override?.[req.schemaName]) body = options.override[req.schemaName](user)
    else if (req.schemaName === 'search_assets') {
      body = {
        suggestions: user.steps.map((s: IRStep) => ({
          step_id: s.id,
          asset_ids: options.assets?.[s.id] ?? [],
          reason: 'stand-in',
        })),
      }
    } else if (req.schemaName === 'write_text') {
      body = {
        module: { title: 'Stand-in title', subtitle: 'Stand-in subtitle' },
        steps: user.steps.map((s: { id: string; verb: string; action: string; simulator_clicks: string[] }) => ({
          step_id: s.id,
          title: `Do ${s.verb}`,
          instruction: s.action,
          hint: `Click: ${s.simulator_clicks.join(', ')}`,
        })),
      }
    } else {
      const locale = req.schemaName.replace('translate_', '')
      body = { entries: user.entries.map((e: { key: string; text: string }) => ({ key: e.key, text: `[${locale}] ${e.text}` })) }
    }
    return {
      text: JSON.stringify(body),
      requestedModel: 'stand-in',
      model: 'stand-in',
      finishReason: 'stop',
      usage: { promptTokens: null, completionTokens: null, totalTokens: null, costUsd: null },
    }
  }
}

const step = (id: string, order: number, verb: string, action: string): IRStep => ({
  id,
  order,
  section: '',
  verb,
  action,
  source_quote: action,
  hazard_ids: [],
  ppe_ids: [],
  tool_ids: [],
  check_ids: [],
})
const ir = (...steps: IRStep[]): ProcedureIR => ({
  title: 'Test procedure',
  hazards: [],
  ppe: [],
  tools: [],
  checks: [],
  steps,
})

// ---------------------------------------------------------------------------
// The move table
// ---------------------------------------------------------------------------

describe('the room\'s moves', () => {
  const catalogIds = new Set(assetsCatalog.entries.map((e) => e.id))

  it('are cut from real actions of LOTO\'s spec, and touch real catalog assets', () => {
    for (const move of MOVES) {
      for (const id of move.actionIds) expect(() => roomAction(id), `${move.id}/${id}`).not.toThrow()
      for (const asset of moveAssetIds(move)) expect(catalogIds.has(asset), `${move.id} -> ${asset}`).toBe(true)
    }
  })

  it('use every action of the room that a procedure step could need, each at most once', () => {
    const all = MOVES.flatMap((m) => m.actionIds)
    expect(new Set(all).size).toBe(all.length)
  })

  it('classify the 13 real OSHA steps: 7 by their words, 6 left over', () => {
    expect(osha.steps.map((s) => [s.order, classify(s)])).toEqual([
      [1, 'notifyStart'],
      [2, null], // refer to the company procedure: reading, not doing
      [3, 'stop'],
      [4, 'isolate'],
      [5, 'lock'],
      [6, null], // dissipate stored energy: nothing in the room holds energy
      [7, 'verify'],
      [8, null], // return controls to neutral
      [9, null], // check the area for nonessential items
      [10, null], // check employees are positioned
      [11, null], // verify controls are in neutral
      [12, 'unlock'],
      [13, 'notifyEnd'],
    ])
  })

  it('does not take "verify the controls are in neutral" for verifying isolation', () => {
    expect(classify({ verb: 'verify', action: 'Verify that the controls are in neutral.' })).toBeNull()
    expect(classify({ verb: 'verify', action: 'Verify the isolation of the equipment by testing.' })).toBe('verify')
  })
})

// ---------------------------------------------------------------------------
// The plan
// ---------------------------------------------------------------------------

describe('the plan', () => {
  it('never doubles up a move: the second step that wants it is flagged', () => {
    const plan = planByRules(
      ir(step('a', 1, 'shut down', 'Shut down the machine.'), step('b', 2, 'stop', 'Stop the motor again.')),
    )
    expect(plan.compiled.map((c) => c.step.id)).toEqual(['a'])
    expect(plan.flagged).toHaveLength(1)
    expect(plan.flagged[0]).toMatchObject({ irStepId: 'b' })
    expect(plan.flagged[0].reason).toContain('already uses it')
    expect(plan.flagged[0].sourceQuote).toBe('Stop the motor again.')
  })

  it('ignores a suggested asset that is not in the catalog', () => {
    const base = planByRules(ir(step('a', 1, 'read', 'Read the label.')))
    const plan = applySuggestions(base, [{ stepId: 'a', assetIds: ['loto/doesNotExist'] }], ROOM_ASSET_IDS)
    expect(plan.compiled).toEqual([])
    expect(plan.flagged[0].suggestedAssets).toEqual([])
  })

  it('lets a suggestion claim a free, claimable move, and says so', () => {
    const base = planByRules(ir(step('a', 1, 'read', 'Put a warning on the board.')))
    const plan = applySuggestions(base, [{ stepId: 'a', assetIds: ['loto/noticeBoard'] }], ROOM_ASSET_IDS)
    expect(plan.compiled).toMatchObject([{ move: 'notifyStart', how: 'search-assets', suggestedAssets: ['loto/noticeBoard'] }])
  })

  it('does not let a suggestion alone claim a safety-device move (lock, tag, test, unlock)', () => {
    const base = planByRules(ir(step('a', 1, 'think', 'Think about the padlock.')))
    const plan = applySuggestions(base, [{ stepId: 'a', assetIds: ['loto/padlock', 'loto/dangerTag', 'loto/tester'] }], ROOM_ASSET_IDS)
    expect(plan.compiled).toEqual([])
    expect(plan.flagged[0].reason).toContain('not used by any move that a suggestion may claim')
    expect(plan.flagged[0].suggestedAssets).toEqual(['loto/padlock', 'loto/dangerTag', 'loto/tester'])
  })

  it('flags a suggestion whose move another step already holds', () => {
    const base = planByRules(ir(step('a', 1, 'shut down', 'Shut down the machine.'), step('b', 2, 'return', 'Return the controls to off.')))
    const plan = applySuggestions(base, [{ stepId: 'b', assetIds: ['loto/buttonStation'] }], ROOM_ASSET_IDS)
    expect(plan.compiled.map((c) => c.step.id)).toEqual(['a'])
    expect(plan.flagged[0].reason).toContain('already uses')
  })
})

// ---------------------------------------------------------------------------
// Compiling the real OSHA IR
// ---------------------------------------------------------------------------

describe('compiling OSHA 1910.147 App. A (stand-in model)', async () => {
  const result = await compileSop(osha, {
    moduleId: 'gen-osha-appa',
    // The stand-in "suggests" the same two wrong-ish assets a real model might.
    llm: fakeLlm({ assets: { s8: ['loto/buttonStation'], s10: ['loto/coworker'] } }),
  })
  const config = hydrateOnLotoRoom(result.spec, result.locales)

  it('places 7 of the 13 steps and flags the 6 the room cannot do, with the SOP\'s quote', () => {
    expect(result.review.summary).toEqual({ irSteps: 13, compiled: 7, flagged: 6 })
    expect(result.spec.procedure.steps.map((s) => s.id)).toEqual(['s1', 's3', 's4', 's5', 's7', 's12', 's13'])
    expect(result.review.flagForManualAuthoring.map((f) => f.irStepId)).toEqual(['s2', 's6', 's8', 's9', 's10', 's11'])
    for (const f of result.review.flagForManualAuthoring) {
      expect(f.sourceQuote.length).toBeGreaterThan(0)
      expect(f.reason.length).toBeGreaterThan(0)
    }
    // The model's suggestions are kept for the human, but did not compile anything.
    const byId = Object.fromEntries(result.review.flagForManualAuthoring.map((f) => [f.irStepId, f]))
    expect(byId.s8.suggestedAssets).toEqual(['loto/buttonStation'])
    expect(byId.s10.suggestedAssets).toEqual(['loto/coworker'])
    expect(byId.s2.suggestedAssets).toEqual([])
  })

  it('asked the model for assets, text and two translations, and nothing else', () => {
    expect(result.calls.map((c) => c.schemaName)).toEqual(['search_assets', 'write_text', 'translate_te', 'translate_hi'])
  })

  it('is a valid spec and a valid, loadable module', () => {
    expect(ModuleSpecSchema.safeParse(result.spec).success).toBe(true)
    expect(validateModuleConfig(config)).toEqual([])
  })

  it('invents nothing: every object, point, action, effect and rule is LOTO\'s own', () => {
    expect(result.spec.scene.objects).toEqual(ROOM.scene.objects.map((o) => ({ ...o, ...(o.labelKey && { labelKey: expect.any(String) }) })))
    const roomPoints = new Map(ROOM.points.map((p) => [p.id, p]))
    for (const p of result.spec.points) {
      const { labelKey: _l, ...rest } = p
      const { labelKey: _r, ...room } = roomPoints.get(p.id)!
      expect(rest).toEqual(room)
    }
    for (const s of result.spec.procedure.steps) {
      for (const a of s.actions) {
        const { labelKey: _l, ...rest } = a
        const { labelKey: _r, ...room } = roomAction(a.id)
        expect(rest).toEqual(room)
      }
    }
    const roomRules = new Map(ROOM.procedure.rules.map((r) => [r.id, r]))
    for (const r of result.spec.procedure.rules) {
      expect(roomRules.has(r.id), r.id).toBe(true)
      expect(r.severity).toBe(roomRules.get(r.id)!.severity)
    }
    expect(result.spec.procedure.initialWorld).toEqual(ROOM.procedure.initialWorld)
  })

  it('keeps only the points its actions click, and the rules that watch them', () => {
    expect(result.spec.points.map((p) => p.id).sort()).toEqual(
      ['allClear', 'haspPickup', 'haspTarget', 'isolatorHandle', 'notice', 'padlockPickup', 'padlockTarget',
        'panelTerminals', 'provingTerminals', 'stopButton', 'testerPickup'].sort(),
    )
    expect(result.spec.procedure.rules.map((r) => r.id)).toEqual(
      ['live-work', 'arc-flash', 'tester-unproven', 'lock-blocks-isolator', 'out-of-order'],
    )
    expect(result.review.rulesDropped.map((r) => r.id).sort()).toEqual(['no-lock-work', 'no-tag-work', 'restart-while-locked'])
    // live-work watched the contactor too; that point is not here, so it is cut down.
    const liveWork = result.spec.procedure.rules.find((r) => r.id === 'live-work')!
    expect(JSON.stringify(liveWork.when)).toContain('"pointIn":["panelTerminals"]')
  })

  it('shares a hundred marks between the steps, and sets no quiz', () => {
    const marks = result.spec.procedure.steps.map((s) => s.points)
    expect(marks.reduce((a, b) => a + b, 0)).toBe(100)
    expect(Math.max(...marks) - Math.min(...marks)).toBeLessThanOrEqual(1)
    expect(result.spec.quiz).toEqual([])
    expect(result.spec.features).toEqual({ quiz: false })
    expect(result.spec.scoring).toMatchObject({ total: 100, procedureWeight: 100, quizWeight: 0 })
  })

  it('seeds every world key the room\'s renderers read (the 0c contract)', () => {
    const seeded = new Set(Object.keys(result.spec.procedure.initialWorld))
    for (const entry of assetsCatalog.entries.filter((e) => e.module === 'loto')) {
      for (const key of entry.worldKeys) expect(seeded.has(key), `${entry.id} reads ${key}`).toBe(true)
    }
  })

  it('ships en, te and hi with identical keys, none empty; the generated te/hi are marked draft', () => {
    const keys = (l: 'en' | 'te' | 'hi') => Object.keys(result.locales[l]).sort()
    expect(keys('te')).toEqual(keys('en'))
    expect(keys('hi')).toEqual(keys('en'))
    for (const l of ['en', 'te', 'hi'] as const) {
      for (const [k, v] of Object.entries(result.locales[l])) expect(v.trim(), `${l}.${k}`).not.toBe('')
    }
    expect(result.review.translations.te.status).toBe('draft')
    expect(result.review.translations.hi.status).toBe('draft')
    // Draft keys are exactly the generated ones; the room's keys are not drafts.
    expect(result.review.translations.te.generatedKeys).toContain('brief.title')
    expect(result.review.translations.te.generatedKeys).not.toContain('mod.gen-osha-appa.pt.stopButton')
    // The room's own Telugu is copied, not regenerated.
    expect(result.locales.te['mod.gen-osha-appa.pt.stopButton']).not.toMatch(/^\[te\]/)
    expect(result.locales.te['mod.gen-osha-appa.step.s1.title']).toMatch(/^\[te\]/)
  })

  it('is passed, with no violation and every mark, by a headless perfect trainee', () => {
    const r = perfectRun(config)
    expect(r.stuck).toBeUndefined()
    expect(r.state.status).toBe('passed')
    expect(r.state.violations).toEqual([])
    expect(r.state.stepResults.every((s) => s.completed && !s.skipped)).toBe(true)
    expect(r.score.procedureEarned).toBe(r.score.procedureMax)
    expect(r.dispatched).toEqual([
      'notice', 'stopButton', 'isolatorHandle',
      'haspPickup', 'haspTarget', 'padlockPickup', 'padlockTarget',
      'testerPickup', 'provingTerminals', 'panelTerminals', 'provingTerminals',
      'padlockTarget', 'haspTarget', 'isolatorHandle', 'allClear',
    ])
  })

  it('keeps the audio and tour consistent with the smaller module', () => {
    const pointIds = new Set(config.points.map((p) => p.id))
    for (const id of Object.keys(config.audio?.events?.onPoint ?? {})) expect(pointIds.has(id), id).toBe(true)
    expect((config.tour ?? []).some((shot) => shot.id?.startsWith('step-s12'))).toBe(true)
    expect((config.tour ?? []).some((shot) => shot.id?.startsWith('step-notify'))).toBe(false)
  })
})

describe('compiling a procedure that also tags', () => {
  it('adds the tag move and the tag removal, and a perfect trainee still passes', async () => {
    const result = await compileSop(
      ir(
        step('a', 1, 'shut down', 'Shut down the motor.'),
        step('b', 2, 'isolate', 'Isolate the machine from its energy source.'),
        step('c', 3, 'lock out', 'Lock out the isolator with your padlock.'),
        step('d', 4, 'tag', 'Attach a danger tag to the isolator.'),
        step('e', 5, 'verify', 'Verify the isolation by testing that the circuit is dead.'),
        step('f', 6, 'remove', 'Remove the tag and the lock, then re-energize the machine.'),
      ),
      { moduleId: 'gen-test', llm: fakeLlm() },
    )
    expect(result.review.summary).toMatchObject({ compiled: 6, flagged: 0 })
    expect(result.spec.procedure.steps.at(-1)!.actions.map((a) => a.id)).toEqual(['a-tag-remove', 'a-lock-remove', 'a-hasp-remove', 'a-reclose'])
    const config = hydrateOnLotoRoom(result.spec, result.locales)
    expect(validateModuleConfig(config)).toEqual([])
    const r = perfectRun(config)
    expect(r.state.status).toBe('passed')
    expect(r.state.violations).toEqual([])
  })

  it('leaves the model out of it when the rules place every step', async () => {
    const result = await compileSop(ir(step('a', 1, 'shut down', 'Shut down the motor.')), { moduleId: 'gen-test', llm: fakeLlm() })
    expect(result.calls.map((c) => c.schemaName)).toEqual(['write_text', 'translate_te', 'translate_hi'])
  })
})

// ---------------------------------------------------------------------------
// A model that gets it wrong
// ---------------------------------------------------------------------------

describe('when the model\'s answer is wrong', () => {
  const stepsOf = (n: number) => ir(...Array.from({ length: n }, (_, i) => step(`s${i + 1}`, i + 1, 'shut down', 'Shut down the motor.')))

  it('refuses an asset id that is not in the catalog', async () => {
    const unplaced = ir(step('a', 1, 'read', 'Read the label.'))
    await expect(
      compileSop(unplaced, {
        moduleId: 'gen-test',
        llm: fakeLlm({ override: { search_assets: () => ({ suggestions: [{ step_id: 'a', asset_ids: ['loto/madeUp'], reason: 'x' }] }) } }),
      }),
    ).rejects.toThrow(/search_assets: the reply does not match its schema/)
  })

  it('refuses text written for a step it was not given, or missing one', async () => {
    const two = ir(step('a', 1, 'shut down', 'Shut down the motor.'), step('b', 2, 'isolate', 'Isolate the machine from its energy source.'))
    const wrote = (steps: unknown[]) => ({ module: { title: 'T', subtitle: 'S' }, steps })
    const t = (id: string) => ({ step_id: id, title: 'T', instruction: 'I', hint: 'H' })
    await expect(compileSop(two, { moduleId: 'gen-test', llm: fakeLlm({ override: { write_text: () => wrote([t('a'), t('zzz')]) } }) })).rejects.toThrow(/unknown step "zzz"/)
    await expect(compileSop(two, { moduleId: 'gen-test', llm: fakeLlm({ override: { write_text: () => wrote([t('a')]) } }) })).rejects.toThrow(/nothing written for step\(s\) b/)
  })

  it('refuses a translation that drops or invents a key', async () => {
    const one = stepsOf(1)
    await expect(
      compileSop(one, { moduleId: 'gen-test', llm: fakeLlm({ override: { translate_te: () => ({ entries: [{ key: 'brief.title', text: 'x' }] }) } }) }),
    ).rejects.toThrow(/translate_te: missing key/)
    await expect(
      compileSop(one, { moduleId: 'gen-test', llm: fakeLlm({ override: { translate_hi: (u) => ({ entries: [...u.entries, { key: 'extra', text: 'x' }] }) } }) }),
    ).rejects.toThrow(/translate_hi: returned unknown key "extra"/)
  })

  it('hands back the calls it made before failing, so a failed run can be saved', async () => {
    const err = await compileSop(stepsOf(1), {
      moduleId: 'gen-test',
      llm: fakeLlm({ override: { translate_hi: () => ({ entries: [] }) } }),
    }).catch((e) => e)
    expect(err).toBeInstanceOf(CompileError)
    expect((err as CompileError).calls.map((c) => c.schemaName)).toEqual(['write_text', 'translate_te', 'translate_hi'])
  })

  it('refuses to build a module when nothing can be placed, and a bad module id', async () => {
    await expect(compileSop(ir(step('a', 1, 'read', 'Read the label.')), { moduleId: 'gen-test', llm: fakeLlm() })).rejects.toThrow(/no step of this SOP could be placed/)
    await expect(compileSop(stepsOf(1), { moduleId: 'Gen_Test', llm: fakeLlm() })).rejects.toThrow(/must match/)
  })
})
