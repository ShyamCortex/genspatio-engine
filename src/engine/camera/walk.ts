/**
 * THE WALK MODEL — PURE.
 *
 * A person, not a camera: feet on a floor, an eye 5 ft 6 above them, a
 * capsule 1 ft across, and no ability to leave the ground except by walking up
 * something. Everything in this file is plain arithmetic over plain data — no
 * THREE, no DOM — so the whole movement model runs headless in a test and the
 * only thing the runtime adds is where the walls are.
 *
 * WHAT LIVES HERE and what does not. This file owns intent and kinematics:
 * how input becomes a desired displacement, how gravity accumulates, how far
 * a step may rise, where the look angles clamp. It does NOT own collision —
 * resolving a swept capsule against the world needs the world, and the world
 * is a BVH over the real scene geometry. The runtime hands this model a
 * `resolve` function and the model never asks what shape the house is.
 *
 * That split is the reason a wrong turn in the movement feel can be fixed in a
 * unit test rather than by walking into a wall forty times.
 */

import type { Vec3 } from '../types/world'

/** Metres per foot, so the numbers below can be written in feet. */
const FT = 0.3048

/**
 * Capsule radius, metres.
 *
 * THE BRIEF ASKED FOR 1 FT AND THE PLAN'S OWN STAIR WILL NOT ACCEPT IT.
 *
 * A 1 ft radius is a 2 ft wide walker. The dog-leg's half landing is 3 ft
 * deep, and the first tread of the return flight takes 9 in out of the far
 * end of it — so a 2 ft walker pressed against the wall stops 1 ft short and
 * can never get a foot on that tread. It stands on the landing and the stairs
 * appear broken. The arithmetic: landing Z 24..27, first return tread
 * Z 26.25..27, a 1 ft radius stops the centre at Z 26.0, which is 3 in short
 * of the tread it needs.
 *
 * 6 in is a person's stance, not their shoulders, and it is what character
 * controllers normally use for exactly this reason: a walker is a navigation
 * proxy for a pair of feet, not a body cast. Doors here are 2 ft 6 and wider,
 * so nothing becomes passable that should not be.
 */
export const WALK_RADIUS = 0.5 * FT
/** Eye above the feet, metres. */
export const WALK_EYE = 5.5 * FT
/** Total capsule height, metres. Head clearance comes off the same number. */
export const WALK_HEIGHT = 5.9 * FT
/**
 * How high a single step may rise without jumping, metres.
 *
 * It has to clear a stair riser or the stairs are a wall. The villa's are 7 in;
 * 9 in gives room for a threshold or a plinth edge on top of one without
 * letting anyone stroll onto a kitchen counter.
 */
export const STEP_UP = 0.75 * FT
/** Metres per second, walking. About 3 mph. */
export const WALK_SPEED = 1.35
/** Multiplier while the run modifier is held. */
export const RUN_MULTIPLIER = 1.9
export const GRAVITY = 18
/** Terminal fall speed, so a bad spawn does not become a long drop. */
export const MAX_FALL = 12

/**
 * Pitch clamp, radians: 70 degrees up and down.
 *
 * There is deliberately NO yaw clamp. A standpoint camera has one because it
 * is a person standing at a marked spot with a reason to face one way; a
 * person walking through their own house does not, and a yaw limit in a
 * walkthrough reads as a bug within about four seconds.
 */
export const PITCH_LIMIT = (70 * Math.PI) / 180

export interface WalkInput {
  /** Strafe, -1 (left) .. 1 (right). */
  x: number
  /** Forward, -1 (back) .. 1 (forward). */
  z: number
  run?: boolean
}

export interface WalkState {
  /** The FEET, metres. The eye is this plus WALK_EYE. */
  position: Vec3
  yaw: number
  pitch: number
  /** Vertical speed, m/s. Negative is falling. */
  vy: number
  grounded: boolean
}

/**
 * What the runtime must supply. Both are asked in world space, in metres.
 *
 * `sweep` moves a capsule from `from` by `delta` and returns where it actually
 * ended up, having been pushed out of anything solid. `groundAt` reports the
 * highest surface under a point that a person could be standing on, within
 * `maxDrop` below it, or null for thin air.
 */
export interface WalkWorld {
  sweep(from: Vec3, delta: Vec3): Vec3
  groundAt(point: Vec3, maxDrop: number): number | null
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))

/** Clamp a pitch to the walk limits. Yaw is deliberately not clamped. */
export const clampPitch = (pitch: number): number => clamp(pitch, -PITCH_LIMIT, PITCH_LIMIT)

/**
 * Where a stick or a keyboard wants to go, in world metres per second.
 *
 * Yaw 0 faces -Z and positive yaw turns towards +X, matching the standpoint
 * camera's `forward()` — the two models have to agree about which way round
 * the world is or a bookmark jump would spin you.
 */
