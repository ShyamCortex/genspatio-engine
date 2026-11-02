import { describe, expect, it } from 'vitest'
import {
  ENFORCE_POLICY,
  LEARN_POLICY,
  actionLog,
  applyAction,
  elapsedSeconds,
  replay,
  requestHint,
  startProcedure,
} from './procedure'
import type { ProcedureState } from './procedure'
import { scoreAttempt } from './scoring'
import { HAPPY_PATH, P, RULE, act, makeConfig } from './fixtures'
import { flag } from '../types/world'

const config = makeConfig()

/** Run a sequence of point ids and hand back the final state. */
const run = (points: string[], policy = ENFORCE_POLICY): ProcedureState =>
  replay(config, points.map((p, i) => act(p, i * 1000)), policy)

const violationIds = (state: ProcedureState) => state.violations.map((v) => v.ruleId)

// ---------------------------------------------------------------------------

describe('starting', () => {
  it('begins on the first step with the module world', () => {
    const { state } = startProcedure(config, 100)
    expect(state.status).toBe('running')
    expect(state.stepIndex).toBe(0)
    expect(state.actionIndex).toBe(0)
    expect(state.world.prepped).toBe(false)
    expect(state.startedAt).toBe(100)
  })

  it('creates one result row per step', () => {
    const { state } = startProcedure(config, 0)
    expect(state.stepResults).toHaveLength(config.procedure.steps.length)
    expect(state.stepResults.every((r) => !r.completed && !r.skipped)).toBe(true)
  })

  it('does not share the world with the config', () => {
    const { state } = startProcedure(config, 0)
    state.world.prepped = true
    expect(config.procedure.initialWorld.prepped).toBe(false)
  })
})

describe('the correct order', () => {
  it('completes with no violations', () => {
    const state = run(HAPPY_PATH)
    expect(state.status).toBe('passed')
    expect(state.violations).toHaveLength(0)
    expect(state.stepResults.every((r) => r.completed)).toBe(true)
  })

  it('applies each action effect to the world', () => {
    const state = run(HAPPY_PATH)
    expect(flag(state.world, 'prepped')).toBe(true)
    expect(flag(state.world, 'locked')).toBe(true)
    expect(flag(state.world, 'worked')).toBe(true)
    expect(flag(state.world, 'done')).toBe(true)
  })

  it('advances within a multi-action step before completing it', () => {
    const state = run([P.prep, P.isolate, P.lock, P.work])
    expect(state.stepIndex).toBe(3)
    expect(state.actionIndex).toBe(1)
    expect(state.stepResults[3].completed).toBe(false)
  })

  it('reports the outcomes in order', () => {
    let state = startProcedure(config, 0).state
    for (const [i, point] of [P.prep, P.isolate, P.lock].entries()) {
      const step = applyAction(config, state, act(point), ENFORCE_POLICY)
      expect(step.outcomes).toEqual([{ kind: 'stepCompleted', stepIndex: i }])
      state = step.state
    }
    const last = applyAction(config, state, act(P.work), ENFORCE_POLICY)
    expect(last.outcomes).toEqual([{ kind: 'advanced', stepIndex: 3, actionIndex: 1 }])
  })

  it('emits a completion event and an end time', () => {
    const state = run(HAPPY_PATH)
    expect(state.events.some((e) => e.type === 'completed')).toBe(true)
    expect(state.endedAt).toBe(4000)
    expect(elapsedSeconds(state, 99999)).toBe(4)
  })

  it('ignores anything done after the procedure is finished', () => {
    const finished = run(HAPPY_PATH)
    const after = applyAction(config, finished, act(P.work, 9999), ENFORCE_POLICY)
    expect(after.outcomes).toEqual([{ kind: 'ignored' }])
    expect(after.state).toBe(finished)
  })
})

describe('inert clicks', () => {
  it('are ignored and cost nothing', () => {
    const { state } = startProcedure(config, 0)
    const result = applyAction(config, state, act(P.inert), ENFORCE_POLICY)
    expect(result.outcomes).toEqual([{ kind: 'ignored' }])
    expect(result.state.violations).toHaveLength(0)
    expect(result.state.stepIndex).toBe(0)
  })
})

