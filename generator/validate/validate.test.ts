/**
 * Validate + retry, offline: planted errors, a stand-in model, no network.
 *
 * The module under test is the committed gen-osha-appa folder, i.e. what the
 * live Compile run produced. The six SOP steps it flags for a human are known
 * gaps, not errors: they are not in the module, and nothing here retries them.
 *
 * What is held to account:
 *   - the committed module and LOTO itself pass every check (no false alarms);
 *   - each planted error is caught, by the check that should catch it;
 *   - a correct repair fixes it on the first retry, and review.json records it;
 *   - a model that is wrong twice, or invents things, ends 'needs_human' after
 *     exactly two calls, with the refusals fed back on the second;
 *   - repair operations can only bring back what the room has.
 */

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { lotoModule } from '@modules/loto'
import lotoSpec from '../../src/spec/loto.spec.json'
import spec from '../../src/modules/gen-osha-appa/spec.json'
import en from '../../src/modules/gen-osha-appa/locales/en.json'
import te from '../../src/modules/gen-osha-appa/locales/te.json'
import hi from '../../src/modules/gen-osha-appa/locales/hi.json'
import review from '../../src/modules/gen-osha-appa/review.json'
import { ModuleSpecSchema } from '../../src/spec/schema'
import type { ModuleSpec } from '../../src/spec/schema'
import { stripFixtureHeader } from '../extract/extract'
import type { Review } from '../compile/compile'
import type { LlmFn, LlmRequest } from '../llm'
import { validateModule } from './checks'
import type { GeneratedModule } from './checks'
import { PLANTS, plant } from './plant'
import { applyRepair, reorderToSopOrder } from './repair'
import type { RepairOp } from './repair'
import { validateWithRetry } from './retry'

const sopText = stripFixtureHeader(
  readFileSync(fileURLToPath(new URL('../fixtures/osha-1910-147-appA.txt', import.meta.url)), 'utf8'),
)
const good: GeneratedModule = {
  spec: ModuleSpecSchema.parse(spec),
  locales: { en, te, hi },
  review: review as unknown as Review,
}

const op = (o: Partial<RepairOp> & Pick<RepairOp, 'op'>): RepairOp => ({
  step_id: '',
  action_id: '',
  point_id: '',
  rule_id: '',
  reason: 'stand-in',
  ...o,
})

/** A stand-in model that answers each repair call with the next list of ops, and keeps the requests. */
function scripted(...answers: (RepairOp[] | string)[]) {
  const requests: LlmRequest[] = []
  const llm: LlmFn = async (req) => {
    requests.push(req)
    const next = answers[requests.length - 1]
    if (next === undefined) throw new Error('the stand-in model was called more times than scripted')
    return {
      text: typeof next === 'string' ? next : JSON.stringify({ ops: next }),
      requestedModel: 'stand-in',
      model: 'stand-in',
      finishReason: 'stop',
      usage: { promptTokens: null, completionTokens: null, totalTokens: null, costUsd: null },
    }
  }
  return { llm, requests }
}
const noModel: LlmFn = async () => {
  throw new Error('the model must not be called for a module that is already valid')
}

describe('no false alarms', () => {
  it('the committed gen-osha-appa passes every check, with nothing skipped', () => {
    const r = validateModule(good, { sopText })
    expect(r.issues).toEqual([])
    expect(Object.values(r.checks).every((c) => c === 'pass')).toBe(true)
    expect(r.perfectRun).toMatchObject({ status: 'passed', violations: [], procedureEarned: 100, procedureMax: 100 })
  })

  it('LOTO (as a spec, in its own room) passes every runtime check', () => {
    const r = validateModule({ spec: ModuleSpecSchema.parse(lotoSpec), locales: lotoModule.locales })
    expect(r.issues).toEqual([])
    expect(r.checks.quotes).toBe('skipped') // no SOP behind a hand-written module
    expect(r.checks.order).toBe('skipped') // ...and no SOP order to hold it to
    expect(r.checks['wrong-clicks']).toBe('pass')
  })

  it('a valid module is passed through with no model call and recorded as valid', async () => {
    const out = await validateWithRetry(good, { llm: noModel, sopText })
    expect(out.status).toBe('valid')
    expect(out.calls).toEqual([])
    expect(out.module.review?.validation).toMatchObject({ status: 'valid', retries: 0, repairs: [], remainingIssues: [] })
  })
})

