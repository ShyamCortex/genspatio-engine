/**
 * The camera promise, held against BOTH modules' real configs: at every
 * standpoint, across a sweep of yaw, pitch and dolly, the resolved camera is
 * inside the padded scene bounds and outside every collider. If a module
 * author moves a wall or a standpoint, this is the test that catches the
 * camera ending up inside the plaster.
 */

import { describe, expect, it } from 'vitest'
import type { AABB, ModuleConfig, StationConfig } from '../types/module'
import {
  BOUNDS_PADDING,
  DOLLY_RANGE_DEFAULT,
  PITCH_LIMITS_DEFAULT,
  YAW_LIMITS_DEFAULT,
  eyePosition,
  pointInAABB,
  resolveInspect,
  resolveStandpoint,
} from './standpoint'
import { collidersOf } from '../architecture/derive'
import { LOTO_BASE } from '../../modules/loto/config/base'
import { FIRE_BASE } from '../../modules/fire-response/config/base'

const MODULES: Array<{ name: string; config: ModuleConfig }> = [
  { name: 'loto', config: LOTO_BASE },
  { name: 'fire-response', config: FIRE_BASE },
]

const samples = (range: [number, number], n: number): number[] =>
  Array.from({ length: n }, (_, i) => range[0] + ((range[1] - range[0]) * i) / (n - 1))

/** Slightly inside the collider counts as inside — touching the face is fine. */
const INSIDE_EPS = -1e-6

function assertLegal(pose: { position: [number, number, number] }, config: ModuleConfig, label: string) {
  const bounds = config.sceneBounds!
  const padded: AABB = {
    min: bounds.min.map((v) => v + BOUNDS_PADDING - 1e-6) as [number, number, number],
    max: bounds.max.map((v) => v - BOUNDS_PADDING + 1e-6) as [number, number, number],
  }
  expect(pointInAABB(pose.position, padded), `${label}: outside bounds at ${pose.position}`).toBe(
    true,
  )
  for (const [i, box] of (collidersOf(config) ?? []).entries()) {
    expect(
      pointInAABB(pose.position, box, INSIDE_EPS),
      `${label}: inside collider ${i} at ${pose.position}`,
    ).toBe(false)
  }
}

describe.each(MODULES)('$name standpoints', ({ config }) => {
  const stations = config.stations ?? []

  it('declares bounds and colliders', () => {
    expect(config.sceneBounds).toBeDefined()
    expect(collidersOf(config)?.length).toBeGreaterThan(0)
    expect(stations.length).toBeGreaterThan(0)
  })

  it('stands every station inside bounds, clear of every collider', () => {
    for (const station of stations) {
      assertLegal({ position: eyePosition(station) }, config, `eye of ${station.id}`)
    }
  })

  it('keeps the camera legal across the full yaw × pitch × dolly sweep', () => {
    for (const station of stations) {
      const yaws = samples(station.yawLimits ?? YAW_LIMITS_DEFAULT, 9)
      const pitches = samples(station.pitchLimits ?? PITCH_LIMITS_DEFAULT, 5)
      const dollies = samples(station.dollyRange ?? DOLLY_RANGE_DEFAULT, 3)
      for (const yawOffset of yaws) {
        for (const pitch of pitches) {
          for (const dolly of dollies) {
            const pose = resolveStandpoint(
              station,
              { yawOffset, pitch, dolly },
              config.sceneBounds,
              collidersOf(config),
            )
            assertLegal(pose, config, `${station.id} yaw=${yawOffset.toFixed(2)} pitch=${pitch.toFixed(2)} dolly=${dolly}`)
          }
        }
      }
    }
  })

  it('keeps the camera legal even for absurd inputs beyond every limit', () => {
    for (const station of stations) {
      for (const yawOffset of [-20, 20]) {
        for (const dolly of [-50, 50]) {
          const pose = resolveStandpoint(
            station,
            { yawOffset, pitch: 9, dolly },
            config.sceneBounds,
            collidersOf(config),
          )
          assertLegal(pose, config, `${station.id} absurd input`)
        }
      }
    }
  })

  it('keeps every inspect orbit legal around every interactive object', () => {
    // No module opts into inspect yet; hold the guarantee for ALL objects so
    // whichever one a step eventually focuses is already proven safe.
    for (const object of config.scene.objects) {
      for (let i = 0; i < 12; i++) {
        const yaw = (i / 12) * Math.PI * 2
        for (const pitch of [-0.4, 0.2, 0.9]) {
          const pose = resolveInspect(
            object.position,
            yaw,
            pitch,
            1.2,
            config.sceneBounds,
            collidersOf(config),
          )
          assertLegal(pose, config, `inspect ${object.id} yaw=${yaw.toFixed(2)}`)
        }
      }
    }
  })
})

describe('travel endpoints', () => {
  it.each(MODULES)('$name: every flight ends on a legal pose', ({ config }) => {
    for (const station of config.stations ?? []) {
      // navStore flies to the eye looking at defaultLookAt — the eye is the
      // endpoint that must be legal; the sweep above covers what follows.
      assertLegal({ position: eyePosition(station as StationConfig) }, config, `flight to ${station.id}`)
    }
  })
})