describe('Learn policy', () => {
  it('blocks a wrong click with the step hint and records nothing', () => {
    const { state } = startProcedure(config, 0)
    const result = applyAction(config, state, act(P.work), LEARN_POLICY)
    expect(result.outcomes).toEqual([{ kind: 'blocked', reasonKey: 't.prep.h' }])
    expect(result.state.violations).toHaveLength(0)
    expect(result.state.stepIndex).toBe(0)
    expect(result.state.status).toBe('running')
  })

  it('never lets a fatal rule fire', () => {
    const state = run([P.work, P.work, P.work], LEARN_POLICY)
    expect(state.status).toBe('running')
    expect(state.violations).toHaveLength(0)
  })

  it('still accepts correct actions', () => {
    const state = run(HAPPY_PATH, LEARN_POLICY)
    expect(state.status).toBe('passed')
  })
})

describe('rule precedence', () => {
  it('fires the first matching rule and only that one', () => {
    // Touching the work point while it is still live matches BOTH the fatal
    // live-work rule and the out-of-order rule. The fatal one is listed first.
    const { state } = startProcedure(config, 0)
    const result = applyAction(config, state, act(P.work), ENFORCE_POLICY)
    expect(violationIds(result.state)).toEqual([RULE.liveWork])
    expect(result.state.status).toBe('failed')
  })

  it('stops the machine on a fatal violation', () => {
    const state = run([P.work, P.prep, P.isolate])
    expect(state.status).toBe('failed')
    expect(state.stepIndex).toBe(0)
    expect(flag(state.world, 'prepped')).toBe(false)
    expect(state.endedAt).toBe(0)
  })

  it('records a failed event naming the rule', () => {
    const state = run([P.work])
    expect(state.events.some((e) => e.type === 'failed' && e.ruleId === RULE.liveWork)).toBe(true)
  })

  it('keeps running after a non-fatal violation', () => {
    // Going back to an earlier step's point is out of order but survivable.
    const state = run([P.prep, P.isolate, P.prep])
    expect(state.status).toBe('running')
    expect(violationIds(state)).toEqual([RULE.outOfOrder])
  })

  it('does not end the attempt when failEndsAttempt is off', () => {
    const lenient = makeConfig()
    lenient.scoring = { ...lenient.scoring, failEndsAttempt: false }
    const state = replay(lenient, [act(P.work)], ENFORCE_POLICY)
    // The attempt carries on, so the trainee walks into the next consequence
    // too — which is the honest result of a config that never stops anyone.
    expect(state.status).toBe('running')
    expect(violationIds(state)).toContain(RULE.liveWork)
  })
})

describe('skipping forward', () => {
  // Isolating removes the hazard; locking keeps it removed. Skipping only the
  // lock is therefore survivable right up to the moment work begins.
  const skippedLock = [P.prep, P.isolate, P.work]

  it('lets a trainee start a later step, marking the skipped one', () => {
    const state = run(skippedLock)
    expect(state.stepResults[2].skipped).toBe(true)
    expect(state.stepResults[2].completed).toBe(false)
  })

  it('fires the deferred consequence on entering the step', () => {
    const state = run(skippedLock)
    expect(violationIds(state)).toContain(RULE.unlockedWork)
    expect(state.status).toBe('failed')
  })

  it('records the out-of-order departure as well as the consequence', () => {
    const state = run(skippedLock)
    // Out-of-order fires on the action; the on-enter rule fires on arrival.
    expect(violationIds(state)).toEqual([RULE.outOfOrder, RULE.unlockedWork])
  })

  it('refuses to jump over a mandatory step', () => {
    const strict = makeConfig()
    strict.procedure = {
      ...strict.procedure,
      steps: strict.procedure.steps.map((s) => (s.id === 'lock' ? { ...s, mandatory: true } : s)),
    }
    const state = replay(strict, skippedLock.map((p, i) => act(p, i)), ENFORCE_POLICY)
    expect(state.stepIndex).toBe(2)
    expect(state.stepResults[2].skipped).toBe(false)
    expect(state.status).toBe('running')
  })

  it('cannot drop into the middle of a step', () => {
    // `finish` is the second action of the work step, so it is not an entry point.
    const state = run([P.prep, P.isolate, P.lock, P.finish])
    expect(state.stepIndex).toBe(3)
    expect(state.actionIndex).toBe(0)
    expect(flag(state.world, 'done')).toBe(false)
  })
})