describe('each planted error is caught by the check meant for it', () => {
  const caughtBy = (kind: (typeof PLANTS)[number]) => {
    const r = validateModule(plant(good, kind), { sopText })
    expect(r.ok).toBe(false)
    return r
  }

  it('missing point: every reference to it is listed, not only the rule', () => {
    const r = caughtBy('missing-point')
    expect(r.checks.references).toBe('fail')
    const text = r.issues.map((i) => i.message).join('\n')
    expect(text).toContain('action a-isolate names point "isolatorHandle"')
    expect(text).toContain('action a-reclose names point "isolatorHandle"')
    expect(text).toContain('rule lock-blocks-isolator')
  })

  it('unreachable step: static reachability names the key, and the perfect trainee gets stuck there', () => {
    const r = caughtBy('unreachable-step')
    expect(r.checks.reachability).toBe('fail')
    expect(r.issues.find((i) => i.check === 'reachability')?.message).toMatch(/^step s5 .*point haspTarget,.*carrying can only be/)
    expect(r.perfectRun).toMatchObject({ status: 'running', stepsNotCompleted: ['s5', 's7', 's12', 's13'] })
  })

  it('dangling rule: a step names a rule the module does not have', () => {
    const r = caughtBy('dangling-rule')
    expect(r.issues).toEqual([
      { check: 'references', message: 'step s7 onEnterRuleIds names rule "no-lock-work", which does not exist' },
    ])
  })

  it('silent mistake: without out-of-order, starting a later step early skips steps with no consequence', () => {
    const r = caughtBy('silent-mistake')
    expect(r.checks['perfect-run']).toBe('pass') // the perfect trainee never makes the mistake...
    expect(r.checks['wrong-clicks']).toBe('fail') // ...so only probing other clicks finds it
    expect(r.issues.map((i) => i.message)).toContain(
      'in step s1 (expecting a-notify), clicking point stopButton skips step s1 and no rule fires: a mistake with no consequence',
    )
  })

  it('wrong order: "test for dead" ahead of "isolate" passes every runtime check, and only the order check catches it', () => {
    const r = caughtBy('wrong-order')
    expect(r.checks.order).toBe('fail')
    expect(r.checks['perfect-run']).toBe('pass') // the room does not gate testing on the isolator being open
    expect(r.perfectRun).toMatchObject({ status: 'passed', procedureEarned: 100 })
    expect(r.issues).toEqual([
      {
        check: 'order',
        message: 'step s7 (SOP step 7) comes before step s4 (SOP step 4) in the module, but the SOP puts step 4 first',
      },
    ])
  })

  it('order holds for any swap, not only the planted one, and ignores steps review.json does not list', () => {
    const swapped = structuredClone(good)
    const steps = swapped.spec.procedure.steps
    ;[steps[0], steps[1]] = [steps[1], steps[0]] // s3 before s1
    expect(validateModule(swapped, { sopText }).issues.map((i) => i.message)).toContain(
      'step s3 (SOP step 3) comes before step s1 (SOP step 1) in the module, but the SOP puts step 1 first',
    )
    const unlisted = structuredClone(good)
    unlisted.review!.steps = unlisted.review!.steps.filter((s) => s.irStepId !== 's7')
    expect(validateModule(unlisted, { sopText }).issues.some((i) => i.check === 'order')).toBe(false)
  })

  it('a step-entry rule that no step names is dangling too', () => {
    const m = structuredClone(good)
    m.spec.procedure.rules.push({ ...lotoSpec.procedure.rules.find((r) => r.id === 'no-tag-work')! } as ModuleSpec['procedure']['rules'][number])
    m.spec.procedure.rules.at(-1)!.titleKey = 'mod.gen-osha-appa.title'
    m.spec.procedure.rules.at(-1)!.explanationKey = 'mod.gen-osha-appa.title'
    expect(validateModule(m, { sopText }).issues.map((i) => i.message)).toContain(
      'rule no-tag-work is a step-entry rule that no step names, so it can never fire',
    )
  })

  it('a quote that is not in the SOP, and a step with no quote at all', () => {
    const m = structuredClone(good)
    m.review!.steps[0].sourceQuote = 'Notify everyone by email.'
    m.review!.steps.find((s) => s.irStepId === 's13')!.status = 'flagged'
    const r = validateModule(m, { sopText })
    expect(r.checks.quotes).toBe('fail')
    expect(r.issues.map((i) => i.message)).toEqual([
      'review step s1: quote not found in the SOP: "Notify everyone by email."',
      'step s13 is in the module but not listed as compiled in review.json, so it has no SOP quote',
    ])
  })

  it('a renderer or point kind outside the catalogs', () => {
    const m = structuredClone(good)
    m.spec.scene.objects[0].renderer = 'forklift'
    const r = validateModule(m, { sopText })
    expect(r.issues).toContainEqual({
      check: 'catalog',
      message: 'object wall uses renderer "forklift", which is not in the asset catalog (loto/forklift)',
    })
  })

  it('a spec that fails the schema stops there, and is never handed to the model', async () => {
    const m = structuredClone(good)
    ;(m.spec.procedure.steps[0] as { actions: unknown[] }).actions = []
    const out = await validateWithRetry(m, { llm: noModel, sopText })
    expect(out.report.checks).toMatchObject({ schema: 'fail', references: 'skipped', 'perfect-run': 'skipped' })
    expect(out.status).toBe('needs_human')
    expect(out.calls).toEqual([])
  })
})

