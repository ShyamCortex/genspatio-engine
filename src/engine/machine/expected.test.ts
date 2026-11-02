/**
 * The three younger rules of the expected-action contract:
 *  - an action can accept alternative points, and its effect learns which;
 *  - a continuous action refuses a raw click — only the tick completes it;
 *  - a hazard threshold that changes the world settles stale expected actions,
 *    exactly as a click would.
 */

import { describe, expect, it } from 'vitest'
import type { ModuleConfig } from '../types/module'
import { flag, text } from '../types/world'
import { ENFORCE_POLICY, applyAction, startProcedure } from './procedure'
import { tick } from './tick'
import { makeConfig, act } from './fixtures'

describe('alternative points', () => {
  function choiceConfig(): ModuleConfig {
    return makeConfig({
      procedure: {
        initialWorld: { chosen: '' },
        steps: [
          {
            id: 'choose',
            titleKey: 't.c',
            instructionKey: 't.c.i',
            hintKey: 't.c.h',
            points: 10,
            actions: [
              {
                id: 'a-choose',
                pointId: 'goodPoint',
                altPointIds: ['fairPoint', 'poorPoint'],
                labelKey: 't.a',
                effect: (_world, action) => ({ chosen: action?.pointId ?? '?' }),
              },
            ],
          },
          {
            id: 'after',
            titleKey: 't.d',
            instructionKey: 't.d.i',
            hintKey: 't.d.h',
            points: 10,
            actions: [{ id: 'a-after', pointId: 'afterPoint', labelKey: 't.a' }],
          },
        ],
        rules: [],
      },
    })
  }

  it('accepts the primary point', () => {
    const config = choiceConfig()
    const start = startProcedure(config, 0).state
    const { state, outcomes } = applyAction(config, start, act('goodPoint'), ENFORCE_POLICY)
    expect(outcomes[0].kind).toBe('stepCompleted')
    expect(text(state.world, 'chosen')).toBe('goodPoint')
  })

  it('accepts an alternative, and the effect learns which was taken', () => {
    const config = choiceConfig()
    const start = startProcedure(config, 0).state
    const { state, outcomes } = applyAction(config, start, act('poorPoint'), ENFORCE_POLICY)
    expect(outcomes[0].kind).toBe('stepCompleted')
    expect(text(state.world, 'chosen')).toBe('poorPoint')
    expect(state.violations).toHaveLength(0)
  })

  it('supports a forward jump into a step whose first action is an alternative', () => {
    const config = choiceConfig()
    // Move the choice to the second step so there is something to jump over.
    config.procedure.steps.reverse()
    const start = startProcedure(config, 0).state
    const { state } = applyAction(config, start, act('fairPoint'), ENFORCE_POLICY)
    expect(text(state.world, 'chosen')).toBe('fairPoint')
    expect(state.stepResults[0].skipped).toBe(true)
  })
})

describe('continuous actions and clicks', () => {
  function holdConfig(): ModuleConfig {
    return makeConfig({
      procedure: {
        initialWorld: { held: false },
        steps: [
          {
            id: 'hold',
            titleKey: 't.h',
            instructionKey: 't.h.i',
            hintKey: 't.h.hint',
            points: 10,
            actions: [
              {
                id: 'a-hold',
                pointId: 'holdPoint',
                labelKey: 't.a',
                continuous: { mode: 'hold', durationMs: 1000 },
                effect: () => ({ held: true }),
              },
            ],
          },
        ],
        rules: [],
      },
    })
  }

  it('refuses a raw click with the step hint', () => {
    const config = holdConfig()
    const start = startProcedure(config, 0).state
    const { state, outcomes } = applyAction(config, start, act('holdPoint'), ENFORCE_POLICY)
    expect(outcomes[0]).toEqual({ kind: 'blocked', reasonKey: 't.h.hint' })
    expect(flag(state.world, 'held')).toBe(false)
    expect(state.status).toBe('running')
  })

  it('completes through the tick as normal', () => {
    const config = holdConfig()
    const start = startProcedure(config, 0).state
    const { state } = tick(config, start, { engaged: true }, 1100, 1, ENFORCE_POLICY)
    expect(flag(state.world, 'held')).toBe(true)
    expect(state.status).toBe('passed')
  })
})

describe('point-level effects', () => {
  it('patches the world on every dispatch, expected or not', () => {
    const config = makeConfig({
      points: [
        {
          id: 'lever',
          objectId: 'x',
          offset: [0, 0, 0],
          labelKey: 't.l',
          kind: 'lever' as const,
          effect: () => ({ leverPulled: true }),
        },
      ],
    })
    const start = startProcedure(config, 0).state

    // 'lever' is no step's action: procedurally inert, physically real.
    const { state, outcomes } = applyAction(config, start, act('lever'), ENFORCE_POLICY)
    expect(outcomes[0]).toEqual({ kind: 'ignored' })
    expect(flag(state.world, 'leverPulled')).toBe(true)
  })

  it('applies before rules, so a rule sees the touched world', () => {
    const config = makeConfig()
    config.points = [
      {
        id: 'wire',
        objectId: 'x',
        offset: [0, 0, 0],
        labelKey: 't.w',
        kind: 'terminal' as const,
        effect: () => ({ touchedWire: true }),
      },
    ]
    config.procedure.rules = [
      {
        id: 'zap',
        trigger: 'action',
        when: (ctx) => flag(ctx.world, 'touchedWire'),
        severity: 'fail',
        titleKey: 't.z',
        explanationKey: 't.z.why',
      },
      ...config.procedure.rules,
    ]
    const start = startProcedure(config, 0).state
    const { state } = applyAction(config, start, act('wire'), ENFORCE_POLICY)
    expect(state.status).toBe('failed')
  })
})

describe('settling after a hazard threshold', () => {
  it('skips an expected action whose skipWhen was made true by a threshold', () => {
    const config = makeConfig({
      procedure: {
        initialWorld: { level: 0, tooLate: false, evacuated: false },
        steps: [
          {
            id: 'fight',
            titleKey: 't.f',
            instructionKey: 't.f.i',
            hintKey: 't.f.h',
            points: 10,
            actions: [
              {
                id: 'a-fight',
                pointId: 'fightPoint',
                labelKey: 't.a',
                skipWhen: (world) => flag(world, 'tooLate'),
              },
            ],
          },
          {
            id: 'leave',
            titleKey: 't.l',
            instructionKey: 't.l.i',
            hintKey: 't.l.h',
            points: 10,
            actions: [
              { id: 'a-leave', pointId: 'leavePoint', labelKey: 't.a', effect: () => ({ evacuated: true }) },
            ],
          },
        ],
        rules: [],
      },
      hazards: [
        {
          id: 'danger',
          key: 'level',
          rate: () => 10,
          thresholds: [{ id: 'late', at: 5, effect: () => ({ tooLate: true }) }],
        },
      ],
    })

    const start = startProcedure(config, 0).state
    const { state, outcomes } = tick(config, start, {}, 1000, 1, ENFORCE_POLICY)
    // The threshold rerouted the procedure: fighting is over, leaving is next.
    expect(flag(state.world, 'tooLate')).toBe(true)
    expect(state.stepIndex).toBe(1)
    expect(outcomes.some((o) => o.kind === 'stepCompleted')).toBe(true)
  })
})
