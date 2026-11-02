/**
 * The standpoint model's promises, tested as math: looks clamp, the dolly
 * cannot cross a wall, the bounds always win, and the inspect orbit obeys
 * both. The per-module sweep tests live beside each module's config.
 */

import { describe, expect, it } from 'vitest'
import type { AABB, StationConfig } from '../types/module'
import {
  COLLIDER_SKIN,
  INSPECT_RADIUS_MAX,
  anglesOf,
  baseAngles,
  clampLook,
  clampToBounds,
  defaultPose,
  forward,
  pointInAABB,
  resolveInspect,
  resolveStandpoint,
  segmentEntryT,
} from './standpoint'

const station = (extra: Partial<StationConfig> = {}): StationConfig => ({
  id: 's',
  position: [0, 0, 2],
  defaultLookAt: [0, 1.2, -2],
  labelKey: 't.s',
  ...extra,
})

const ROOM: AABB = { min: [-4, 0, -3], max: [4, 3, 4] }
const BACK_WALL: AABB = { min: [-4, 0, -3.4], max: [4, 3, -2.9] }

describe('angles', () => {
  it('round-trips forward() and anglesOf()', () => {
    for (const yaw of [-2.1, -0.7, 0, 0.9, 2.4]) {
      for (const pitch of [-0.5, 0, 0.45]) {
        const angles = anglesOf(forward(yaw, pitch))
        expect(angles.yaw).toBeCloseTo(yaw, 6)
        expect(angles.pitch).toBeCloseTo(pitch, 6)
      }
    }
  })

  it('derives the base view from feet, eye height and defaultLookAt', () => {
    const base = baseAngles(station({ eyeHeight: 1.2, defaultLookAt: [0, 1.2, -2] }))
    expect(base.yaw).toBeCloseTo(0, 6) // straight down -Z
    expect(base.pitch).toBeCloseTo(0, 6) // lookAt is exactly at eye height
  })
})

describe('clamping', () => {
  it('clamps yaw, pitch and dolly to the station limits', () => {
    const s = station({ yawLimits: [-0.5, 0.5], pitchLimits: [-0.2, 0.3], dollyRange: [-0.1, 0.4] })
    expect(clampLook(s, { yawOffset: 2, pitch: 1, dolly: 5 })).toEqual({
      yawOffset: 0.5,
      pitch: 0.3,
      dolly: 0.4,
    })
    expect(clampLook(s, { yawOffset: -2, pitch: -1, dolly: -5 })).toEqual({
      yawOffset: -0.5,
      pitch: -0.2,
      dolly: -0.1,
    })
  })

  it('applies engine defaults when a station names no limits', () => {
    const clamped = clampLook(station(), { yawOffset: -9, pitch: 9, dolly: 9 })
    expect(clamped.yawOffset).toBeCloseTo(-2.4, 6)
    expect(clamped.pitch).toBeCloseTo(0.5, 6)
    expect(clamped.dolly).toBeCloseTo(0.6, 6)
  })

  it('clamps a point into padded bounds, centring a degenerate axis', () => {
    expect(clampToBounds([9, 1, -9], ROOM)).toEqual([3.6, 1, -2.6])
    const flat: AABB = { min: [0, 0, 0], max: [0.5, 3, 3] }
    expect(clampToBounds([2, 1, 1], flat)[0]).toBeCloseTo(0.25, 6)
  })
})

describe('segments and boxes', () => {
  it('finds where a segment enters a box', () => {
    expect(segmentEntryT([0, 1, 0], [0, 1, -4], BACK_WALL)).toBeCloseTo(2.9 / 4, 5)
    expect(segmentEntryT([0, 1, 0], [0, 1, -2], BACK_WALL)).toBeNull()
    expect(segmentEntryT([0, 1, -3], [0, 1, -4], BACK_WALL)).toBe(0) // starts inside
  })

  it('misses a box the segment passes beside', () => {
    expect(segmentEntryT([5, 1, 0], [5, 1, -4], BACK_WALL)).toBeNull()
  })
})