describe('retry: a correct repair fixes a planted error on the first retry', () => {
  const cases: [(typeof PLANTS)[number], RepairOp][] = [
    ['missing-point', op({ op: 'restore_point', point_id: 'isolatorHandle' })],
    ['unreachable-step', op({ op: 'restore_action', step_id: 's5', action_id: 'a-hasp-pick' })],
    ['dangling-rule', op({ op: 'remove_rule_ref', step_id: 's7', rule_id: 'no-lock-work' })],
  ]
  for (const [kind, fix] of cases) {
    it(`${kind} -> ${fix.op} -> repaired, and the module is the good one again`, async () => {
      const { llm, requests } = scripted([fix])
      const out = await validateWithRetry(plant(good, kind), { llm, sopText })
      expect(out.status).toBe('repaired')
      expect(out.calls).toHaveLength(1)
      expect(out.module.spec).toEqual(good.spec)
      expect(out.module.locales).toEqual(good.locales)
      expect(out.record.repairs).toEqual([
        expect.objectContaining({ retry: 1, op: fix.op, applied: true }),
      ])
      expect(out.module.review?.validation?.status).toBe('repaired')
      // The model was shown the issues as structured data, not a stack trace.
      const shown = JSON.parse(requests[0].user)
      expect(shown.issues.length).toBeGreaterThan(0)
      expect(shown.issues[0]).toHaveProperty('check')
    })
  }
})

