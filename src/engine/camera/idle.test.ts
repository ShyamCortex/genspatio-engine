import { describe, expect, it } from 'vitest'
import {
  FOV_DOLLY_RANGE,
  NO_SWAY,
  SWAY_MAX_ANGLE,
  SWAY_MAX_OFFSET,
  fovForDolly,
  idleSway,
  swayAmplitude,
} from './idle'

/** A long sample of the sway over several minutes of clock time. */
const sweep = (amplitude = 1, seconds = 120, step = 0.05) => {
  const out = []
  for (let t = 0; t < seconds; t += step) out.push(idleSway(t, amplitude))
  return out
}

describe('idleSway', () => {
  it('never exceeds the caps that keep it out of the trainee’s way', () => {
    for (const s of sweep()) {
      for (const axis of s.offset) expect(Math.abs(axis)).toBeLessThanOrEqual(SWAY_MAX_OFFSET)
      expect(Math.abs(s.yaw)).toBeLessThanOrEqual(SWAY_MAX_ANGLE)
      expect(Math.abs(s.pitch)).toBeLessThanOrEqual(SWAY_MAX_ANGLE)
    }
  })

  it('is deterministic — the same instant always gives the same pose', () => {
    for (const t of [0, 0.5, 3.25, 91.7, 1234.5]) {
      expect(idleSway(t)).toEqual(idleSway(t))
    }
  })

  it('actually moves — a "sway" that sits still would be a silent no-op', () => {
    const samples = sweep(1, 40)
    const spread = (pick: (s: (typeof samples)[number]) => number) => {
      const values = samples.map(pick)
      return Math.max(...values) - Math.min(...values)
    }
    // At least half the available range gets used on every channel.
    expect(spread((s) => s.offset[0])).toBeGreaterThan(SWAY_MAX_OFFSET)
    expect(spread((s) => s.offset[1])).toBeGreaterThan(SWAY_MAX_OFFSET)
    expect(spread((s) => s.yaw)).toBeGreaterThan(SWAY_MAX_ANGLE)
    expect(spread((s) => s.pitch)).toBeGreaterThan(SWAY_MAX_ANGLE)
  })

  it('scales linearly with amplitude and vanishes at zero', () => {
    for (const t of [1.3, 17.9, 245.1]) {
      const full = idleSway(t, 1)
      const half = idleSway(t, 0.5)
      expect(half.yaw).toBeCloseTo(full.yaw * 0.5, 12)
      expect(half.pitch).toBeCloseTo(full.pitch * 0.5, 12)
      half.offset.forEach((v, i) => expect(v).toBeCloseTo(full.offset[i] * 0.5, 12))
      expect(idleSway(t, 0)).toEqual(NO_SWAY)
    }
  })

  it('clamps an out-of-range amplitude instead of shaking the camera', () => {
    for (const t of [2.2, 55.5]) {
      expect(idleSway(t, 40)).toEqual(idleSway(t, 1))
      expect(idleSway(t, -3)).toEqual(NO_SWAY)
    }
  })

  it('has no discontinuities — a jump would read as a flinch', () => {
    let previous = idleSway(0)
    for (let t = 0.017; t < 45; t += 0.017) {
      const next = idleSway(t)
      // Per-frame change stays a small fraction of the total range.
      expect(Math.abs(next.offset[1] - previous.offset[1])).toBeLessThan(SWAY_MAX_OFFSET * 0.1)
      expect(Math.abs(next.yaw - previous.yaw)).toBeLessThan(SWAY_MAX_ANGLE * 0.1)
      previous = next
    }
  })

  it('does not repeat on a short cycle', () => {
    // If the three rhythms were harmonics, t and t+period would coincide.
    const a = idleSway(10)
    for (const period of [1, 2, 4, 6.28]) {
      const b = idleSway(10 + period)
      const same =
        Math.abs(a.yaw - b.yaw) < 1e-9 &&
        Math.abs(a.pitch - b.pitch) < 1e-9 &&
        a.offset.every((v, i) => Math.abs(v - b.offset[i]) < 1e-9)
      expect(same).toBe(false)
    }
  })
})

describe('swayAmplitude', () => {
  const base = {
    motionEnabled: true,
    reducedMotion: false,
    continuousActive: false,
    steadyStep: false,
    inspecting: false,
    directed: false,
  }

  it('runs when nothing objects', () => {
    expect(swayAmplitude(base)).toBe(1)
  })

  it('stops dead while the trainee is aiming or sweeping', () => {
    expect(swayAmplitude({ ...base, continuousActive: true })).toBe(0)
  })

  it('stops for steps that declare precision clicks (padlock, probes)', () => {
    expect(swayAmplitude({ ...base, steadyStep: true })).toBe(0)
  })

  it('stops while inspecting, while directed, and when motion is turned down', () => {
    expect(swayAmplitude({ ...base, inspecting: true })).toBe(0)
    expect(swayAmplitude({ ...base, directed: true })).toBe(0)
    expect(swayAmplitude({ ...base, reducedMotion: true })).toBe(0)
    expect(swayAmplitude({ ...base, motionEnabled: false })).toBe(0)
  })

  it('treats the user preference as final — every other input is irrelevant', () => {
    expect(swayAmplitude({ ...base, motionEnabled: false })).toBe(0)
  })
})

describe('fovForDolly', () => {
  const range: [number, number] = [-0.3, 0.6]

  it('leaves the authored fov alone at rest', () => {
    expect(fovForDolly(50, 0, range)).toBe(50)
  })

  it('narrows on the way in and widens on the way out', () => {
    expect(fovForDolly(50, 0.6, range)).toBeCloseTo(50 - FOV_DOLLY_RANGE, 6)
    expect(fovForDolly(50, -0.3, range)).toBeCloseTo(50 + FOV_DOLLY_RANGE * 0.5, 6)
  })

  it('is monotonic across the whole dolly range', () => {
    let previous = Infinity
    for (let d = range[0]; d <= range[1]; d += 0.01) {
      const fov = fovForDolly(50, d, range)
      expect(fov).toBeLessThanOrEqual(previous + 1e-9)
      previous = fov
    }
  })

  it('clamps beyond the range rather than inverting the lens', () => {
    expect(fovForDolly(50, 99, range)).toBeCloseTo(50 - FOV_DOLLY_RANGE, 6)
    expect(fovForDolly(50, -99, range)).toBeCloseTo(50 + FOV_DOLLY_RANGE * 0.5, 6)
  })

  it('survives a degenerate dolly range without dividing by zero', () => {
    for (const d of [-1, 0, 1]) {
      expect(Number.isFinite(fovForDolly(50, d, [0, 0]))).toBe(true)
    }
  })
})
