import { describe, expect, it } from 'vitest'
import type { AmbientElement } from '../types/module'
import { findPoint } from '../types/module'
import {
  ambientDrawCallEstimate,
  ambientRunsAtTier,
  defaultMinTier,
  flickerScalar,
  instancePhase,
  jitterOffset,
  oscillateAngle,
  rotateAngle,
  scrollOffset,
  validateAmbient,
} from './ambient'
import { FIRE_BASE } from '../../modules/fire-response/config/base'

const times = Array.from({ length: 400 }, (_, i) => i * 0.137)

describe('ambient drivers', () => {
  it('are deterministic: same inputs, same pose, every time', () => {
    for (const t of [0, 1.5, 100.42]) {
      expect(rotateAngle(t, 2.1, 0.5)).toBe(rotateAngle(t, 2.1, 0.5))
      expect(oscillateAngle(t, { amplitudeRad: 0.1, hz: 0.3 }, 1)).toBe(
        oscillateAngle(t, { amplitudeRad: 0.1, hz: 0.3 }, 1),
      )
      expect(flickerScalar(t, { min: 0.1, max: 1 }, 0)).toBe(
        flickerScalar(t, { min: 0.1, max: 1 }, 0),
      )
    }
  })

  it('oscillate stays inside its amplitude', () => {
    for (const t of times) {
      const angle = oscillateAngle(t, { amplitudeRad: 0.08, hz: 0.4, noise: 0.7 }, 2)
      expect(Math.abs(angle)).toBeLessThanOrEqual(0.08 + 1e-9)
    }
  })

  it('flicker stays inside [min, max] and actually drops out', () => {
    let low = Infinity
    for (const t of times) {
      const k = flickerScalar(t, { min: 0.1, max: 1.2, dropoutRatio: 0.2 }, 0)
      expect(k).toBeGreaterThanOrEqual(0.1 - 1e-9)
      expect(k).toBeLessThanOrEqual(1.2 + 1e-9)
      low = Math.min(low, k)
    }
    // Over ~55 simulated seconds a fifth of windows are dropped: the tube
    // must have visited the bottom of its range.
    expect(low).toBeLessThan(0.25)
  })

  it('scroll wraps to [0, 1) so texture offsets never grow unbounded', () => {
    for (const t of [0, 3.7, 12345.678]) {
      const offset = scrollOffset(t, 0.28)
      expect(offset).toBeGreaterThanOrEqual(0)
      expect(offset).toBeLessThan(1)
    }
  })

  it('jitter stays inside its amplitude', () => {
    for (const t of times) {
      expect(Math.abs(jitterOffset(t, { amplitude: 0.004, hz: 9 }, 1))).toBeLessThanOrEqual(
        0.004 + 1e-9,
      )
    }
  })

  it('gives every instance a distinct phase', () => {
    const phases = new Set(Array.from({ length: 12 }, (_, i) => instancePhase(i).toFixed(6)))
    expect(phases.size).toBe(12)
  })
})

describe('tier policy', () => {
  it('defaults transforms to LOW and particles to MEDIUM', () => {
    expect(defaultMinTier('rotate')).toBe('low')
    expect(defaultMinTier('flicker')).toBe('low')
    expect(defaultMinTier('particles')).toBe('medium')
  })

  it('respects an explicit minTier', () => {
    const element: AmbientElement = {
      id: 'x',
      meshId: 'm',
      type: 'scroll',
      minTier: 'medium',
      params: { v: 1 },
    }
    expect(ambientRunsAtTier(element, 'low')).toBe(false)
    expect(ambientRunsAtTier(element, 'medium')).toBe(true)
    expect(ambientRunsAtTier(element, 'high')).toBe(true)
  })
})