describe('retry: after two failed tries the module goes to a human', () => {
  it('invented and wrong operations are refused, the refusals fed back, and it stops at 2 calls', async () => {
    const { llm, requests } = scripted(
      [op({ op: 'restore_point', point_id: 'forkliftLever' }), op({ op: 'remove_rule_ref', step_id: 's1', rule_id: 'no-lock-work' })],
      [op({ op: 'restore_action', step_id: 's4', action_id: 'a-hasp-pick' })],
    )
    const out = await validateWithRetry(plant(good, 'missing-point'), { llm, sopText })
    expect(out.status).toBe('needs_human')
    expect(requests).toHaveLength(2)
    expect(out.record.repairs.map((r) => [r.retry, r.op, r.applied])).toEqual([
      [1, 'restore_point', false],
      [1, 'remove_rule_ref', false],
      [2, 'restore_action', false],
    ])
    expect(out.record.repairs[0].refusedBecause).toBe('point "forkliftLever" is not in the room, so it cannot be restored')
    expect(JSON.parse(requests[1].user).about_your_last_reply).toEqual([
      'restore_point (point forkliftLever) was refused: point "forkliftLever" is not in the room, so it cannot be restored',
      'remove_rule_ref (step s1, rule no-lock-work) was refused: step "s1" does not name rule "no-lock-work"',
    ])
    expect(out.record.remainingIssues.length).toBeGreaterThan(0)
    expect(out.module.review?.validation?.status).toBe('needs_human')
  })

  it('a reply that is not usable counts as a try', async () => {
    const { llm, requests } = scripted('not json', '{"ops": "none"}')
    const out = await validateWithRetry(plant(good, 'dangling-rule'), { llm, sopText })
    expect(out.status).toBe('needs_human')
    expect(requests).toHaveLength(2)
    expect(JSON.parse(requests[1].user).about_your_last_reply[0]).toMatch(/^it could not be used: repair_module: the reply is not JSON/)
  })

  it('silent mistake has no repair operation, so it ends needs_human, never by deleting more', async () => {
    const { llm } = scripted([], [])
    const out = await validateWithRetry(plant(good, 'silent-mistake'), { llm, sopText })
    expect(out.status).toBe('needs_human')
    expect(out.record.remainingIssues.every((i) => i.check === 'wrong-clicks')).toBe(true)
  })

  it('wrong order is fixed by CODE: re-sorted into the SOP order with no model call, and the result is exactly the committed module', async () => {
    const out = await validateWithRetry(plant(good, 'wrong-order'), { llm: noModel, sopText }) // noModel throws if it is called
    expect(out.status).toBe('repaired')
    expect(out.record.retries).toBe(0)
    expect(out.calls).toEqual([])
    expect(out.record.codeRepairs).toEqual([{ kind: 'reorder_steps', detail: 's1, s3, s7, s4, s5, s12, s13 -> s1, s3, s4, s5, s7, s12, s13' }])
    expect(out.record.repairs).toEqual([])
    expect(out.report.ok).toBe(true)
    expect(out.module.spec).toEqual(good.spec)
    expect(out.module.locales).toEqual(good.locales)
    expect(out.module.review).toEqual({ ...good.review, validation: out.record })
    expect(out.module.review?.validation?.checks.order).toBe('pass')
  })

  it('the model never sees an order issue and cannot be asked to fix one: with another defect too, it is shown only the other defect', async () => {
    const both = plant(plant(good, 'wrong-order'), 'missing-point')
    const { llm, requests } = scripted([op({ op: 'restore_point', point_id: 'isolatorHandle' })])
    const out = await validateWithRetry(both, { llm, sopText })
    expect(out.status).toBe('repaired')
    expect(requests).toHaveLength(1)
    const shown = JSON.parse(requests[0].user)
    expect(shown.issues.map((i: { check: string }) => i.check)).not.toContain('order')
    expect(shown.module.steps.map((s: { id: string }) => s.id)).toEqual(['s1', 's3', 's4', 's5', 's7', 's12', 's13']) // already in SOP order when the model looks
    expect(out.record.codeRepairs).toHaveLength(1)
    expect(out.module.spec).toEqual(good.spec)
  })

  it('a model that "fixes" a failure by flagging a step is not trusted: the step goes, the status is needs_human', async () => {
    // The Phase 4 live run did this to the wrong-order defect (flag_step s7). Order is now fixed by code
    // before the model is asked, so here the failure is a dangling rule: dropping s7 would make it validate.
    const { llm, requests } = scripted([op({ op: 'flag_step', step_id: 's7', reason: 'the room cannot test before isolating' })])
    const out = await validateWithRetry(plant(good, 'dangling-rule'), { llm, sopText })
    expect(requests).toHaveLength(1) // the loop stops at once
    expect(out.status).toBe('needs_human')
    expect(out.report.ok).toBe(true) // the module itself would validate...
    expect(out.module.spec.procedure.steps.map((s) => s.id)).not.toContain('s7') // ...the step was removed...
    expect(out.module.review?.flagForManualAuthoring.some((f) => f.irStepId === 's7')).toBe(true) // ...and listed for a person
    expect(out.record.needsHumanBecause).toEqual([expect.stringContaining('flag_step (step s7): step "s7" was removed from the module')])
    expect(out.record.repairs).toEqual([expect.objectContaining({ op: 'flag_step', applied: true })])
  })

  it('any repair that removes a compiled step ends needs_human, even in a reply that also contains a good fix', async () => {
    const { llm, requests } = scripted([
      op({ op: 'remove_rule_ref', step_id: 's7', rule_id: 'no-lock-work' }),
      op({ op: 'flag_step', step_id: 's13', reason: 'drop it' }),
    ])
    const out = await validateWithRetry(plant(good, 'dangling-rule'), { llm, sopText })
    expect(requests).toHaveLength(1)
    expect(out.status).toBe('needs_human')
    expect(out.module.spec.procedure.steps.map((s) => s.id)).not.toContain('s13')
  })

  it('a clean module needs no code repair and no model: status valid, no codeRepairs key (the committed review.json stays as it is)', async () => {
    const out = await validateWithRetry(good, { llm: noModel, sopText })
    expect(out.status).toBe('valid')
    expect('codeRepairs' in out.record).toBe(false)
  })

  it('a repair that deletes a rule ends needs_human even though deleting it would make the module validate', async () => {
    // A step-entry rule no step names is an issue; deleting the rule is the cheap way to silence it.
    const m = structuredClone(good)
    m.spec.procedure.rules.push({ ...lotoSpec.procedure.rules.find((r) => r.id === 'no-tag-work')! } as ModuleSpec['procedure']['rules'][number])
    m.spec.procedure.rules.at(-1)!.titleKey = 'mod.gen-osha-appa.title'
    m.spec.procedure.rules.at(-1)!.explanationKey = 'mod.gen-osha-appa.title'
    const { llm, requests } = scripted([op({ op: 'remove_rule', rule_id: 'no-tag-work', reason: 'it never fires' })])
    const out = await validateWithRetry(m, { llm, sopText })
    expect(out.status).toBe('needs_human')
    expect(requests).toHaveLength(1) // the loop stops; it does not try again
    expect(out.module.spec.procedure.rules.map((r) => r.id)).toContain('no-tag-work') // nothing was deleted
    expect(out.record.repairs).toEqual([
      expect.objectContaining({ op: 'remove_rule', applied: false, refusedBecause: expect.stringContaining('a person must decide') }),
    ])
    expect(out.record.needsHumanBecause).toEqual([expect.stringContaining('remove_rule (rule no-tag-work)')])
    expect(out.module.review?.validation?.status).toBe('needs_human')
  })

  it('a rule deletion in a reply that also contains a good fix still ends needs_human', async () => {
    const { llm } = scripted([
      op({ op: 'remove_rule_ref', step_id: 's7', rule_id: 'no-lock-work' }), // this alone repairs the dangling rule
      op({ op: 'remove_rule', rule_id: 'out-of-order' }),
    ])
    const out = await validateWithRetry(plant(good, 'dangling-rule'), { llm, sopText })
    expect(out.report.ok).toBe(true) // the module itself is fine...
    expect(out.status).toBe('needs_human') // ...but the model asked to delete a safety rule, so a person looks
    expect(out.module.spec.procedure.rules.map((r) => r.id)).toContain('out-of-order')
  })
})