export function walkVelocity(input: WalkInput, yaw: number): [number, number] {
  const magnitude = Math.hypot(input.x, input.z)
  if (magnitude < 1e-4) return [0, 0]
  const fx = Math.sin(yaw)
  const fz = -Math.cos(yaw)
  // Forward and right are orthonormal, so the raw vector's length IS the
  // stick's. Dividing by it and multiplying by a capped magnitude gives both
  // rules at once: a diagonal is not faster than a straight line, and a
  // half-pushed stick is slower than a full one.
  const speed = WALK_SPEED * (input.run ? RUN_MULTIPLIER : 1) * Math.min(1, magnitude)
  const scale = speed / magnitude
  return [
    (input.z * fx + input.x * -fz) * scale,
    (input.z * fz + input.x * fx) * scale,
  ]
}

/**
 * One frame of walking.
 *
 * Horizontal first, then vertical, and both through the same sweep — moving
 * diagonally into a corner has to resolve as sliding along one wall, which is
 * what a sweep per axis gives and what a single combined sweep does not.
 *
 * STEP-UP is tried, not assumed: the move is attempted from a foot raised by
 * STEP_UP, and kept only if the ground under the result is actually within
 * that rise. Otherwise a knee-high wall would be a ramp.
 */
export function stepWalk(
  state: WalkState,
  input: WalkInput,
  world: WalkWorld,
  dt: number,
): WalkState {
  const step = Math.min(dt, 0.05)
  const [vx, vz] = walkVelocity(input, state.yaw)

  let position: Vec3 = [...state.position]

  if (vx !== 0 || vz !== 0) {
    const flat = world.sweep(position, [vx * step, 0, vz * step])
    const movedFlat = Math.hypot(flat[0] - position[0], flat[2] - position[2])
    const wanted = Math.hypot(vx, vz) * step

    if (state.grounded && movedFlat < wanted - 1e-4) {
      // Blocked. Try the same move with the foot lifted a riser's worth, and
      // keep it only if there is something to stand on up there.
      const raised: Vec3 = [position[0], position[1] + STEP_UP, position[2]]
      const climbed = world.sweep(raised, [vx * step, 0, vz * step])
      const movedUp = Math.hypot(climbed[0] - position[0], climbed[2] - position[2])
      if (movedUp > movedFlat + 1e-4) {
        const top = world.groundAt(climbed, STEP_UP * 2)
        position = top !== null && top <= position[1] + STEP_UP + 1e-3
          ? [climbed[0], Math.max(top, position[1]), climbed[2]]
          : flat
      } else {
        position = flat
      }
    } else {
      position = flat
    }
  }

  // Vertical. Standing on a surface pins the feet to it; anything else falls.
  const support = world.groundAt(position, Math.max(STEP_UP, -state.vy * step + STEP_UP))
  let vy = state.vy
  let grounded = false

  if (support !== null && position[1] - support <= STEP_UP + 1e-3 && vy <= 0) {
    position = [position[0], support, position[2]]
    vy = 0
    grounded = true
  } else {
    vy = Math.max(-MAX_FALL, vy - GRAVITY * step)
    const fallen = world.sweep(position, [0, vy * step, 0])
    // The sweep stopping short IS the landing: a ceiling above or a floor
    // below, and either way the fall is over.
    if (Math.abs(fallen[1] - (position[1] + vy * step)) > 1e-6) vy = 0
    position = fallen
    const settled = world.groundAt(position, STEP_UP)
    if (settled !== null && position[1] - settled <= 1e-3) {
      position = [position[0], settled, position[2]]
      vy = 0
      grounded = true
    }
  }

  return { position, yaw: state.yaw, pitch: clampPitch(state.pitch), vy, grounded }
}

/** The eye, given the feet. */
export const eyeOf = (state: WalkState): Vec3 => [
  state.position[0],
  state.position[1] + WALK_EYE,
  state.position[2],
]

/** A point one metre ahead of the eye — feed straight to lookAt. */
export function walkTarget(state: WalkState): Vec3 {
  const eye = eyeOf(state)
  const c = Math.cos(state.pitch)
  return [
    eye[0] + Math.sin(state.yaw) * c,
    eye[1] + Math.sin(state.pitch),
    eye[2] - Math.cos(state.yaw) * c,
  ]
}

/**
 * The yaw and pitch that look from `eye` towards `target`.
 *
 * Used when a bookmark jump hands control back to walking: the walker must
 * carry on facing where the bookmark was pointing, not snap to north.
 */
export function anglesTowards(eye: Vec3, target: Vec3): { yaw: number; pitch: number } {
  const dx = target[0] - eye[0]
  const dy = target[1] - eye[1]
  const dz = target[2] - eye[2]
  const flat = Math.hypot(dx, dz) || 1e-6
  return { yaw: Math.atan2(dx, -dz), pitch: clampPitch(Math.atan2(dy, flat)) }
}
