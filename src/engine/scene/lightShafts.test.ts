import { describe, expect, it } from 'vitest'
import type { LightShaft, Vec3 } from '../types/module'
import {
  lightShaftDrawCallEstimate,
  shaftCorners,
  shaftsForTier,
  validateLightShafts,
} from './lightShafts'
import { FIRE_BASE } from '@modules/fire-response/config/base'

const shaft = (extra: Partial<LightShaft> = {}): LightShaft => ({
  id: 'sky',
  position: [0, 9, 0],
  size: [4, 2],
  length: 8,
  ...extra,
})

describe('shaftCorners', () => {
  it('puts the top rectangle exactly on the opening', () => {
    const { top } = shaftCorners(shaft(), [0, 10, 0])
    expect(top).toEqual([
      [-2, 9, -1],
      [2, 9, -1],
      [2, 9, 1],
      [-2, 9, 1],
    ])
  })

  it('drops straight down for a sun directly overhead', () => {
    const { top, bottom } = shaftCorners(shaft(), [0, 10, 0])
    bottom.forEach((p, i) => {
      expect(p[0]).toBeCloseTo(top[i][0], 6)
      expect(p[2]).toBeCloseTo(top[i][2], 6)
      expect(p[1]).toBeCloseTo(top[i][1] - 8, 6)
    })
  })

  it('leans away from the sun, and always downwards', () => {
    // Sun to the +x/+z side: the shaft must travel towards -x/-z.
    const { top, bottom } = shaftCorners(shaft(), [4, 12, 5])
    expect(bottom[0][0]).toBeLessThan(top[0][0])
    expect(bottom[0][2]).toBeLessThan(top[0][2])
    expect(bottom[0][1]).toBeLessThan(top[0][1])
  })

  it('keeps the footprint congruent with the opening — a prism, not a cone', () => {
    const { top, bottom } = shaftCorners(shaft(), [4, 12, 5])
    const width = (p: Vec3[]) => Math.hypot(p[1][0] - p[0][0], p[1][2] - p[0][2])
    expect(width(bottom)).toBeCloseTo(width(top), 6)
  })

  it('clamps a sun on the horizon instead of flinging the shaft sideways', () => {
    const { top, bottom } = shaftCorners(shaft(), [10, 0, 0])
    // Still descends, and the horizontal run stays bounded.
    expect(bottom[0][1]).toBeLessThan(top[0][1])
    expect(Math.abs(bottom[0][0] - top[0][0])).toBeLessThan(200)
    expect(Number.isFinite(bottom[0][0])).toBe(true)
  })

  it('survives a zero sun vector without producing NaN', () => {
    const { bottom } = shaftCorners(shaft(), [0, 0, 0])
    for (const p of bottom) for (const c of p) expect(Number.isFinite(c)).toBe(true)
  })
})

describe('shaftsForTier', () => {
  const shafts = [
    shaft({ id: 'always', minTier: 'low' }),
    shaft({ id: 'default' }),
    shaft({ id: 'rich', minTier: 'high' }),
  ]

  it('defaults a shaft to MEDIUM and up', () => {
    expect(shaftsForTier(shafts, 'low').map((s) => s.id)).toEqual(['always'])
    expect(shaftsForTier(shafts, 'medium').map((s) => s.id)).toEqual(['always', 'default'])
    expect(shaftsForTier(shafts, 'high').map((s) => s.id)).toEqual(['always', 'default', 'rich'])
  })

  it('costs one draw call per shaft drawn, and nothing when there are none', () => {
    expect(lightShaftDrawCallEstimate(undefined, 'high')).toBe(0)
    expect(lightShaftDrawCallEstimate(shafts, 'low')).toBe(1)
    expect(lightShaftDrawCallEstimate(shafts, 'high')).toBe(3)
  })
})

describe('validateLightShafts', () => {
  it('accepts a well-formed list, and no list at all', () => {
    expect(validateLightShafts(undefined)).toEqual([])
    expect(validateLightShafts([shaft(), shaft({ id: 'other' })])).toEqual([])
  })

  it('flags duplicates, bad sizes, bad lengths and bad opacity', () => {
    const problems = validateLightShafts([
      shaft({ id: 'dup' }),
      shaft({ id: 'dup' }),
      shaft({ id: 'flat', size: [0, 2] }),
      shaft({ id: 'short', length: 0 }),
      shaft({ id: 'invisible', opacity: 0 }),
      shaft({ id: 'opaque', opacity: 1.4 }),
    ])
    expect(problems.some((p) => p.includes('duplicate'))).toBe(true)
    expect(problems.some((p) => p.includes('flat'))).toBe(true)
    expect(problems.some((p) => p.includes('short'))).toBe(true)
    expect(problems.some((p) => p.includes('invisible'))).toBe(true)
    expect(problems.some((p) => p.includes('opaque'))).toBe(true)
  })
})

describe('the real fire-response roof', () => {
  it('declares a valid set of shafts', () => {
    expect(validateLightShafts(FIRE_BASE.scene.lightShafts)).toEqual([])
  })

  it('hangs every shaft above the floor and below the roof deck', () => {
    for (const s of FIRE_BASE.scene.lightShafts ?? []) {
      expect(s.position[1]).toBeGreaterThan(8)
      expect(s.position[1]).toBeLessThan(9.32)
    }
  })

  it('lands every shaft inside the hall rather than through a wall', () => {
    const sun = FIRE_BASE.scene.sun?.position ?? [4, 12, 5]
    for (const s of FIRE_BASE.scene.lightShafts ?? []) {
      for (const p of shaftCorners(s, sun).bottom) {
        expect(p[0]).toBeGreaterThan(-29)
        expect(p[0]).toBeLessThan(5)
        expect(p[2]).toBeGreaterThan(-4)
        expect(p[2]).toBeLessThan(21)
      }
    }
  })
})