describe('repair operations bring back only what the room has', () => {
  it('flag_step takes a step out, renumbers the rest in every language, and lists it for a human', () => {
    const out = applyRepair(good, [op({ op: 'flag_step', step_id: 's3', reason: 'the room cannot stop this machine' })])
    expect(out.rejected).toEqual([])
    const m = out.module
    expect(m.spec.procedure.steps.map((s) => s.id)).toEqual(['s1', 's4', 's5', 's7', 's12', 's13'])
    expect(m.locales.en['mod.gen-osha-appa.step.s3.title']).toBeUndefined()
    for (const locale of ['en', 'te', 'hi'] as const) {
      expect(m.locales[locale]['mod.gen-osha-appa.step.s4.title']).toMatch(/^2\. /)
      expect(m.locales[locale]['mod.gen-osha-appa.step.s13.title']).toMatch(/^6\. /)
    }
    expect(m.review!.summary).toEqual({ irSteps: 13, compiled: 6, flagged: 7 })
    expect(m.review!.flagForManualAuthoring.find((f) => f.irStepId === 's3')?.reason).toBe(
      'Removed after validation: the room cannot stop this machine',
    )
    expect(validateModule(m, { sopText }).ok).toBe(true)
  })

  it('flag_step is carried out but always marked as needing a person', () => {
    const out = applyRepair(good, [op({ op: 'flag_step', step_id: 's3', reason: 'x' })])
    expect(out.applied).toHaveLength(1)
    expect(out.needsPerson.map((r) => r.op.step_id)).toEqual(['s3'])
    // a refused flag_step (unknown step) removed nothing, so it needs no person
    expect(applyRepair(good, [op({ op: 'flag_step', step_id: 'nope' })]).needsPerson).toEqual([])
  })

  it('remove_rule is never carried out: it is refused and marked as needing a person', () => {
    const out = applyRepair(good, [op({ op: 'remove_rule', rule_id: 'live-work' }), op({ op: 'remove_rule', rule_id: 'no-such-rule' })])
    expect(out.applied).toEqual([])
    expect(out.module).toEqual(good)
    expect(out.rejected.map((r) => r.why)).toEqual([
      'rule "live-work" is a safety rule and is never deleted by a repair; a person must decide',
      'rule "no-such-rule" is not in the module',
    ])
    expect(out.needsPerson.map((r) => r.op.rule_id)).toEqual(['live-work']) // a typo is a mistake, not a decision
  })

  it('refuses an action from a different move, a point already there, and flagging the last step', () => {
    const one = structuredClone(good)
    one.spec.procedure.steps = one.spec.procedure.steps.slice(0, 1)
    const out = applyRepair(good, [
      op({ op: 'restore_action', step_id: 's1', action_id: 'a-test-panel' }),
      op({ op: 'restore_point', point_id: 'notice' }),
      op({ op: 'remove_rule_ref', step_id: 's1', rule_id: 'out-of-order' }),
    ])
    expect(out.applied).toEqual([])
    expect(out.rejected.map((r) => r.why)).toEqual([
      'action "a-test-panel" is not part of move "notifyStart" (a-notify), so it cannot go in step "s1"',
      'point "notice" is already in the module',
      'step "s1" does not name rule "out-of-order"',
    ])
    expect(applyRepair(one, [op({ op: 'flag_step', step_id: 's1' })]).rejected[0].why).toMatch(/only step/)
    expect(out.module).toEqual(good)
  })

  it('a restored point brings the room\'s own text in all three languages', () => {
    const missing = structuredClone(good)
    missing.spec.points = missing.spec.points.filter((p) => p.id !== 'notice')
    for (const l of ['en', 'te', 'hi'] as const) delete missing.locales[l]['mod.gen-osha-appa.point.notice']
    const out = applyRepair(missing, [op({ op: 'restore_point', point_id: 'notice' })])
    expect(out.module).toEqual(good)
  })
})

