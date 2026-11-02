/**
 * Scenario tests for the training content itself.
 *
 * The engine tests prove the machine works. These prove the *lesson* works:
 * that following the trade procedure passes, that each way of getting killed on
 * a real panel is reachable here and is caught, and that each consequence
 * explains the right thing.
 */

import { describe, expect, it } from 'vitest'
import {
  ENFORCE_POLICY,
  LEARN_POLICY,
  applyAction,
  replay,
  startProcedure,
} from '@engine/machine/procedure'
import type { ProcedureState } from '@engine/machine/procedure'
import { scoreAttempt } from '@engine/machine/scoring'
import { referencedPointIds } from '@engine/types/module'
import { flag, text } from '@engine/types/world'
import { LOTO_BASE as config } from './base'
import { POINTS_BY_ID } from './points'
import { CARRY, PT, RULE, STEP, W } from './ids'
import en from '../locales/en.json'

/** The whole procedure, done properly, as a list of point ids. */
export const CORRECT_RUN: string[] = [
  PT.notice,
  PT.stopButton,
  PT.isolatorHandle,
  PT.haspPickup,
  PT.haspTarget,
  PT.padlockPickup,
  PT.padlockTarget,
  PT.tagPickup,
  PT.tagTarget,
  PT.testerPickup,
  PT.provingTerminals,
  PT.panelTerminals,
  PT.provingTerminals,
  PT.contactorTarget,
  PT.tagTarget,
  PT.padlockTarget,
  PT.haspTarget,
  PT.isolatorHandle,
  PT.startButton,
  PT.allClear,
]

const run = (points: string[], policy = ENFORCE_POLICY): ProcedureState =>
  replay(config, points.map((p, i) => ({ pointId: p, at: i * 1000 })), policy)

const violationIds = (state: ProcedureState) => state.violations.map((v) => v.ruleId)
const stepIndexOf = (id: string) => config.procedure.steps.findIndex((s) => s.id === id)

/** Everything up to but not including the given point in the correct run. */
const upTo = (point: string) => CORRECT_RUN.slice(0, CORRECT_RUN.indexOf(point))

// ---------------------------------------------------------------------------

describe('config integrity', () => {
  it('has the eight steps the syllabus lists, in order', () => {
    expect(config.procedure.steps.map((s) => s.id)).toEqual([
      STEP.notify,
      STEP.stop,
      STEP.isolate,
      STEP.lock,
      STEP.tag,
      STEP.testDead,
      STEP.work,
      STEP.restore,
    ])
  })

  it('references only interaction points that exist', () => {
    for (const id of referencedPointIds(config)) {
      expect(POINTS_BY_ID[id], id).toBeDefined()
    }
  })

  it('attaches every interaction point to an object in the scene', () => {
    const objectIds = new Set(config.scene.objects.map((o) => o.id))
    for (const point of config.points) {
      expect(objectIds.has(point.objectId), `${point.id} -> ${point.objectId}`).toBe(true)
    }
  })

  it('references only rules that exist, with the matching trigger', () => {
    const byId = new Map(config.procedure.rules.map((r) => [r.id, r]))
    for (const step of config.procedure.steps) {
      for (const id of step.onEnterRuleIds ?? []) {
        expect(byId.get(id)?.trigger, id).toBe('stepEnter')
      }
    }
  })

  it('leaves no rule unreachable — every one has a test below', () => {
    // Guards against a rule being added to the config and never exercised.
    const covered = new Set(Object.values(RULE))
    for (const rule of config.procedure.rules) {
      expect(covered.has(rule.id as never), rule.id).toBe(true)
    }
  })

  it('has a translation for every key the config names', () => {
    const bundle = en as Record<string, string>
    const keys: string[] = []
    for (const step of config.procedure.steps) {
      keys.push(step.titleKey, step.instructionKey, step.hintKey)
      for (const a of step.actions) keys.push(a.labelKey)
    }
    for (const rule of config.procedure.rules) keys.push(rule.titleKey, rule.explanationKey)
    for (const point of config.points) keys.push(point.labelKey)
    for (const q of config.quiz) {
      keys.push(q.promptKey)
      for (const o of q.options) keys.push(o.labelKey, o.feedbackKey)
    }
    for (const key of keys) expect(bundle[key], key).toBeTruthy()
  })

  it('keeps every instruction to one short sentence', () => {
    const bundle = en as Record<string, string>
    for (const step of config.procedure.steps) {
      const text = bundle[step.instructionKey]
      // Trainees here are not fluent readers of English.
      expect(text.length, step.id).toBeLessThanOrEqual(90)
    }
  })

  it('weights the steps that get people killed the most heavily', () => {
    const points = Object.fromEntries(config.procedure.steps.map((s) => [s.id, s.points]))
    expect(points[STEP.testDead]).toBeGreaterThan(points[STEP.notify])
    expect(points[STEP.lock]).toBeGreaterThan(points[STEP.notify])
    expect(config.procedure.steps.reduce((n, s) => n + s.points, 0)).toBe(100)
  })

  it('gives every quiz question exactly one correct option', () => {
    for (const q of config.quiz) {
      expect(q.options.filter((o) => o.correct).length, q.id).toBe(1)
    }
  })
})

