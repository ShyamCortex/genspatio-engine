/**
 * The walk model, over a world made of promises rather than triangles.
 *
 * Every test here supplies its own `WalkWorld`, which is the point of keeping
 * collision out of the model: a floor at zero, a wall at x = 2 and a step 7 in
 * high are three lines of arithmetic, and the questions worth asking about
 * walking are all answerable against them.
 */

import { describe, expect, it } from 'vitest'
import type { Vec3 } from '../types/world'
import {
  PITCH_LIMIT,
  STEP_UP,
  WALK_EYE,
  WALK_SPEED,
  anglesTowards,
  clampPitch,
  eyeOf,
  stepWalk,
  walkTarget,
  walkVelocity,
  type WalkState,
  type WalkWorld,
} from './walk'

/** A floor at y = 0 everywhere and nothing to bump into. */
const OPEN_FIELD: WalkWorld = {
  sweep: (from, move) => [from[0] + move[0], from[1] + move[1], from[2] + move[2]],
  groundAt: () => 0,
}

/** A floor, plus a wall the capsule cannot cross at x = 2. */
const walled = (x: number): WalkWorld => ({
  sweep: (from, move) => [
    Math.min(from[0] + move[0], x),
    from[1] + move[1],
    from[2] + move[2],
  ],
  groundAt: () => 0,
})

/** A floor at 0 that steps up to `height` beyond x = 2. */
const ledge = (height: number): WalkWorld => ({
  // Solid below the ledge top: a move into it only lands if the foot is
  // already at or above that height.
  sweep: (from, move) => {
    const to: Vec3 = [from[0] + move[0], from[1] + move[1], from[2] + move[2]]
    if (to[0] > 2 && from[1] < height - 1e-6) return [Math.min(to[0], 2), to[1], to[2]]
    return to
  },
  groundAt: (at) => (at[0] > 2 ? height : 0),
})

const standing = (over: Partial<WalkState> = {}): WalkState => ({
  position: [0, 0, 0],
  yaw: 0,
  pitch: 0,
  vy: 0,
  grounded: true,
  ...over,
})

describe('walkVelocity', () => {
  it('walks where the head is pointing', () => {
    // Yaw 0 faces -Z, the same convention the standpoint camera uses.
    const [x, z] = walkVelocity({ x: 0, z: 1 }, 0)
    expect(x).toBeCloseTo(0, 6)
    expect(z).toBeCloseTo(-WALK_SPEED, 6)

    const [rx, rz] = walkVelocity({ x: 0, z: 1 }, Math.PI / 2)
    expect(rx).toBeCloseTo(WALK_SPEED, 6)
    expect(rz).toBeCloseTo(0, 6)
  })

  it('strafes at a right angle to the walk', () => {
    const [x, z] = walkVelocity({ x: 1, z: 0 }, 0)
    expect(x).toBeCloseTo(WALK_SPEED, 6)
    expect(z).toBeCloseTo(0, 6)
  })

  it('does not let a diagonal outrun a straight line', () => {
    const diagonal = walkVelocity({ x: 1, z: 1 }, 0)
    expect(Math.hypot(...diagonal)).toBeCloseTo(WALK_SPEED, 6)
  })

  it('is slower for a half-pushed stick, which a keyboard never is', () => {
    const half = walkVelocity({ x: 0, z: 0.5 }, 0)
    expect(Math.hypot(...half)).toBeCloseTo(WALK_SPEED * 0.5, 6)
  })

  it('runs faster when asked', () => {
    const run = walkVelocity({ x: 0, z: 1, run: true }, 0)
    expect(Math.hypot(...run)).toBeGreaterThan(WALK_SPEED)
  })
})

describe('looking', () => {
  it('clamps pitch to 70 degrees but never clamps yaw', () => {
    expect(clampPitch(3)).toBeCloseTo(PITCH_LIMIT)
    expect(clampPitch(-3)).toBeCloseTo(-PITCH_LIMIT)
    // Ten full turns is a legal heading. A walkthrough that stopped you
    // turning round would be reported as broken within seconds.
    const spun = stepWalk(standing({ yaw: 20 * Math.PI }), { x: 0, z: 0 }, OPEN_FIELD, 1 / 60)
    expect(spun.yaw).toBe(20 * Math.PI)
  })

  it('puts the eye above the feet and the target one metre ahead', () => {
    const state = standing({ position: [1, 0, 1], yaw: 0 })
    expect(eyeOf(state)).toEqual([1, WALK_EYE, 1])
    const target = walkTarget(state)
    expect(target[2]).toBeCloseTo(1 - 1, 6)
    expect(target[1]).toBeCloseTo(WALK_EYE, 6)
  })

  it('recovers the angles that look from an eye at a point', () => {
    const eye: Vec3 = [0, 1.6, 0]
    const angles = anglesTowards(eye, [0, 1.6, -5])
    expect(angles.yaw).toBeCloseTo(0, 6)
    expect(angles.pitch).toBeCloseTo(0, 6)
    expect(anglesTowards(eye, [5, 1.6, 0]).yaw).toBeCloseTo(Math.PI / 2, 6)
  })
})

describe('stepWalk', () => {
  it('moves at the walking speed over open ground', () => {
    const after = stepWalk(standing(), { x: 0, z: 1 }, OPEN_FIELD, 0.1)
    // dt is capped at 50ms so one long frame cannot teleport anyone.
    expect(-after.position[2]).toBeCloseTo(WALK_SPEED * 0.05, 6)
    expect(after.grounded).toBe(true)
  })

  it('cannot walk through a wall', () => {
    let state = standing({ yaw: Math.PI / 2 })
    for (let i = 0; i < 200; i++) state = stepWalk(state, { x: 0, z: 1 }, walled(2), 1 / 60)
    expect(state.position[0]).toBeLessThanOrEqual(2 + 1e-9)
  })

  it('walks up a step no taller than a riser', () => {
    let state = standing({ yaw: Math.PI / 2 })
    const stair = ledge(STEP_UP * 0.9)
    for (let i = 0; i < 120; i++) state = stepWalk(state, { x: 0, z: 1 }, stair, 1 / 60)
    expect(state.position[0]).toBeGreaterThan(2)
    expect(state.position[1]).toBeCloseTo(STEP_UP * 0.9, 6)
  })

  it('will not walk up a wall dressed as a step', () => {
    let state = standing({ yaw: Math.PI / 2 })
    // Waist high: a step-up allowance that cleared this would let anyone
    // stroll onto a kitchen counter.
    const counter = ledge(STEP_UP * 4)
    for (let i = 0; i < 120; i++) state = stepWalk(state, { x: 0, z: 1 }, counter, 1 / 60)
    expect(state.position[0]).toBeLessThanOrEqual(2 + 1e-9)
    expect(state.position[1]).toBeCloseTo(0, 6)
  })

  it('falls onto the floor when it starts in the air, and stops there', () => {
    let state = standing({ position: [0, 3, 0], grounded: false })
    for (let i = 0; i < 200; i++) state = stepWalk(state, { x: 0, z: 0 }, OPEN_FIELD, 1 / 60)
    expect(state.position[1]).toBeCloseTo(0, 6)
    expect(state.grounded).toBe(true)
    expect(state.vy).toBe(0)
  })

  it('stays put when nothing is pressed', () => {
    const after = stepWalk(standing({ position: [4, 0, 4] }), { x: 0, z: 0 }, OPEN_FIELD, 1 / 60)
    expect(after.position[0]).toBeCloseTo(4, 6)
    expect(after.position[2]).toBeCloseTo(4, 6)
  })
})