describe('reorderToSopOrder (code, no model)', () => {
  it('puts steps in the SOP order, renumbers the titles in all three languages, and loses nothing', () => {
    const out = reorderToSopOrder(plant(good, 'wrong-order'))
    expect(out.moved).toBe(true)
    expect(out.module.spec.procedure.steps.map((s) => s.id)).toEqual(['s1', 's3', 's4', 's5', 's7', 's12', 's13'])
    expect(out.module).toEqual(good)
  })

  it('renumbers: a module whose titles were numbered in its (wrong) order gets numbers that match the new order', () => {
    const m = structuredClone(good)
    const steps = m.spec.procedure.steps
    ;[steps[1], steps[2]] = [steps[2], steps[1]] // s4 before s3
    for (const l of ['en', 'te', 'hi'] as const) {
      m.locales[l]['mod.gen-osha-appa.step.s4.title'] = m.locales[l]['mod.gen-osha-appa.step.s4.title'].replace(/^\d+\./, '2.')
      m.locales[l]['mod.gen-osha-appa.step.s3.title'] = m.locales[l]['mod.gen-osha-appa.step.s3.title'].replace(/^\d+\./, '3.')
    }
    const out = reorderToSopOrder(m)
    for (const l of ['en', 'te', 'hi'] as const) {
      expect(out.module.locales[l]['mod.gen-osha-appa.step.s3.title']).toMatch(/^2\. /)
      expect(out.module.locales[l]['mod.gen-osha-appa.step.s4.title']).toMatch(/^3\. /)
    }
  })

  it('a module already in order is returned unchanged, and the input is never mutated', () => {
    const before = structuredClone(good)
    const out = reorderToSopOrder(good)
    expect(out.moved).toBe(false)
    expect(out.module).toEqual(good)
    expect(good).toEqual(before)
    const planted = plant(good, 'wrong-order')
    const copy = structuredClone(planted)
    reorderToSopOrder(planted)
    expect(planted).toEqual(copy)
  })

  it('a step review.json does not list keeps its slot; with no review.json nothing moves', () => {
    const m = plant(good, 'wrong-order') // s1 s3 s7 s4 s5 s12 s13
    m.review!.steps = m.review!.steps.filter((s) => s.irStepId !== 's5')
    // s5 stays in slot 4; the listed steps are sorted among the other slots
    expect(reorderToSopOrder(m).module.spec.procedure.steps.map((s) => s.id)).toEqual(['s1', 's3', 's4', 's7', 's5', 's12', 's13'])
    const none = { ...plant(good, 'wrong-order'), review: undefined }
    const out = reorderToSopOrder(none)
    expect(out.moved).toBe(false)
    expect(out.module.spec.procedure.steps.map((s) => s.id)).toEqual(['s1', 's3', 's7', 's4', 's5', 's12', 's13'])
  })
})
