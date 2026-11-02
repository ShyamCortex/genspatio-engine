/**
 * Ambient motion drivers — PURE.
 *
 * Every ambient type reduces to a function of (time, phase, params) with no
 * state and no randomness: the same second of clock time produces the same
 * pose in every browser, every test, and every path-traced frame. The scene
 * layer (AmbientLayer) owns the impure half — resolving mesh names, cloning
 * materials, writing matrices.
 *
 * Instances of one prop share a driver but not a phase: each instance is
 * offset by the golden angle so five fans never spin in lockstep.
 */

import type { AmbientElement, QualityTier } from '../types/module'

/** Phase offset per instance — golden angle, so no two ever align. */
export const instancePhase = (index: number): number => index * 2.399963

/** Deterministic value noise in [-1, 1]: three incommensurate sines. */
export function valueNoise(t: number, phase = 0): number {
  return (
    0.5 * Math.sin(t * 1.7 + phase) +
    0.3 * Math.sin(t * 2.93 + phase * 2.1 + 1.3) +
    0.2 * Math.sin(t * 4.31 + phase * 0.7 + 2.6)
  )
}

/** Deterministic hash of an integer window to [0, 1). */
export function hashWindow(n: number): number {
  const v = Math.sin(n * 127.1) * 43758.5453
  return v - Math.floor(v)
}

// ---------------------------------------------------------------------------
// Drivers: one pure function per type.
// ---------------------------------------------------------------------------

/** Continuous spin: the angle, radians. */
export const rotateAngle = (t: number, radPerSec: number, phase: number): number =>
  t * radPerSec + phase

/** Noisy sway: the angle, radians, bounded by ±amplitude. */
export function oscillateAngle(
  t: number,
  params: { amplitudeRad: number; hz: number; noise?: number },
  phase: number,
): number {
  const noiseBlend = params.noise ?? 0.5
  const pure = Math.sin(t * params.hz * Math.PI * 2 + phase)
  const noisy = valueNoise(t * params.hz * 1.7, phase)
  return params.amplitudeRad * ((1 - noiseBlend) * pure + noiseBlend * noisy)
}

/**
 * Flicker: a multiplier in [min, max]. An irregular shimmer from stacked
 * sines, with occasional whole windows dropped near `min` — the tube that
 * cannot hold its arc.
 */
export function flickerScalar(
  t: number,
  params: { min: number; max: number; hz?: number; dropoutRatio?: number },
  phase: number,
): number {
  const hz = params.hz ?? 11
  const dropout = params.dropoutRatio ?? 0.12
  const shimmer =
    (0.5 * Math.sin(t * hz + phase) +
      0.3 * Math.sin(t * hz * 2.13 + phase + 1.7) +
      0.2 * Math.sin(t * hz * 0.47 + 0.6) +
      1) *
    0.5
  const dropped = hashWindow(Math.floor(t * 2.3 + phase)) < dropout
  const k = dropped ? 0.06 : shimmer
  return params.min + (params.max - params.min) * k
}

/** UV scroll offset for one axis, wrapped to [0, 1) to keep floats small. */
export const scrollOffset = (t: number, unitsPerSec: number): number => {
  const v = t * unitsPerSec
  return v - Math.floor(v)
}

/** Tiny positional noise, world units, bounded by ±amplitude. */
export const jitterOffset = (
  t: number,
  params: { amplitude: number; hz: number },
  phase: number,
): number => params.amplitude * valueNoise(t * params.hz, phase)

/**
 * Activity easing for FSM-gated elements: walk `current` toward `target`
 * (0 or 1) at a rate set by the ramp times. Linear on purpose — a spinning
 * mass under friction sheds speed steadily, and linear-down on rotation
 * speed reads as exactly that. Zero (or absent) times snap.
 */
export function rampStep(
  current: number,
  target: number,
  dtSec: number,
  upSec = 0,
  downSec = 0,
): number {
  if (target > current) {
    return upSec > 0 ? Math.min(target, current + dtSec / upSec) : target
  }
  if (target < current) {
    return downSec > 0 ? Math.max(target, current - dtSec / downSec) : target
  }
  return current
}

// ---------------------------------------------------------------------------
// Tier policy
// ---------------------------------------------------------------------------

const TIER_ORDER: QualityTier[] = ['low', 'medium', 'high', 'studio']

/** Transform writes are microseconds; particles cost a draw call and fill. */
export const defaultMinTier = (type: AmbientElement['type']): QualityTier =>
  type === 'particles' ? 'medium' : 'low'

export const ambientRunsAtTier = (element: AmbientElement, tier: QualityTier): boolean =>
  TIER_ORDER.indexOf(tier) >= TIER_ORDER.indexOf(element.minTier ?? defaultMinTier(element.type))

// ---------------------------------------------------------------------------
// Validation — loud in tests, silent-skip at runtime (dressing must not
// break the procedure; same doctrine as the environment manifest).
// ---------------------------------------------------------------------------

export function validateAmbient(elements: AmbientElement[] | undefined): string[] {
  const problems: string[] = []
  if (!elements) return problems

  const seen = new Set<string>()
  for (const element of elements) {
    if (seen.has(element.id)) problems.push(`duplicate ambient id: ${element.id}`)
    seen.add(element.id)

    if (element.type !== 'particles' && !element.meshId) {
      problems.push(`ambient ${element.id} (${element.type}) has no meshId`)
    }
    if (element.type === 'particles') {
      const p = element.params
      if (p.count <= 0 || p.count > 500) {
        problems.push(`ambient ${element.id} particle count ${p.count} outside 1..500`)
      }
      if (p.area.some((v) => v <= 0)) {
        problems.push(`ambient ${element.id} has a non-positive area extent`)
      }
    }
    if (element.type === 'flicker') {
      const p = element.params
      if (p.min < 0 || p.max <= p.min) {
        problems.push(`ambient ${element.id} flicker range [${p.min}, ${p.max}] is invalid`)
      }
    }
    if (element.type === 'scroll' && !element.params.u && !element.params.v) {
      problems.push(`ambient ${element.id} scroll has neither u nor v`)
    }
    if (element.type === 'rotate' && element.params.radPerSec === 0) {
      problems.push(`ambient ${element.id} rotate has zero speed`)
    }
    if (element.ramp) {
      const { up, down } = element.ramp
      if ((up !== undefined && up < 0) || (down !== undefined && down < 0)) {
        problems.push(`ambient ${element.id} ramp times must not be negative`)
      }
    }
    if (element.ramp && !element.when) {
      problems.push(`ambient ${element.id} has a ramp but no when — nothing ever flips it`)
    }
  }
  return problems
}

/** Draw calls the ambient config adds: one per particles element, else zero. */
export const ambientDrawCallEstimate = (elements: AmbientElement[] | undefined): number =>
  (elements ?? []).filter((e) => e.type === 'particles').length