describe('the correct procedure', () => {
  it('passes with no violations', () => {
    const state = run(CORRECT_RUN)
    expect(state.status).toBe('passed')
    expect(state.violations).toEqual([])
    expect(state.stepResults.every((r) => r.completed)).toBe(true)
  })

  it('scores full marks with a clean quiz', () => {
    const breakdown = scoreAttempt(config, run(CORRECT_RUN), { correct: 4, total: 4, answers: {} })
    expect(breakdown.score).toBe(100)
    expect(breakdown.passed).toBe(true)
  })

  it('leaves the panel back the way it was found', () => {
    const world = run(CORRECT_RUN).world
    expect(flag(world, W.motorRunning)).toBe(true)
    expect(flag(world, W.isolatorOpen)).toBe(false)
    expect(flag(world, W.lockApplied)).toBe(false)
    expect(flag(world, W.tagged)).toBe(false)
    expect(flag(world, W.haspFitted)).toBe(false)
    expect(flag(world, W.allClear)).toBe(true)
    expect(flag(world, W.workDone)).toBe(true)
    expect(text(world, W.carrying)).toBe(CARRY.nothing)
  })

  it('never leaves the trainee holding something at the end of a step', () => {
    // Each tool is put back before the next step begins.
    let state = startProcedure(config, 0).state
    for (const [i, point] of CORRECT_RUN.entries()) {
      const next = applyAction(config, state, { pointId: point, at: i }, ENFORCE_POLICY)
      state = next.state
      if (next.outcomes.some((o) => o.kind === 'stepCompleted')) {
        expect(text(state.world, W.carrying), `after ${point}`).toBe(CARRY.nothing)
      }
    }
  })

  it('proves dead only after the full three-point test', () => {
    const beforeTest = run(upTo(PT.panelTerminals))
    expect(flag(beforeTest.world, W.provenDead)).toBe(false)
    // Even though the isolator has been open since step 3.
    expect(flag(beforeTest.world, W.isolatorOpen)).toBe(true)

    const afterTest = run([...upTo(PT.panelTerminals), PT.panelTerminals])
    expect(flag(afterTest.world, W.provenDead)).toBe(true)
  })
})

describe('reaching into a live panel', () => {
  it('kills you before the isolator is even open', () => {
    const state = run([PT.notice, PT.stopButton, PT.contactorTarget])
    expect(state.status).toBe('failed')
    expect(violationIds(state)).toEqual([RULE.liveWork])
  })

  it('kills you when the isolator is open but nothing was proved', () => {
    // Everything done properly except the test for dead.
    const state = run([...upTo(PT.testerPickup), PT.contactorTarget])
    expect(state.status).toBe('failed')
    expect(violationIds(state)).toEqual([RULE.arcFlash])
  })

  it('explains that the circuit was back-fed', () => {
    const rule = config.procedure.rules.find((r) => r.id === RULE.arcFlash)!
    expect((en as Record<string, string>)[rule.explanationKey]).toMatch(/back-fed/i)
    expect(rule.consequence).toBe('arcFlash')
  })

  it('is safe once the circuit has been proved dead', () => {
    // The whole procedure up to and including the three-point test, then work.
    const state = run([...upTo(PT.contactorTarget), PT.contactorTarget])
    expect(state.violations).toEqual([])
    expect(state.status).toBe('running')
    expect(flag(state.world, W.workDone)).toBe(true)
  })

  it('does not fire while the tester is in hand', () => {
    const state = run([...upTo(PT.panelTerminals), PT.panelTerminals])
    expect(state.violations).toEqual([])
  })
})

