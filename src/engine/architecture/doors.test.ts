/**
 * Doors: the hinge, and the promise that a walkthrough is SOLID.
 *
 * The second half of this file is the one that matters commercially. The
 * standpoint camera has an occlusion fade because a camera pinned to a spot
 * cannot always avoid a wall; a walkthrough has no such excuse, and a house
 * that ghosts when you look at it is a diagram of a house. Glass is the only
 * thing in the scene allowed to be see-through, and this asserts it over the
 * module's real material table rather than over a fixture.
 */

import { describe, expect, it } from 'vitest'
import { buildArchitecture, doorLeafPose } from './build'
import { VILLA_ARCHITECTURE } from '../../modules/villa-30x40-east/config/architecture'
import villaModule from '../../modules/villa-30x40-east'
import { MODULES } from '@modules/registry'
import { resolveFeatures } from '../types/module'

const built = buildArchitecture(VILLA_ARCHITECTURE)
const door = (id: string) => built.doors.find((d) => d.id === id)!

describe('door dynamics', () => {
  it('gives every declared door a hinge, and nothing else one', () => {
    expect(built.doors.length).toBe(
      VILLA_ARCHITECTURE.openings.filter((o) => o.type === 'door').length,
    )
    for (const d of built.doors) expect(d.leafId).toBe(`${d.id}.leaf`)
  })

  it('reads the trigger and the swing off the config', () => {
    expect(door('o.main').opens).toBe('interact')
    expect(door('o.bed1').opens).toBe('proximity')
    // swingTo 'right' is a negative rotation; 'left' a positive one.
    expect(door('o.main').swing).toBeLessThan(0)
    expect(door('o.bed1').swing).toBeGreaterThan(0)
  })

  it('keeps the leaf on its hinge through the whole swing', () => {
    for (const d of built.doors) {
      for (const t of [0, 0.25, 0.5, 0.75, 1]) {
        const pose = doorLeafPose(d, t)
        const reach = Math.hypot(pose.position[0] - d.hinge[0], pose.position[2] - d.hinge[2])
        // The leaf's centre stays exactly half a leaf from the hinge: that is
        // what makes it a hinge rather than a slide.
        expect(reach, `${d.id} at ${t}`).toBeCloseTo(d.half, 6)
        expect(pose.position[1]).toBeCloseTo(d.hinge[1], 6)
      }
    }
  })

  it('starts flush with its wall and ends turned by the full swing', () => {
    for (const d of built.doors) {
      expect(doorLeafPose(d, 0).rotationY).toBeCloseTo(d.closedY, 6)
      expect(doorLeafPose(d, 1).rotationY).toBeCloseTo(d.closedY + d.swing, 6)
    }
  })

  it('clamps openness rather than letting a door swing past its stop', () => {
    const d = door('o.bed1')
    expect(doorLeafPose(d, 4).rotationY).toBeCloseTo(doorLeafPose(d, 1).rotationY, 6)
    expect(doorLeafPose(d, -4).rotationY).toBeCloseTo(doorLeafPose(d, 0).rotationY, 6)
  })

  it('opens far enough to walk through', () => {
    for (const d of built.doors) {
      expect(Math.abs(d.swing), d.id).toBeGreaterThan((70 * Math.PI) / 180)
    }
  })
})

describe('the walkthrough is solid', () => {
  it('has no transparency anywhere but the glass', () => {
    const materials = villaModule.architecture?.materials ?? {}
    for (const [key, def] of Object.entries(materials)) {
      if (key === 'glass') {
        // The one exception, and it has to declare itself.
        expect(def.transparent).toBe(true)
        continue
      }
      expect(def.transparent, `${key} is transparent`).not.toBe(true)
      expect(def.opacity ?? 1, `${key} has opacity ${def.opacity}`).toBe(1)
    }
  })

  it('never mounts the occlusion fade for a walking module', () => {
    // The fade is the standpoint camera's third safety net. A module that
    // walks does not get one, and this is where that is written down.
    expect(resolveFeatures(villaModule).walk).toBe(true)
  })

  it('leaves every other module on standpoints, untouched', () => {
    for (const module of MODULES) {
      if (module.id === villaModule.id) continue
      expect(resolveFeatures(module).walk, `${module.id} started walking`).toBe(false)
    }
  })
})