describe('actions that no longer apply', () => {
  /** A config whose final action is only relevant if the lock went on. */
  const withSkippable = () => {
    const c = makeConfig()
    c.procedure = {
      ...c.procedure,
      steps: c.procedure.steps.map((s) =>
        s.id === 'work'
          ? {
              ...s,
              actions: [
                s.actions[0],
                { ...s.actions[1], skipWhen: (w: Record<string, unknown>) => w.locked !== true },
              ],
            }
          : s,
      ),
    }
    return c
  }

  it('advances past them without asking', () => {
    const c = withSkippable()
    // Skip the lock, so the final action of the work step does not apply.
    // The on-enter rule is fatal, so relax it for this test.
    c.procedure = {
      ...c.procedure,
      steps: c.procedure.steps.map((s) => (s.id === 'work' ? { ...s, onEnterRuleIds: [] } : s)),
    }
    const state = replay(c, [act(P.prep), act(P.isolate), act(P.work)], ENFORCE_POLICY)
    expect(state.status).toBe('passed')
    expect(state.stepResults[3].completed).toBe(true)
  })

  it('still asks for them when they do apply', () => {
    const c = withSkippable()
    const state = replay(
      c,
      [act(P.prep), act(P.isolate), act(P.lock), act(P.work)],
      ENFORCE_POLICY,
    )
    expect(state.status).toBe('running')
    expect(state.actionIndex).toBe(1)
  })

  it('adds no event and no penalty of their own', () => {
    const c = withSkippable()
    c.procedure = {
      ...c.procedure,
      steps: c.procedure.steps.map((s) => (s.id === 'work' ? { ...s, onEnterRuleIds: [] } : s)),
    }
    const state = replay(c, [act(P.prep), act(P.isolate), act(P.work)], ENFORCE_POLICY)
    // One violation only: skipping the lock step. Nothing is attributed to the
    // action the machine fast-forwarded past.
    expect(violationIds(state)).toEqual([RULE.outOfOrder])
    expect(state.events.filter((e) => e.type === 'action')).toHaveLength(3)
  })
})

describe('deferred consequences', () => {
  it('do not fire when the world is in order', () => {
    const state = run([P.prep, P.isolate, P.lock, P.work])
    expect(state.violations).toHaveLength(0)
    expect(state.status).toBe('running')
  })

  it('are attributed to the step they fired on', () => {
    const state = run([P.prep, P.isolate, P.work])
    const recorded = state.violations.find((v) => v.ruleId === RULE.unlockedWork)!
    expect(recorded.stepIndex).toBe(3)
    expect(state.stepResults[3].violations).toBe(1)
  })
})

describe('hints', () => {
  it('are counted and logged', () => {
    let state = startProcedure(config, 0).state
    state = requestHint(state, 10).state
    state = requestHint(state, 20).state
    expect(state.hintsUsed).toBe(2)
    expect(state.events.filter((e) => e.type === 'hint')).toHaveLength(2)
  })

  it('are ignored once the attempt is over', () => {
    const failed = run([P.work])
    const after = requestHint(failed, 500)
    expect(after.state.hintsUsed).toBe(0)
  })
})

describe('purity', () => {
  it('never mutates the state it is given', () => {
    const { state } = startProcedure(config, 0)
    const before = JSON.stringify(state)
    applyAction(config, state, act(P.prep), ENFORCE_POLICY)
    applyAction(config, state, act(P.work), ENFORCE_POLICY)
    expect(JSON.stringify(state)).toBe(before)
  })

  it('never mutates the world a rule or effect was handed', () => {
    const { state } = startProcedure(config, 0)
    const world = state.world
    applyAction(config, state, act(P.prep), ENFORCE_POLICY)
    expect(world.prepped).toBe(false)
  })

  it('replays an action log to exactly the same state', () => {
    // A messy attempt: a repeat, an out-of-order click and a skipped step.
    const original = run([P.prep, P.prep, P.lock, P.isolate, P.work, P.finish])
    const replayed = replay(config, actionLog(original), ENFORCE_POLICY)
    expect(JSON.stringify(replayed)).toBe(JSON.stringify(original))
  })

  it('logs exactly one event per action, even when the action skips a step', () => {
    const state = run([P.prep, P.isolate, P.work])
    const actions = state.events.filter((e) => e.type === 'action')
    expect(actions).toHaveLength(3)
    expect(actionLog(state).map((a) => a.pointId)).toEqual([P.prep, P.isolate, P.work])
  })

  it('is deterministic', () => {
    expect(JSON.stringify(run(HAPPY_PATH))).toBe(JSON.stringify(run(HAPPY_PATH)))
  })
})