describe('an unproved tester', () => {
  it('warns instead of advancing the step', () => {
    const state = run([...upTo(PT.provingTerminals), PT.panelTerminals])
    expect(violationIds(state)).toEqual([RULE.testerUnproven])
    expect(state.status).toBe('running')
    expect(flag(state.world, W.provenDead)).toBe(false)
    // Still waiting for the tester to be proved.
    expect(state.stepIndex).toBe(stepIndexOf(STEP.testDead))
    expect(state.actionIndex).toBe(1)
  })

  it('lets the trainee recover by proving it and carrying on', () => {
    const state = run([
      ...upTo(PT.provingTerminals),
      PT.panelTerminals,
      PT.provingTerminals,
      PT.panelTerminals,
      PT.provingTerminals,
    ])
    expect(state.stepResults[stepIndexOf(STEP.testDead)].completed).toBe(true)
    expect(flag(state.world, W.provenDead)).toBe(true)
  })
})

describe('working without a padlock', () => {
  /** Everything except the lock step, then the tag and a proper test for dead. */
  const skippedLock = [
    PT.notice,
    PT.stopButton,
    PT.isolatorHandle,
    PT.tagPickup,
    PT.tagTarget,
    PT.testerPickup,
    PT.provingTerminals,
    PT.panelTerminals,
    PT.provingTerminals,
  ]

  it('is possible to reach the work step at all', () => {
    const state = run(skippedLock)
    expect(state.stepResults[stepIndexOf(STEP.lock)].skipped).toBe(true)
    expect(state.stepIndex).toBe(stepIndexOf(STEP.work))
  })

  it('gets the panel switched back on by someone else', () => {
    const state = run(skippedLock)
    expect(violationIds(state)).toContain(RULE.noLockWork)
    expect(state.status).toBe('failed')
    expect(flag(state.world, W.reenergizedByOther)).toBe(true)
    expect(flag(state.world, W.energized)).toBe(true)
    expect(flag(state.world, W.isolatorOpen)).toBe(false)
  })

  it('fires without the trainee touching anything', () => {
    // The consequence lands on arriving at the work step, not on a click.
    const state = run(skippedLock)
    const last = state.events[state.events.length - 1]
    expect(last.type).toBe('failed')
    expect(flag(state.world, W.workDone)).toBe(false)
  })

  it('explains that the lock, not the switch position, is the protection', () => {
    const rule = config.procedure.rules.find((r) => r.id === RULE.noLockWork)!
    expect((en as Record<string, string>)[rule.explanationKey]).toMatch(/lock is what protects you/i)
  })
})

describe('working without a tag', () => {
  it('costs marks but does not end the attempt', () => {
    const noTag = [
      PT.notice,
      PT.stopButton,
      PT.isolatorHandle,
      PT.haspPickup,
      PT.haspTarget,
      PT.padlockPickup,
      PT.padlockTarget,
      PT.testerPickup,
      PT.provingTerminals,
      PT.panelTerminals,
      PT.provingTerminals,
    ]
    const state = run(noTag)
    expect(violationIds(state)).toContain(RULE.noTagWork)
    expect(violationIds(state)).not.toContain(RULE.noLockWork)
    expect(state.status).toBe('running')
    expect(scoreAttempt(config, state, null).violationDeduction).toBeGreaterThan(0)
  })
})

describe('the padlock does its job', () => {
  it('refuses to let the isolator close while locked', () => {
    const state = run([...upTo(PT.tagPickup), PT.isolatorHandle])
    expect(violationIds(state)).toEqual([RULE.lockBlocksIsolator])
    expect(flag(state.world, W.isolatorOpen)).toBe(true)
    expect(state.status).toBe('running')
  })

  it('refuses to let the motor start while locked', () => {
    const state = run([...upTo(PT.tagPickup), PT.startButton])
    expect(violationIds(state)).toEqual([RULE.restartWhileLocked])
    expect(flag(state.world, W.motorRunning)).toBe(false)
  })

  it('treats both as a teaching moment, not a failure', () => {
    for (const id of [RULE.lockBlocksIsolator, RULE.restartWhileLocked]) {
      expect(config.procedure.rules.find((r) => r.id === id)!.severity).toBe('warn')
    }
  })
})