describe('validateAmbient', () => {
  const rotate = (id: string, extra: Partial<AmbientElement> = {}): AmbientElement =>
    ({
      id,
      meshId: 'fan',
      type: 'rotate',
      params: { axis: 'z', radPerSec: 1 },
      ...extra,
    }) as AmbientElement

  it('accepts a well-formed config, and none at all', () => {
    expect(validateAmbient(undefined)).toEqual([])
    expect(validateAmbient([rotate('a'), rotate('b')])).toEqual([])
  })

  it('flags duplicates, missing meshIds, and bad params', () => {
    const problems = validateAmbient([
      rotate('a'),
      rotate('a'),
      { id: 'b', type: 'oscillate', params: { axis: 'x', amplitudeRad: 0.1, hz: 1 } },
      { id: 'c', meshId: 'm', type: 'flicker', params: { min: 1, max: 0.5 } },
      { id: 'd', meshId: 'm', type: 'scroll', params: {} },
      { id: 'e', meshId: 'm', type: 'rotate', params: { axis: 'y', radPerSec: 0 } },
      {
        id: 'f',
        type: 'particles',
        params: { kind: 'dust', position: [0, 0, 0], area: [1, 0, 1], count: 0 },
      },
    ])
    expect(problems.some((p) => p.includes('duplicate'))).toBe(true)
    expect(problems.some((p) => p.includes('b') && p.includes('meshId'))).toBe(true)
    expect(problems.some((p) => p.includes('flicker'))).toBe(true)
    expect(problems.some((p) => p.includes('neither u nor v'))).toBe(true)
    expect(problems.some((p) => p.includes('zero speed'))).toBe(true)
    expect(problems.some((p) => p.includes('count'))).toBe(true)
    expect(problems.some((p) => p.includes('area'))).toBe(true)
  })
})

describe('ambientDrawCallEstimate', () => {
  it('counts one draw call per particles element and none otherwise', () => {
    expect(ambientDrawCallEstimate(undefined)).toBe(0)
    expect(
      ambientDrawCallEstimate([
        { id: 'a', meshId: 'm', type: 'rotate', params: { axis: 'y', radPerSec: 1 } },
        { id: 'b', type: 'particles', params: { kind: 'dust', position: [0, 0, 0], area: [1, 1, 1], count: 8 } },
        { id: 'c', type: 'particles', params: { kind: 'steam', position: [0, 0, 0], area: [1, 1, 1], count: 4 } },
      ]),
    ).toBe(2)
  })

  // Derived, not hardcoded: dressing the hall must not break this test, but
  // the real config still has to obey the one-call-per-particles rule.
  it('agrees with the real fire-response config', () => {
    const particles = (FIRE_BASE.ambient ?? []).filter((e) => e.type === 'particles').length
    expect(ambientDrawCallEstimate(FIRE_BASE.ambient)).toBe(particles)
  })
})

// ---------------------------------------------------------------------------
// The fire hall's real config, held to the same standard as its environment.
// ---------------------------------------------------------------------------

describe('fire-response ambient + audio config', () => {
  it('ambient config validates clean and targets props that exist', () => {
    expect(validateAmbient(FIRE_BASE.ambient)).toEqual([])
    const environmentIds = new Set((FIRE_BASE.environment ?? []).map((p) => p.id))
    for (const element of FIRE_BASE.ambient ?? []) {
      if (element.meshId) expect(environmentIds.has(element.meshId)).toBe(true)
    }
  })

  it('places at least 8 ambient elements', () => {
    expect((FIRE_BASE.ambient ?? []).length).toBeGreaterThanOrEqual(8)
  })

  it('keeps the LITE essentials on at LOW: fans and the bad tube', () => {
    const atLow = (FIRE_BASE.ambient ?? []).filter((e) => ambientRunsAtTier(e, 'low'))
    const ids = atLow.map((e) => e.id)
    expect(ids).toContain('fans-a')
    expect(ids).toContain('bad-tube')
  })

  it('audio beds have unique ids and no remote sources', () => {
    const beds = FIRE_BASE.audio?.ambient ?? []
    expect(beds.length).toBeGreaterThan(0)
    const ids = new Set(beds.map((b) => b.id))
    expect(ids.size).toBe(beds.length)
    for (const bed of beds) {
      expect(/^https?:/i.test(bed.src)).toBe(false)
    }
  })

  it('every onPoint sound is keyed to a real interaction point', () => {
    const onPoint = FIRE_BASE.audio?.events?.onPoint ?? {}
    expect(Object.keys(onPoint).length).toBeGreaterThan(0)
    for (const pointId of Object.keys(onPoint)) {
      expect(findPoint(FIRE_BASE, pointId), pointId).toBeDefined()
    }
  })

  it('the fire bed tracks the hazard the machine reasons about', () => {
    const fire = (FIRE_BASE.audio?.ambient ?? []).find((b) => b.id === 'fire')
    expect(fire?.gainFromWorldKey?.key).toBe('fireIntensity')
    expect(fire?.position).toBeDefined()
  })
})

// ---------------------------------------------------------------------------
// FSM gating (Part C): rampStep and the LOTO config that uses it
// ---------------------------------------------------------------------------

import { rampStep } from './ambient'
import { validateAmbient as validateAmbientAgain } from './ambient'
import { LOTO_BASE } from '../../modules/loto/config/base'

