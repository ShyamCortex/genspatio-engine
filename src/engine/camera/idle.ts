/**
 * Idle camera life — PURE.
 *
 * A standpoint camera that holds perfectly still is the last thing in the
 * scene that still reads as a machine. A person standing at a bench is never
 * static: they breathe, their weight shifts between feet, and their head makes
 * small corrections it never notices making.
 *
 * So the camera does the same, at an amplitude chosen to be *felt and not
 * seen*: about a centimetre of drift and a third of a degree of turn. That
 * ceiling is not decoration — the fire module asks trainees to hold an
 * extinguisher jet on a target and sweep it across a base, and a camera that
 * wanders more than this would be fighting their aim. `SWAY_MAX_*` are the
 * hard caps, and the tests hold them.
 *
 * Everything is a sum of incommensurate sines of the shared clock: no state,
 * no randomness, no accumulation. The same second always produces the same
 * pose, which is what keeps the scene reproducible for the path tracer.
 */

import type { Vec3 } from '../types/world'

/** Metres. A centimetre and a half at full amplitude. */
export const SWAY_MAX_OFFSET = 0.015
/** Radians. About a third of a degree at full amplitude. */
export const SWAY_MAX_ANGLE = 0.006

export interface IdleSway {
  /** World-space positional drift to add to the resolved eye position. */
  offset: Vec3
  /** Additive yaw, radians. */
  yaw: number
  /** Additive pitch, radians. */
  pitch: number
}

export const NO_SWAY: IdleSway = { offset: [0, 0, 0], yaw: 0, pitch: 0 }

/**
 * Three rhythms, deliberately not harmonics of each other so the loop never
 * becomes audible to the eye:
 *
 *   breath  ~0.23 Hz — the vertical rise and fall, the largest component;
 *   weight  ~0.08 Hz — the slow lateral lean from one foot to the other;
 *   tremor  ~1.1 Hz  — the small involuntary correction, mostly rotational.
 *
 * `amplitude` scales the whole thing, 0..1. Values outside are clamped, so a
 * caller cannot accidentally hand the camera a shake.
 */
export function idleSway(t: number, amplitude = 1): IdleSway {
  const a = Math.min(1, Math.max(0, amplitude))
  if (a === 0) return NO_SWAY

  const breath = Math.sin(t * 1.44)
  const weight = Math.sin(t * 0.503 + 1.7)
  const tremor = Math.sin(t * 6.91 + 0.4)
  const tremor2 = Math.sin(t * 4.13 + 2.9)

  return {
    offset: [
      a * SWAY_MAX_OFFSET * (0.62 * weight + 0.18 * tremor),
      a * SWAY_MAX_OFFSET * (0.74 * breath + 0.12 * tremor2),
      a * SWAY_MAX_OFFSET * (0.44 * Math.sin(t * 0.331 + 0.9) + 0.14 * tremor),
    ],
    yaw: a * SWAY_MAX_ANGLE * (0.55 * weight + 0.3 * tremor2),
    pitch: a * SWAY_MAX_ANGLE * (0.5 * breath + 0.34 * tremor),
  }
}

/**
 * How much sway a given moment deserves.
 *
 * Zero whenever precision is being asked for or motion has been turned down:
 *   - the trainee is aiming or sweeping (a continuous action is live);
 *   - the active step declares itself precision work (steadyCamera);
 *   - the camera is in the inspect sub-mode, reading a gauge or a label;
 *   - a script owns the camera (a tour flight must land exactly where authored);
 *   - the user, the OS, or the frame-rate guard asked for reduced motion.
 */
export function swayAmplitude(input: {
  motionEnabled: boolean
  reducedMotion: boolean
  continuousActive: boolean
  steadyStep: boolean
  inspecting: boolean
  directed: boolean
}): number {
  if (!input.motionEnabled) return 0
  if (input.reducedMotion) return 0
  if (input.continuousActive) return 0
  if (input.steadyStep) return 0
  if (input.inspecting) return 0
  if (input.directed) return 0
  return 1
}

// ---------------------------------------------------------------------------
// Dolly → field of view
// ---------------------------------------------------------------------------

/** Degrees of narrowing at full forward lean. */
export const FOV_DOLLY_RANGE = 2.5

/**
 * Leaning in narrows the view a little, leaning back widens it.
 *
 * This is the one piece of camera language that says "I am looking closer"
 * without moving the feet, and it is why a 60cm lean reads as intent rather
 * than as a small translation. Normalised against the station's own dolly
 * range so a standpoint with a short range still gets the full effect.
 */
export function fovForDolly(baseFov: number, dolly: number, range: [number, number]): number {
  const [lo, hi] = range
  if (dolly >= 0) {
    const k = hi > 0 ? Math.min(1, Math.max(0, dolly / hi)) : 0
    return baseFov - FOV_DOLLY_RANGE * k
  }
  const k = lo < 0 ? Math.min(1, Math.max(0, dolly / lo)) : 0
  // Leaning back opens up by half as much: pulling away is a weaker gesture
  // than pushing in, and overdoing it reads as the room lurching.
  return baseFov + FOV_DOLLY_RANGE * 0.5 * k
}
