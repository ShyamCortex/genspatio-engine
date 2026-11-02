/**
 * The tick: hazards that grow between clicks, and clicks that take time.
 *
 * Everything here feeds fixed timesteps — determinism is the whole point.
 * A hazard module's attempt is replayable exactly when the same tick sequence
 * is fed back, which is what these tests hold the reducer to.
 */

import { describe, expect, it } from 'vitest'
import type { ModuleConfig } from '../types/module'
import { flag, num } from '../types/world'
import { ENFORCE_POLICY, LEARN_POLICY, startProcedure, applyAction } from './procedure'
import { firedKeyFor, progressKeyFor, tick } from './tick'
import { makeConfig } from './fixtures'

// ---------------------------------------------------------------------------
// A synthetic module with one hold action, one sweep action, and one hazard.
// ---------------------------------------------------------------------------

const AIM = 'aimPoint'
const SWEEP = 'sweepPoint'

const HOLD_SPEC = { mode: 'hold' as const, durationMs: 1000, decayPerSecond: 0.5 }
const SWEEP_SPEC = { mode: 'sweep' as const, sweeps: 2 }

function tickConfig(overrides: Partial<ModuleConfig> = {}): ModuleConfig {
  return makeConfig({
    procedure: {
      initialWorld: { fireLevel: 0, ignited: true, suppressing: false },
      steps: [
        {
          id: 'aim',
          titleKey: 't.aim',
          instructionKey: 't.aim.i',
          hintKey: 't.aim.h',
          points: 10,
          actions: [
            {
              id: 'a-aim',
              pointId: AIM,
              labelKey: 't.a',
              continuous: HOLD_SPEC,
              effect: () => ({ suppressing: true }),
            },
          ],
        },
        {
          id: 'sweep',
          titleKey: 't.sweep',
          instructionKey: 't.sweep.i',
          hintKey: 't.sweep.h',
          points: 10,
          actions: [
            { id: 'a-sweep', pointId: SWEEP, labelKey: 't.a', continuous: SWEEP_SPEC },
          ],
        },
      ],
      rules: [
        {
          id: 'flashover',
          trigger: 'hazard',
          when: () => true,
          severity: 'fail',
          consequence: 'alarm',
          titleKey: 't.flashover',
          explanationKey: 't.flashover.why',
        },
        {
          id: 'smoke-warning',
          trigger: 'hazard',
          when: () => true,
          severity: 'warn',
          titleKey: 't.smoke',
          explanationKey: 't.smoke.why',
        },
      ],
    },
    hazards: [
      {
        id: 'fire',
        key: 'fireLevel',
        // Grows while burning, shrinks under suppression — the rate reads the
        // world, which is what makes "aim at the base" reduce the fire.
        rate: (world) => (flag(world, 'suppressing') ? -2 : 1),
        min: 0,
        max: 10,
        activeWhen: (world) => flag(world, 'ignited'),
        thresholds: [
          { id: 'smoke', at: 2, ruleId: 'smoke-warning' },
          { id: 'out', at: 0.5, direction: 'falling', effect: () => ({ ignited: false }) },
        ],
      },
    ],
    ...overrides,
  })
}

const start = (config: ModuleConfig) => startProcedure(config, 0).state

// ---------------------------------------------------------------------------

describe('hazard evolution', () => {
  it('grows by rate × dt', () => {
    const config = tickConfig()
    const { state } = tick(config, start(config), {}, 500, 1, ENFORCE_POLICY)
    expect(num(state.world, 'fireLevel')).toBeCloseTo(0.5, 6)
  })

  it('is deterministic: two half ticks equal one full tick', () => {
    const config = tickConfig()
    const whole = tick(config, start(config), {}, 1000, 1, ENFORCE_POLICY).state
    const halfway = tick(config, start(config), {}, 500, 1, ENFORCE_POLICY).state
    const halves = tick(config, halfway, {}, 500, 1, ENFORCE_POLICY).state
    expect(num(halves.world, 'fireLevel')).toBeCloseTo(num(whole.world, 'fireLevel'), 6)
  })

  it('clamps at max', () => {
    const config = tickConfig()
    const { state } = tick(config, start(config), {}, 60_000, 1, ENFORCE_POLICY)
    expect(num(state.world, 'fireLevel')).toBe(10)
  })

  it('clamps at min under a negative rate', () => {
    const config = tickConfig()
    let state: ReturnType<typeof start> = {
      ...start(config),
      world: { ...start(config).world, suppressing: true, fireLevel: 0.2 },
    }
    // Falling through 0.5 already happened; from 0.2 downwards it just floors.
    state = tick(config, state, {}, 5_000, 1, ENFORCE_POLICY).state
    expect(num(state.world, 'fireLevel')).toBe(0)
  })

  it('does not evolve while activeWhen is false', () => {
    const config = tickConfig()
    const base = start(config)
    const dormant = { ...base, world: { ...base.world, ignited: false } }
    const { state } = tick(config, dormant, {}, 1000, 1, ENFORCE_POLICY)
    expect(num(state.world, 'fireLevel')).toBe(0)
  })

  it('lets the rate respond to the world', () => {
    const config = tickConfig()
    const base = start(config)
    const burning = tick(config, base, {}, 2000, 1, ENFORCE_POLICY).state
    const suppressed = {
      ...burning,
      world: { ...burning.world, suppressing: true },
    }
    const after = tick(config, suppressed, {}, 500, 2, ENFORCE_POLICY).state
    expect(num(after.world, 'fireLevel')).toBeLessThan(num(burning.world, 'fireLevel'))
  })
})