describe('rampStep', () => {
  it('walks up and down at the configured rates', () => {
    // 3-second down ramp: one second of frames sheds exactly a third.
    let activity = 1
    for (let i = 0; i < 60; i++) activity = rampStep(activity, 0, 1 / 60, 1.2, 3)
    expect(activity).toBeCloseTo(2 / 3, 2)
    // 1.2-second up ramp from rest reaches full inside 1.2s of frames.
    activity = 0
    for (let i = 0; i < 73; i++) activity = rampStep(activity, 1, 1 / 60, 1.2, 3)
    expect(activity).toBeCloseTo(1, 9)
  })

  it('never overshoots its target', () => {
    expect(rampStep(0.99, 1, 1, 0.5, 0.5)).toBe(1)
    expect(rampStep(0.01, 0, 1, 0.5, 0.5)).toBe(0)
  })

  it('snaps when no ramp time is given — the old behaviour', () => {
    expect(rampStep(0, 1, 1 / 60)).toBe(1)
    expect(rampStep(1, 0, 1 / 60)).toBe(0)
    expect(rampStep(0.5, 0.5, 1 / 60, 2, 2)).toBe(0.5)
  })

  it('is frame-rate independent to first order', () => {
    let coarse = 1
    for (let i = 0; i < 30; i++) coarse = rampStep(coarse, 0, 1 / 30, 0, 3)
    let fine = 1
    for (let i = 0; i < 120; i++) fine = rampStep(fine, 0, 1 / 120, 0, 3)
    expect(coarse).toBeCloseTo(fine, 6)
  })
})

describe('LOTO ambient + audio config (Part C)', () => {
  it('validates clean, ramps and all', () => {
    expect(validateAmbientAgain(LOTO_BASE.ambient)).toEqual([])
  })

  it('rejects a ramp with nothing to flip it, and negative times', () => {
    const bad: AmbientElement[] = [
      { id: 'r1', meshId: 'x', type: 'rotate', ramp: { down: 2 }, params: { axis: 'y', radPerSec: 1 } },
      {
        id: 'r2', meshId: 'x', type: 'rotate', when: () => true,
        ramp: { down: -1 }, params: { axis: 'y', radPerSec: 1 },
      },
    ]
    const problems = validateAmbientAgain(bad)
    expect(problems.some((p) => p.includes('no when'))).toBe(true)
    expect(problems.some((p) => p.includes('negative'))).toBe(true)
  })

  it('binds the equipment to the machine: the Part-C elements are world-gated', () => {
    // Part C (the FSM readouts) must be gated AND survive LITE; Part D
    // (background life) is deliberately ungated — the plant does not care
    // what this bay is doing.
    const partC = ['belt-travel', 'motor-vibration', 'ammeter-flutter', 'tag-sway']
    const byId = new Map((LOTO_BASE.ambient ?? []).map((e) => [e.id, e]))
    for (const id of partC) {
      const element = byId.get(id)
      expect(element, id).toBeDefined()
      expect(element!.when, `${id} must key off the FSM`).toBeDefined()
      expect(element!.minTier ?? 'low', `${id} must survive LITE`).toBe('low')
    }
    // The LOW-tier room stays alive: fan and tube run even in LITE.
    expect(byId.get('exhaust-fan')?.minTier).toBe('low')
    expect(byId.get('bad-tube')?.minTier).toBe('low')
  })

  it('keeps the contactor hum on ENERGIZED, not on motorRunning', () => {
    // The whole lesson in one assertion: stopping the motor must not silence
    // the panel. Only opening the isolator does that.
    const hum = (LOTO_BASE.audio?.ambient ?? []).find((b) => b.id === 'contactor-hum')
    expect(hum?.when).toBeDefined()
    expect(hum!.when!({ energized: true, motorRunning: false })).toBe(true)
    expect(hum!.when!({ energized: false, motorRunning: true })).toBe(false)
  })

  it('winds the motor bed down with pitch, over the spin-down time', () => {
    const motor = (LOTO_BASE.audio?.ambient ?? []).find((b) => b.id === 'motor-hum')
    expect(motor?.ramp?.pitch).toBe(true)
    expect(motor?.ramp?.down).toBeGreaterThanOrEqual(2.5)
    expect(motor!.when!({ motorRunning: true })).toBe(true)
    expect(motor!.when!({ motorRunning: false })).toBe(false)
  })

  it('gives the violation rules their designed sounds', () => {
    const rules = LOTO_BASE.audio?.events?.onRule ?? {}
    expect(Object.keys(rules).sort()).toEqual(['arc-flash', 'live-work', 'no-lock-work'])
  })
})