describe('scoring', () => {
  const quizPerfect = { correct: 2, total: 2, answers: {} }

  it('gives full marks for a clean run with a clean quiz', () => {
    const breakdown = scoreAttempt(config, run(HAPPY_PATH), quizPerfect)
    expect(breakdown.score).toBe(100)
    expect(breakdown.passed).toBe(true)
    expect(breakdown.failedAttempt).toBe(false)
    expect(breakdown.stepsCompleted).toBe(4)
  })

  it('awards the procedure and quiz portions separately', () => {
    const breakdown = scoreAttempt(config, run(HAPPY_PATH), { correct: 1, total: 2, answers: {} })
    expect(breakdown.procedureEarned).toBe(80)
    expect(breakdown.quizEarned).toBe(10)
    expect(breakdown.score).toBe(90)
  })

  it('deducts for hints', () => {
    let state = run([P.prep])
    state = requestHint(state, 5).state
    state = requestHint(state, 6).state
    const breakdown = scoreAttempt(config, state, null)
    expect(breakdown.hintDeduction).toBe(4)
  })

  it('deducts for violations', () => {
    const state = run([P.prep, P.isolate, P.prep])
    const breakdown = scoreAttempt(config, state, null)
    expect(breakdown.violationDeduction).toBe(5)
  })

  it('never rewards more violations', () => {
    const clean = scoreAttempt(config, run(HAPPY_PATH), quizPerfect).score
    const messy = scoreAttempt(
      config,
      run([P.prep, P.isolate, P.prep, P.prep, P.lock, P.work, P.finish]),
      quizPerfect,
    ).score
    expect(messy).toBeLessThanOrEqual(clean)
  })

  it('fails an attempt that ended in a fatal violation, whatever the marks', () => {
    const breakdown = scoreAttempt(config, run([P.work]), quizPerfect)
    expect(breakdown.failedAttempt).toBe(true)
    expect(breakdown.passed).toBe(false)
  })

  it('still shows partial credit for a failed attempt', () => {
    const breakdown = scoreAttempt(config, run([P.prep, P.isolate, P.work]), null)
    expect(breakdown.stepsCompleted).toBe(2)
    expect(breakdown.procedureEarned).toBeGreaterThan(0)
  })

  it('zeroes a failed attempt when the module asks for that', () => {
    const strict = makeConfig()
    strict.scoring = { ...strict.scoring, failedAttemptScore: 'zero' }
    const state = replay(strict, [act(P.prep), act(P.isolate), act(P.work)], ENFORCE_POLICY)
    expect(scoreAttempt(strict, state, null).score).toBe(0)
  })

  it('never goes below zero or above the total', () => {
    const punishing = makeConfig()
    punishing.scoring = { ...punishing.scoring, hintPenalty: 1000 }
    let state = replay(punishing, [act(P.prep)], ENFORCE_POLICY)
    state = requestHint(state, 1).state
    expect(scoreAttempt(punishing, state, null).score).toBe(0)

    const generous = scoreAttempt(config, run(HAPPY_PATH), { correct: 5, total: 2, answers: {} })
    expect(generous.score).toBeLessThanOrEqual(100)
  })
})

describe('config integrity', () => {
  it('references only rules that exist', () => {
    const ruleIds = new Set(config.procedure.rules.map((r) => r.id))
    for (const step of config.procedure.steps) {
      for (const id of step.onEnterRuleIds ?? []) expect(ruleIds.has(id), id).toBe(true)
    }
  })

  it('declares on-enter rules with the matching trigger', () => {
    for (const step of config.procedure.steps) {
      for (const id of step.onEnterRuleIds ?? []) {
        expect(config.procedure.rules.find((r) => r.id === id)!.trigger).toBe('stepEnter')
      }
    }
  })
})