describe('hazard thresholds', () => {
  it('fires a hazard rule on a rising crossing, recording a violation', () => {
    const config = tickConfig()
    const { state, outcomes } = tick(config, start(config), {}, 2500, 1, ENFORCE_POLICY)
    expect(state.violations.map((v) => v.ruleId)).toContain('smoke-warning')
    expect(outcomes.some((o) => o.kind === 'violation' && o.ruleId === 'smoke-warning')).toBe(true)
    expect(state.world[firedKeyFor('fire', 'smoke')]).toBe(true)
  })

  it('fires once and never again by default', () => {
    const config = tickConfig()
    let state = tick(config, start(config), {}, 2500, 1, ENFORCE_POLICY).state
    // Drop back below and rise through the threshold again.
    state = { ...state, world: { ...state.world, fireLevel: 0.6, suppressing: false } }
    state = tick(config, state, {}, 3000, 2, ENFORCE_POLICY).state
    expect(state.violations.filter((v) => v.ruleId === 'smoke-warning')).toHaveLength(1)
  })

  it('refires when once is false', () => {
    const config = tickConfig()
    config.hazards![0].thresholds = [
      { id: 'smoke', at: 2, ruleId: 'smoke-warning', once: false },
    ]
    let state = tick(config, start(config), {}, 2500, 1, ENFORCE_POLICY).state
    state = { ...state, world: { ...state.world, fireLevel: 0.6 } }
    state = tick(config, state, {}, 3000, 2, ENFORCE_POLICY).state
    expect(state.violations.filter((v) => v.ruleId === 'smoke-warning')).toHaveLength(2)
  })

  it('honours a falling threshold', () => {
    const config = tickConfig()
    const base = start(config)
    const burning = { ...base, world: { ...base.world, fireLevel: 3, suppressing: true } }
    const { state } = tick(config, burning, {}, 2000, 1, ENFORCE_POLICY)
    // Crossed 0.5 on the way down: the fire went out.
    expect(flag(state.world, 'ignited')).toBe(false)
  })

  it('ends the attempt when the threshold rule is fatal', () => {
    const config = tickConfig()
    config.hazards![0].thresholds = [{ id: 'flash', at: 2, ruleId: 'flashover' }]
    const { state } = tick(config, start(config), {}, 2500, 1, ENFORCE_POLICY)
    expect(state.status).toBe('failed')
    expect(state.events.some((e) => e.type === 'failed')).toBe(true)
  })

  it('applies effects but fires no rules under the Learn policy', () => {
    const config = tickConfig()
    config.hazards![0].thresholds = [
      { id: 'flash', at: 2, ruleId: 'flashover', effect: () => ({ scorched: true }) },
    ]
    const { state } = tick(config, start(config), {}, 2500, 1, LEARN_POLICY)
    expect(flag(state.world, 'scorched')).toBe(true)
    expect(state.status).toBe('running')
    expect(state.violations).toHaveLength(0)
  })

  it('never fires a rule that is not declared trigger: hazard', () => {
    const config = tickConfig()
    // 'liveWork' style action rule from the fixture family — declare one here.
    config.procedure.rules.push({
      id: 'not-a-hazard',
      trigger: 'action',
      when: () => true,
      severity: 'fail',
      titleKey: 't.x',
      explanationKey: 't.x.why',
    })
    config.hazards![0].thresholds = [{ id: 'flash', at: 2, ruleId: 'not-a-hazard' }]
    const { state } = tick(config, start(config), {}, 2500, 1, ENFORCE_POLICY)
    expect(state.status).toBe('running')
    expect(state.violations).toHaveLength(0)
  })
})