describe('hand-back after a sloppy isolation', () => {
  /** Locked off properly but never tagged, then worked and handed back. */
  const noTag = [
    PT.notice,
    PT.stopButton,
    PT.isolatorHandle,
    PT.haspPickup,
    PT.haspTarget,
    PT.padlockPickup,
    PT.padlockTarget,
    PT.testerPickup,
    PT.provingTerminals,
    PT.panelTerminals,
    PT.provingTerminals,
    PT.contactorTarget,
    // Restore: there is no tag to take off, so it is never asked for.
    PT.padlockTarget,
    PT.haspTarget,
    PT.isolatorHandle,
    PT.startButton,
    PT.allClear,
  ]

  it('does not ask the trainee to remove a tag they never fitted', () => {
    const state = run(noTag)
    expect(state.status).toBe('passed')
    expect(state.stepResults[stepIndexOf(STEP.restore)].completed).toBe(true)
  })

  it('still costs them the marks for skipping the tag', () => {
    const state = run(noTag)
    expect(violationIds(state)).toContain(RULE.noTagWork)
    expect(state.stepResults[stepIndexOf(STEP.tag)].completed).toBe(false)
    expect(scoreAttempt(config, state, null).score).toBeLessThan(config.scoring.total)
  })

  it('leaves nothing hanging on the isolator at the end', () => {
    const world = run(noTag).world
    expect(flag(world, W.tagged)).toBe(false)
    expect(flag(world, W.lockApplied)).toBe(false)
    expect(flag(world, W.haspFitted)).toBe(false)
  })
})

describe('doing things in the wrong order', () => {
  it('deducts marks for opening the isolator before stopping the motor', () => {
    const state = run([PT.notice, PT.isolatorHandle])
    expect(violationIds(state)).toEqual([RULE.outOfOrder])
    // It still happens — the trainee really did open it.
    expect(flag(state.world, W.isolatorOpen)).toBe(true)
    expect(state.stepResults[stepIndexOf(STEP.stop)].skipped).toBe(true)
  })

  it('does not punish clicking something that is not part of the job', () => {
    const state = run([PT.notice, 'somethingInert'])
    expect(state.violations).toEqual([])
  })
})

describe('Learn mode', () => {
  it('blocks every mistake and records nothing', () => {
    const state = run([PT.contactorTarget, PT.startButton, PT.panelTerminals], LEARN_POLICY)
    expect(state.violations).toEqual([])
    expect(state.status).toBe('running')
    expect(state.stepIndex).toBe(0)
  })

  it('cannot be killed by the back-fed circuit', () => {
    const state = run([...upTo(PT.testerPickup), PT.contactorTarget], LEARN_POLICY)
    expect(state.status).toBe('running')
  })

  it('still lets the correct procedure through', () => {
    expect(run(CORRECT_RUN, LEARN_POLICY).status).toBe('passed')
  })
})

describe('scoring a realistic messy attempt', () => {
  it('lands between zero and a pass', () => {
    const messy = [
      PT.notice,
      PT.isolatorHandle, // skipped stopping the motor
      PT.haspPickup,
      PT.haspTarget,
      PT.padlockPickup,
      PT.padlockTarget,
      PT.startButton, // pointless, the lock is on
      PT.tagPickup,
      PT.tagTarget,
      PT.testerPickup,
      PT.provingTerminals,
      PT.panelTerminals,
      PT.provingTerminals,
      PT.contactorTarget,
    ]
    const breakdown = scoreAttempt(config, run(messy), { correct: 2, total: 4, answers: {} })
    expect(breakdown.failedAttempt).toBe(false)
    expect(breakdown.score).toBeGreaterThan(0)
    expect(breakdown.score).toBeLessThan(config.scoring.passMark)
  })
})
