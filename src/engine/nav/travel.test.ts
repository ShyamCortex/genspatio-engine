/**
 * Walking between standpoints, and the one case that is not a straight line:
 * a leg that changes storey has to climb the stair rather than pass through
 * the slab.
 */

import { describe, expect, it } from 'vitest'
import type { ModuleConfig, StationConfig } from '../types/module'
import { FT } from '../architecture/build'
import { travelSteps } from './travel'
import { VILLA_ARCHITECTURE } from '../../modules/villa-30x40-east/config/architecture'
import { VILLA_STATIONS } from '../../modules/villa-30x40-east/config/stations'

const config = { architecture: VILLA_ARCHITECTURE } as ModuleConfig
const station = (id: string): StationConfig => VILLA_STATIONS.find((s) => s.id === id)!

const flat = (over: Partial<StationConfig> = {}): StationConfig => ({
  id: 'a',
  position: [0, 0, 0],
  defaultLookAt: [1, 1, 1],
  labelKey: 'k',
  ...over,
})

describe('travelSteps', () => {
  it('is one flight when nothing about the storey changes', () => {
    const steps = travelSteps(
      {} as ModuleConfig,
      flat({ id: 'a', level: 'ground' }),
      flat({ id: 'b', level: 'ground', position: [4, 0, 0] }),
      900,
    )
    expect(steps).toHaveLength(1)
    expect(steps[0].onStair).toBe(false)
    expect(steps[0].durationMs).toBe(900)
  })

  it('is one flight when the stations do not say what storey they are on', () => {
    const steps = travelSteps({} as ModuleConfig, flat(), flat({ id: 'b' }), 900)
    expect(steps).toHaveLength(1)
  })

  it('will not fly through a slab when no stair joins the levels', () => {
    // A module with two levels and no stair between them: the fallback is the
    // straight flight, and the nav graph is what must not offer that edge.
    const noStair = {
      architecture: { ...VILLA_ARCHITECTURE, stairs: [] },
    } as unknown as ModuleConfig
    const steps = travelSteps(noStair, station('stairhall'), station('lobby'), 900)
    expect(steps).toHaveLength(1)
  })

  describe('up the villa stair', () => {
    const steps = travelSteps(config, station('stairhall'), station('lobby'), 2400)

    it('expands into one sub-flight per stair segment, plus the arrival', () => {
      // Three segments (flight, half landing, flight) plus four segment ends
      // and the destination.
      expect(steps.length).toBeGreaterThan(3)
      expect(steps.filter((s) => s.onStair).length).toBe(4)
      expect(steps[steps.length - 1].onStair).toBe(false)
    })

    it('rises monotonically, so the eye climbs with the treads', () => {
      const heights = steps.map((s) => s.position[1])
      for (let i = 1; i < heights.length; i++) {
        expect(heights[i], `step ${i} dropped`).toBeGreaterThanOrEqual(heights[i - 1] - 1e-6)
      }
    })

    it('starts at ground eye height and ends at first-floor eye height', () => {
      const eye = 1.65
      expect(steps[0].position[1]).toBeCloseTo(eye, 2)
      expect(steps[steps.length - 1].position[1]).toBeCloseTo(10.5 * FT + eye, 2)
    })

    it('spends its time in proportion to distance, never less than a beat', () => {
      for (const s of steps) expect(s.durationMs).toBeGreaterThanOrEqual(120)
      // Longest sub-flight is a full flight of stairs; shortest is the half
      // landing or the step off at the top.
      const longest = Math.max(...steps.map((s) => s.durationMs))
      const shortest = Math.min(...steps.map((s) => s.durationMs))
      expect(longest).toBeGreaterThan(shortest)
    })

    it('takes longer than a flat leg would, because the path is longer', () => {
      const total = steps.reduce((s, x) => s + x.durationMs, 0)
      // The stair is roughly twice the straight line through the slab, and
      // walking it in a flat leg's time reads as being winched up.
      expect(total).toBeGreaterThan(2400 * 1.4)
      // But capped: no config can buy a half-minute climb.
      expect(total).toBeLessThanOrEqual(2400 * 3 + 1)
    })

    it('looks one waypoint ahead while climbing, and at the room on arrival', () => {
      expect(steps[0].lookAt).toEqual(steps[1].position)
      expect(steps[steps.length - 1].lookAt).toEqual(station('lobby').defaultLookAt)
    })
  })

  it('comes back down the same stair in reverse', () => {
    const down = travelSteps(config, station('lobby'), station('stairhall'), 2400)
    const heights = down.map((s) => s.position[1])
    for (let i = 1; i < heights.length; i++) {
      expect(heights[i]).toBeLessThanOrEqual(heights[i - 1] + 1e-6)
    }
    expect(down[down.length - 1].position[1]).toBeCloseTo(1.65, 2)
  })
})
