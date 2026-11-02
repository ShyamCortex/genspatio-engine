import { describe, expect, it } from 'vitest'
import { catenaryGeometry, catenaryProfile } from './geometry'

/**
 * The sag curve is the whole point of the catenary primitive: a cable that
 * hangs in a straight line is the loudest "this was authored" tell a workshop
 * scene has. These lock the shape down.
 */
describe('catenaryProfile', () => {
  it('is anchored at both ends', () => {
    const profile = catenaryProfile(1)
    expect(profile[0]).toBeCloseTo(0, 6)
    expect(profile[profile.length - 1]).toBeCloseTo(0, 6)
  })

  it('hangs lowest in the middle, by exactly the requested sag', () => {
    const profile = catenaryProfile(0.8)
    const lowest = Math.min(...profile)
    expect(lowest).toBeCloseTo(-0.8, 6)
    expect(profile[Math.floor(profile.length / 2)]).toBeCloseTo(-0.8, 6)
  })

  it('is symmetric about the midpoint', () => {
    const profile = catenaryProfile(1.4, 9)
    for (let i = 0; i < profile.length; i++) {
      expect(profile[i]).toBeCloseTo(profile[profile.length - 1 - i], 6)
    }
  })

  it('descends monotonically to the middle — no kinks', () => {
    const profile = catenaryProfile(1, 21)
    const middle = Math.floor(profile.length / 2)
    for (let i = 1; i <= middle; i++) {
      expect(profile[i]).toBeLessThan(profile[i - 1])
    }
  })

  it('scales linearly with sag, and flattens to nothing at zero', () => {
    const a = catenaryProfile(1)
    const b = catenaryProfile(2)
    a.forEach((v, i) => expect(b[i]).toBeCloseTo(v * 2, 6))
    expect(catenaryProfile(0).every((v) => Math.abs(v) < 1e-9)).toBe(true)
  })
})

describe('catenaryGeometry', () => {
  it('spans the requested length along z, centred on the origin', () => {
    const geometry = catenaryGeometry(0.03, 0.5, 6)
    geometry.computeBoundingBox()
    const box = geometry.boundingBox!
    // Tube radius adds to the extent at the ends.
    expect(box.min.z).toBeLessThanOrEqual(-3)
    expect(box.max.z).toBeGreaterThanOrEqual(3)
    expect(box.min.z).toBeCloseTo(-box.max.z, 3)
  })

  it('dips below the anchors and never rises above them', () => {
    const geometry = catenaryGeometry(0.02, 0.6, 4)
    geometry.computeBoundingBox()
    const box = geometry.boundingBox!
    expect(box.min.y).toBeLessThan(-0.5)
    // Only the tube radius may sit above the anchor line.
    expect(box.max.y).toBeLessThan(0.05)
  })

  it('builds a real, finite mesh', () => {
    const geometry = catenaryGeometry(0.03, 0.5, 6)
    const position = geometry.getAttribute('position')
    expect(position.count).toBeGreaterThan(0)
    for (let i = 0; i < position.count; i++) {
      expect(Number.isFinite(position.getX(i))).toBe(true)
      expect(Number.isFinite(position.getY(i))).toBe(true)
      expect(Number.isFinite(position.getZ(i))).toBe(true)
    }
  })

  it('returns a fresh geometry each call — callers stamp per-prop attributes on it', () => {
    const a = catenaryGeometry(0.03, 0.5, 6)
    const b = catenaryGeometry(0.03, 0.5, 6)
    expect(a).not.toBe(b)
  })
})
