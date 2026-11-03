/**
 * The features block, and the promise it has to keep: a module that declares
 * nothing behaves exactly as modules did before it existed.
 */

import { describe, expect, it } from 'vitest'
import type { ModuleConfig } from './module'
import { DEFAULT_FEATURES, resolveFeatures, validateFeatures } from './module'
import { MODULES } from '@modules/registry'
import { startExplore, startProcedure } from '../machine/procedure'
import { moduleNeedsTick } from '../scene/TickDriver'

/** The smallest thing the resolver and validator will accept an opinion on. */
const stub = (over: Partial<ModuleConfig> = {}): ModuleConfig =>
  ({
    id: 'stub',
    titleKey: 't',
    subtitleKey: 's',
    instituteLineKey: 'i',
    locales: { en: {}, te: {}, hi: {} },
    scene: { camera: { position: [0, 0, 0], target: [0, 0, 0], fov: 60 }, objects: [], renderers: {} },
    points: [],
    procedure: { initialWorld: {}, steps: [], rules: [] },
    quiz: [],
    scoring: {
      total: 0,
      procedureWeight: 1,
      quizWeight: 0,
      hintPenalty: 0,
      penaltyBySeverity: { fail: 0, deduct: 0, warn: 0 },
      failEndsAttempt: false,
      failedAttemptScore: 'zero',
      passMark: 0,
    },
    ...over,
  }) as ModuleConfig

const EXPLORE = {
  briefing: false,
  modes: false,
  procedure: false,
  consequences: false,
  narration: false,
  quiz: false,
  scoring: false,
} as const

describe('resolveFeatures', () => {
  it('turns on every system a module that says nothing used to get', () => {
    expect(resolveFeatures(stub())).toEqual(DEFAULT_FEATURES)
    for (const [flag, value] of Object.entries(DEFAULT_FEATURES)) {
      // `walk` is the one exception, and it has to be: it does not add a
      // system beside the others, it REPLACES the camera. Defaulting it on
      // would hand LOTO's trainees a first-person controller.
      expect(value, flag).toBe(flag !== 'walk')
    }
  })

  it('fills in only the flags a partial block leaves out', () => {
    const features = resolveFeatures(stub({ features: { narration: false } }))
    expect(features.narration).toBe(false)
    expect(features.procedure).toBe(true)
    expect(features.quiz).toBe(true)
  })
})

describe('validateFeatures', () => {
  it('will not let a module walk with nowhere to walk', () => {
    const issues = validateFeatures(stub({ features: { ...EXPLORE, walk: true } }))
    expect(issues.join(' ')).toMatch(/no architecture/)
    expect(issues.join(' ')).toMatch(/floorEntry/)
  })

  it('accepts the all-on default with real procedural content', () => {
    const config = stub({
      quiz: [{ id: 'q', promptKey: 'p', options: [] }],
    })
    expect(validateFeatures(config)).toEqual([])
  })

  it('accepts a coherent explore module', () => {
    expect(validateFeatures(stub({ features: EXPLORE }))).toEqual([])
  })

  it('catches steps declared under a module with no step engine', () => {
    const config = stub({
      features: EXPLORE,
      procedure: {
        initialWorld: {},
        steps: [{ id: 's', titleKey: 't', instructionKey: 'i', hintKey: 'h', actions: [], points: 0 }],
        rules: [],
      },
    })
    expect(validateFeatures(config)).toContain('procedure is off but 1 step(s) are declared')
  })

  it('catches scoring left on with no procedure to score', () => {
    const config = stub({ features: { ...EXPLORE, scoring: true } })
    expect(validateFeatures(config)).toContain('scoring is on but there is no procedure to score')
  })

  it('catches a tour nothing will ever play', () => {
    const config = stub({ features: { narration: false }, tour: [{ narrationKey: 'x' }] })
    expect(validateFeatures(config)).toContain(
      'narration is off but a tour is declared, which nothing will ever play',
    )
  })
})

describe('the step engine, mounted or not', () => {
  it('starts an explore session without completing it on the spot', () => {
    const config = stub({ features: EXPLORE, procedure: { initialWorld: { lit: true }, steps: [], rules: [] } })
    const state = startExplore(config, 0)
    expect(state.status).toBe('running')
    expect(state.stepResults).toEqual([])
    expect(state.world).toEqual({ lit: true })
  })

  it('agrees with startProcedure today, without resting on why', () => {
    // settle() breaks out when there is no step to look at, so the two happen
    // to match for a zero-step module. An explore session must not depend on
    // that: make settle complete the attempt when the steps run out and this
    // assertion changes, while startExplore's must not.
    const config = stub({ features: EXPLORE })
    expect(startProcedure(config, 0).state.status).toBe(startExplore(config, 0).status)
  })

  it('never schedules a tick for a module with no procedure', () => {
    const config = stub({
      features: EXPLORE,
      hazards: [{ id: 'h', key: 'k', rate: () => 1 }],
    })
    expect(moduleNeedsTick(config)).toBe(false)
  })
})

describe('the modules already shipping', () => {
  // Hand-written modules only. A generated one (gen-*) declares what it was
  // given: Compile writes no quiz, so it turns the quiz off (review.json says so).
  const procedural = MODULES.filter((m) => resolveFeatures(m).procedure && !m.id.startsWith('gen-'))

  it('leaves every procedural module on the all-on defaults', () => {
    expect(procedural.length).toBeGreaterThan(0)
    for (const module of procedural) {
      expect(resolveFeatures(module), `${module.id} drifted off the defaults`).toEqual(
        DEFAULT_FEATURES,
      )
      expect(module.features, `${module.id} should declare no features at all`).toBeUndefined()
    }
  })
})
