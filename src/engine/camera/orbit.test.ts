/**
 * The orbit model, and the one thing an exterior view must never do: put the
 * camera under the site and look up through the slab.
 */

import { describe, expect, it } from 'vitest'
import { VILLA_ARCHITECTURE } from '../../modules/villa-30x40-east/config/architecture'
import {
  ORBIT_PITCH_MAX,
  ORBIT_PITCH_MIN,
  clampOrbit,
  eastYaw,
  orbitFrom,
  orbitLimitsFor,
  orbitPosition,
  zoomOrbit,
  type OrbitState,
} from './orbit'

const LIMITS = orbitLimitsFor(9, 18)
const state = (over: Partial<OrbitState> = {}): OrbitState => ({
  target: [0, 3, 0],
  radius: 20,
  yaw: 0,
  pitch: 0.4,
  ...over,
})

describe('orbitLimitsFor', () => {
  it('keeps the near stop outside the building', () => {
    expect(LIMITS.minRadius).toBeGreaterThan(9)
    expect(LIMITS.maxRadius).toBeGreaterThan(LIMITS.minRadius)
  })

  it('never opens the pitch below the horizon', () => {
    expect(LIMITS.minPitch).toBe(ORBIT_PITCH_MIN)
    expect(LIMITS.maxPitch).toBe(ORBIT_PITCH_MAX)
    expect(LIMITS.minPitch).toBeGreaterThan(0)
  })
})

describe('clampOrbit', () => {
  it('holds the radius between the stops', () => {
    expect(clampOrbit(state({ radius: 0.1 }), LIMITS).radius).toBe(LIMITS.minRadius)
    expect(clampOrbit(state({ radius: 1e6 }), LIMITS).radius).toBe(LIMITS.maxRadius)
  })

  it('refuses to go under the ground however hard it is dragged', () => {
    for (const pitch of [-10, -1, -0.001, 0, 3, 90]) {
      const clamped = clampOrbit(state({ pitch }), LIMITS)
      expect(clamped.pitch).toBeGreaterThanOrEqual(ORBIT_PITCH_MIN)
      expect(clamped.pitch).toBeLessThanOrEqual(ORBIT_PITCH_MAX)
      // The camera's own Y, which is the thing that actually matters.
      expect(orbitPosition(clamped)[1]).toBeGreaterThan(state().target[1])
    }
  })

  it('does not clamp yaw, so the house turns all the way round', () => {
    expect(clampOrbit(state({ yaw: 40 }), LIMITS).yaw).toBe(40)
  })
})

describe('zoomOrbit', () => {
  it('zooms multiplicatively and stops at the stops', () => {
    const near = zoomOrbit(state({ radius: LIMITS.minRadius }), -50, LIMITS)
    expect(near.radius).toBe(LIMITS.minRadius)
    const far = zoomOrbit(state({ radius: LIMITS.maxRadius }), 50, LIMITS)
    expect(far.radius).toBe(LIMITS.maxRadius)
    // A notch is a proportion, so the same notch is the same felt step at
    // either end of a ten-to-one range.
    const a = zoomOrbit(state({ radius: 20 }), 1, LIMITS).radius / 20
    const b = zoomOrbit(state({ radius: 30 }), 1, LIMITS).radius / 30
    expect(a).toBeCloseTo(b, 6)
  })
})

describe('eastYaw', () => {
  it('arrives from the east whichever way the sheet was drawn', () => {
    // The villa's sheet is drawn west-up, so north is -Z and east is +X.
    const fromSheet = orbitFrom([0, 3, 0], eastYaw([0, -1]), LIMITS)
    const position = orbitPosition(fromSheet)
    expect(position[0]).toBeGreaterThan(0)
    expect(Math.abs(position[2])).toBeLessThan(1e-6)

    // A module that called +Z north would have to arrive from -X, and does.
    const flipped = orbitPosition(orbitFrom([0, 3, 0], eastYaw([0, 1]), LIMITS))
    expect(flipped[0]).toBeLessThan(0)

    // And one drawn with north along +X arrives from +Z: east is north turned
    // a quarter CLOCKWISE in plan, so north right puts east down the page.
    const sideways = orbitPosition(orbitFrom([0, 3, 0], eastYaw([1, 0]), LIMITS))
    expect(sideways[2]).toBeGreaterThan(0)
    expect(Math.abs(sideways[0])).toBeLessThan(1e-6)
  })

  it('matches the villa, whose plan says north is -Z', () => {
    expect(eastYaw(VILLA_ARCHITECTURE.plotNorth)).toBeCloseTo(Math.PI / 2, 6)
  })
})

describe('orbitFrom', () => {
  it('stands where it is told and looks back at the target', () => {
    const east = orbitFrom([0, 3, 0], Math.PI / 2, LIMITS)
    const position = orbitPosition(east)
    expect(position[0]).toBeGreaterThan(0)
    expect(Math.abs(position[2])).toBeLessThan(1e-6)
    expect(position[1]).toBeGreaterThan(3)
  })

  it('lands inside the clamps whatever it is asked for', () => {
    const wild = orbitFrom([0, 3, 0], 1, LIMITS, 10, 5)
    expect(wild.pitch).toBeLessThanOrEqual(ORBIT_PITCH_MAX)
    expect(wild.radius).toBeLessThanOrEqual(LIMITS.maxRadius)
  })
})