describe('continuous interactions', () => {
  it('advances hold progress by dt over duration while engaged', () => {
    const config = tickConfig()
    const { state } = tick(config, start(config), { engaged: true }, 250, 1, ENFORCE_POLICY)
    expect(num(state.world, progressKeyFor(HOLD_SPEC, 'a-aim'))).toBeCloseTo(0.25, 6)
  })

  it('decays while not engaged, and floors at zero', () => {
    const config = tickConfig()
    const key = progressKeyFor(HOLD_SPEC, 'a-aim')
    let state = tick(config, start(config), { engaged: true }, 400, 1, ENFORCE_POLICY).state
    state = tick(config, state, {}, 400, 2, ENFORCE_POLICY).state
    expect(num(state.world, key)).toBeCloseTo(0.2, 6) // 0.4 − 0.5·0.4
    state = tick(config, state, {}, 10_000, 3, ENFORCE_POLICY).state
    expect(num(state.world, key)).toBe(0)
  })

  it('holds progress when no decay is configured', () => {
    const config = tickConfig()
    config.procedure.steps[0].actions[0].continuous = { mode: 'hold', durationMs: 1000 }
    const key = progressKeyFor({ mode: 'hold' }, 'a-aim')
    let state = tick(config, start(config), { engaged: true }, 400, 1, ENFORCE_POLICY).state
    state = tick(config, state, {}, 5000, 2, ENFORCE_POLICY).state
    expect(num(state.world, key)).toBeCloseTo(0.4, 6)
  })

  it('completes the action through the ordinary machine at progress 1', () => {
    const config = tickConfig()
    const { state, outcomes } = tick(
      config,
      start(config),
      { engaged: true },
      1100,
      5,
      ENFORCE_POLICY,
    )
    // The hold amounted to the expected action: step done, world effect applied.
    expect(flag(state.world, 'suppressing')).toBe(true)
    expect(state.stepIndex).toBe(1)
    expect(outcomes.some((o) => o.kind === 'stepCompleted')).toBe(true)
    expect(state.events.some((e) => e.type === 'action' && e.pointId === AIM && e.accepted)).toBe(
      true,
    )
  })

  it('lets a completion effect reach hazard rates in the same tick', () => {
    const config = tickConfig()
    const before = tick(config, start(config), { engaged: true }, 999, 1, ENFORCE_POLICY).state
    // This tick completes the hold (effect sets suppressing) and THEN runs the
    // hazard — which must already see suppression.
    const growingAlone = num(before.world, 'fireLevel')
    const { state } = tick(config, before, { engaged: true }, 1000, 2, ENFORCE_POLICY)
    expect(num(state.world, 'fireLevel')).toBeLessThan(growingAlone + 1)
  })

  it('accumulates sweep progress from arc traversal, not time', () => {
    const config = tickConfig()
    let state = start(config)
    // Finish the hold step first.
    state = tick(config, state, { engaged: true }, 1100, 1, ENFORCE_POLICY).state
    expect(state.stepIndex).toBe(1)

    state = tick(config, state, { sweepDelta: 0.5 }, 16, 2, ENFORCE_POLICY).state
    expect(num(state.world, progressKeyFor(SWEEP_SPEC, 'a-sweep'))).toBeCloseTo(0.25, 6)
    // Idle time with no decay configured: nothing moves.
    const idle = tick(config, state, {}, 5000, 3, ENFORCE_POLICY).state
    expect(num(idle.world, progressKeyFor(SWEEP_SPEC, 'a-sweep'))).toBeCloseTo(0.25, 6)

    state = tick(config, idle, { sweepDelta: -1.5 }, 16, 4, ENFORCE_POLICY).state
    expect(state.status).toBe('passed')
  })

  it('mirrors progress into a module-named key when one is given', () => {
    const config = tickConfig()
    config.procedure.steps[0].actions[0].continuous = {
      mode: 'hold',
      durationMs: 1000,
      progressKey: 'aimProgress',
    }
    const { state } = tick(config, start(config), { engaged: true }, 300, 1, ENFORCE_POLICY)
    expect(num(state.world, 'aimProgress')).toBeCloseTo(0.3, 6)
  })
})

describe('tick costs nothing when unused', () => {
  it('returns the same state object for a module with no hazards or continuous actions', () => {
    const config = makeConfig()
    const state = start(config)
    const result = tick(config, state, {}, 16, 1, ENFORCE_POLICY)
    expect(result.state).toBe(state)
    expect(result.outcomes).toHaveLength(0)
  })

  it('does nothing once the attempt is over', () => {
    const config = tickConfig()
    config.hazards![0].thresholds = [{ id: 'flash', at: 2, ruleId: 'flashover' }]
    const failed = tick(config, start(config), {}, 2500, 1, ENFORCE_POLICY).state
    expect(failed.status).toBe('failed')
    const after = tick(config, failed, { engaged: true }, 1000, 2, ENFORCE_POLICY)
    expect(after.state).toBe(failed)
  })

  it('leaves the discrete machine untouched: a plain click still works mid-hazard', () => {
    const config = tickConfig()
    let state = tick(config, start(config), {}, 500, 1, ENFORCE_POLICY).state
    // An inert click while the fire grows must behave exactly as before.
    const clicked = applyAction(config, state, { pointId: 'nowhere', at: 2 }, ENFORCE_POLICY)
    expect(clicked.outcomes[0]).toEqual({ kind: 'ignored' })
  })
})