describe('resolveStandpoint', () => {
  it('puts the camera at the eye for a zero look state', () => {
    const pose = defaultPose(station({ eyeHeight: 1.5 }))
    expect(pose.position).toEqual([0, 1.5, 2])
  })

  it('dollies along the view axis, never an arc', () => {
    const s = station({ position: [0, 0, 2], eyeHeight: 1.2, defaultLookAt: [0, 1.2, -2] })
    const pose = resolveStandpoint(s, { yawOffset: 0, pitch: 0, dolly: 0.5 })
    expect(pose.position[0]).toBeCloseTo(0, 6)
    expect(pose.position[1]).toBeCloseTo(1.2, 6)
    expect(pose.position[2]).toBeCloseTo(1.5, 6)
  })

  it('stops the dolly a skin short of a collider', () => {
    // A standpoint hard against the back wall, leaning in.
    const s = station({
      position: [0, 0, -2.2],
      eyeHeight: 1.2,
      defaultLookAt: [0, 1.2, -3],
      dollyRange: [-0.3, 2],
    })
    const pose = resolveStandpoint(s, { yawOffset: 0, pitch: 0, dolly: 2 }, undefined, [BACK_WALL])
    // Wall face at z=-2.9; the camera must sit 0.2 before it.
    expect(pose.position[2]).toBeGreaterThanOrEqual(-2.9 + COLLIDER_SKIN - 1e-6)
  })

  it('keeps the result inside padded bounds whatever the input', () => {
    const s = station({ position: [3.9, 0, 3.9], defaultLookAt: [0, 1.6, 0] })
    for (const yawOffset of [-3, 0, 3]) {
      for (const dolly of [-5, 0, 5]) {
        const pose = resolveStandpoint(s, { yawOffset, pitch: 0, dolly }, ROOM)
        expect(pointInAABB(pose.position, ROOM)).toBe(true)
        expect(pose.position[0]).toBeLessThanOrEqual(3.6 + 1e-9)
        expect(pose.position[2]).toBeLessThanOrEqual(3.6 + 1e-9)
      }
    }
  })

  it('aims the target one unit ahead of wherever the camera lands', () => {
    const pose = resolveStandpoint(station(), { yawOffset: 0.4, pitch: -0.2, dolly: 0.3 }, ROOM)
    const d = forward(pose.yaw, pose.pitch)
    expect(pose.target[0] - pose.position[0]).toBeCloseTo(d[0], 6)
    expect(pose.target[1] - pose.position[1]).toBeCloseTo(d[1], 6)
    expect(pose.target[2] - pose.position[2]).toBeCloseTo(d[2], 6)
  })
})

describe('resolveInspect', () => {
  const CENTER: [number, number, number] = [0, 1.1, -2.7]

  it('clamps the radius to the hard maximum', () => {
    const pose = resolveInspect(CENTER, 0, 0, 99)
    const dist = Math.hypot(
      pose.position[0] - CENTER[0],
      pose.position[1] - CENTER[1],
      pose.position[2] - CENTER[2],
    )
    expect(dist).toBeLessThanOrEqual(INSPECT_RADIUS_MAX + 1e-9)
  })

  it('orbits behind the object only as far as the wall allows', () => {
    // The object sits near the back wall; yaw PI asks for a camera beyond it.
    const pose = resolveInspect(CENTER, Math.PI, 0, 1.2, ROOM, [BACK_WALL])
    expect(pose.position[2]).toBeGreaterThanOrEqual(-2.9 + COLLIDER_SKIN - 1e-6)
    expect(pose.target).toEqual(CENTER)
  })

  it('stays inside bounds across a full orbit sweep', () => {
    for (let i = 0; i < 16; i++) {
      const yaw = (i / 16) * Math.PI * 2
      for (const pitch of [-0.4, 0, 0.9]) {
        const pose = resolveInspect(CENTER, yaw, pitch, 1.2, ROOM, [BACK_WALL])
        expect(pointInAABB(pose.position, ROOM)).toBe(true)
        for (const box of [BACK_WALL]) {
          expect(pointInAABB(pose.position, box, -1e-6)).toBe(false)
        }
      }
    }
  })
})

describe('per-standpoint bounds', () => {
  // A wide site, and one small room inside it. The lean is deliberately long
  // enough that the two clamps land in visibly different places — a short one
  // stops inside both boxes and proves nothing.
  const SITE: AABB = { min: [-20, 0, -20], max: [20, 8, 20] }
  const CLOSET: AABB = { min: [-1.2, 0, -1.6], max: [1.2, 3, 1.6] }
  const LEAN: [number, number] = [-0.3, 3]

  it('clamps to the standpoint’s own box rather than the whole site', () => {
    const here = station({
      position: [0, 0, 0],
      defaultLookAt: [0, 1.65, -4],
      dollyRange: LEAN,
      bounds: CLOSET,
    })
    const pose = resolveStandpoint(here, { yawOffset: 0, pitch: 0, dolly: 3 }, SITE)
    expect(pointInAABB(pose.position, CLOSET)).toBe(true)
    // Stopped on the closet's padded face, not three metres down the site.
    expect(pose.position[2]).toBeCloseTo(CLOSET.min[2] + 0.4, 5)
  })

  it('falls back to the scene bounds when a standpoint declares none', () => {
    const here = station({ position: [0, 0, 0], defaultLookAt: [0, 1.65, -4], dollyRange: LEAN })
    const pose = resolveStandpoint(here, { yawOffset: 0, pitch: 0, dolly: 3 }, SITE)
    expect(pose.position[2]).toBeCloseTo(-3, 5)
    expect(pointInAABB(pose.position, CLOSET)).toBe(false)
    expect(pointInAABB(pose.position, SITE)).toBe(true)
  })
})
