/**
 * The standpoint camera model — PURE.
 *
 * A standpoint camera is a person: eye at a fixed height over the feet,
 * turning in place within clamped yaw/pitch, leaning a little along the view
 * axis. Because the camera never orbits, "inside a wall" stops being a state
 * the input can request. What remains reachable is guarded three ways, in
 * order:
 *
 *   1. spring arm  — the dolly segment is cut short 0.2m before any collider;
 *   2. bounds      — the result is clamped into the scene AABB, 0.4m padded;
 *   3. (render)    — anything still between camera and focus fades, in
 *                    OcclusionFade.tsx, not here.
 *
 * Everything in this file is plain math over config data — no THREE, no DOM —
 * so the per-station sweep tests run headless over both modules' real configs.
 */

import type { AABB, StationConfig } from '../types/module'
import type { Vec3 } from '../types/world'

export const EYE_HEIGHT_DEFAULT = 1.65
export const YAW_LIMITS_DEFAULT: [number, number] = [-2.4, 2.4]
export const PITCH_LIMITS_DEFAULT: [number, number] = [-0.6, 0.5]
export const DOLLY_RANGE_DEFAULT: [number, number] = [-0.3, 0.6]
export const BOUNDS_PADDING = 0.4
export const COLLIDER_SKIN = 0.2
export const INSPECT_RADIUS_MAX = 1.2
export const INSPECT_RADIUS_MIN = 0.35
export const INSPECT_PITCH_LIMITS: [number, number] = [-0.45, 0.95]

export interface LookState {
  /** Head turn relative to the standpoint's default view direction. */
  yawOffset: number
  /** Absolute pitch. */
  pitch: number
  /** Lean along the view axis, metres. */
  dolly: number
}

export interface CameraPose {
  position: Vec3
  /** One metre ahead along the view direction — feed straight to lookAt. */
  target: Vec3
  yaw: number
  pitch: number
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))

// ---------------------------------------------------------------------------
// Angles and directions
// ---------------------------------------------------------------------------

/** Forward vector for yaw/pitch. yaw 0 faces -Z; positive yaw turns towards +X. */
export function forward(yaw: number, pitch: number): Vec3 {
  const c = Math.cos(pitch)
  return [Math.sin(yaw) * c, Math.sin(pitch), -Math.cos(yaw) * c]
}

export function anglesOf(direction: Vec3): { yaw: number; pitch: number } {
  const [x, y, z] = direction
  const len = Math.hypot(x, y, z) || 1
  return {
    yaw: Math.atan2(x, -z),
    pitch: Math.asin(clamp(y / len, -1, 1)),
  }
}

export function eyePosition(station: StationConfig): Vec3 {
  const [x, y, z] = station.position
  return [x, y + (station.eyeHeight ?? EYE_HEIGHT_DEFAULT), z]
}

/** The yaw/pitch of a standpoint's authored default view. */
export function baseAngles(station: StationConfig): { yaw: number; pitch: number } {
  const eye = eyePosition(station)
  return anglesOf([
    station.defaultLookAt[0] - eye[0],
    station.defaultLookAt[1] - eye[1],
    station.defaultLookAt[2] - eye[2],
  ])
}

/** Clamp a look state to the standpoint's limits. Pure; used by input and tests. */
export function clampLook(station: StationConfig, look: LookState): LookState {
  const yl = station.yawLimits ?? YAW_LIMITS_DEFAULT
  const pl = station.pitchLimits ?? PITCH_LIMITS_DEFAULT
  const dl = station.dollyRange ?? DOLLY_RANGE_DEFAULT
  return {
    yawOffset: clamp(look.yawOffset, yl[0], yl[1]),
    pitch: clamp(look.pitch, pl[0], pl[1]),
    dolly: clamp(look.dolly, dl[0], dl[1]),
  }
}

// ---------------------------------------------------------------------------
// Boxes
// ---------------------------------------------------------------------------

export function pointInAABB(p: Vec3, box: AABB, eps = 0): boolean {
  return (
    p[0] > box.min[0] - eps &&
    p[0] < box.max[0] + eps &&
    p[1] > box.min[1] - eps &&
    p[1] < box.max[1] + eps &&
    p[2] > box.min[2] - eps &&
    p[2] < box.max[2] + eps
  )
}

/**
 * Where the segment a→b first enters the box, as t in [0,1]. Null when it
 * never does. A start point already inside reports 0 — the caller must not
 * move deeper.
 */
export function segmentEntryT(a: Vec3, b: Vec3, box: AABB): number | null {
  if (pointInAABB(a, box)) return 0
  let tEnter = 0
  let tExit = 1
  for (let axis = 0; axis < 3; axis++) {
    const d = b[axis] - a[axis]
    if (Math.abs(d) < 1e-12) {
      if (a[axis] < box.min[axis] || a[axis] > box.max[axis]) return null
      continue
    }
    let t0 = (box.min[axis] - a[axis]) / d
    let t1 = (box.max[axis] - a[axis]) / d
    if (t0 > t1) [t0, t1] = [t1, t0]
    tEnter = Math.max(tEnter, t0)
    tExit = Math.min(tExit, t1)
    if (tEnter > tExit) return null
  }
  return tEnter >= 0 && tEnter <= 1 ? tEnter : null
}

/**
 * If a point ended up inside a collider anyway — an anchor buried in its own
 * furniture, a clamp that landed badly — exit through the nearest face. This
 * is the resolver's last word: the guarantee is unconditional, not "unless
 * the module authored something odd".
 */
export function pushOutOfColliders(
  p: Vec3,
  colliders: AABB[] | undefined,
  bounds?: AABB,
  eps = 0.02,
): Vec3 {
  if (!colliders?.length) return p
  const out: Vec3 = [...p]
  for (let pass = 0; pass < 3; pass++) {
    let moved = false
    for (const box of colliders) {
      if (!pointInAABB(out, box)) continue
      // Prefer the smallest exit that STAYS INSIDE the padded bounds — an
      // exit the clamp will immediately undo is no exit at all. Fall back to
      // the smallest exit of any kind if the bounds forbid them all.
      let bestAxis = 0
      let bestDist = Infinity
      let bestValue = 0
      let bestValid = false
      for (let axis = 0; axis < 3; axis++) {
        const candidates: Array<[number, number]> = [
          [out[axis] - box.min[axis], box.min[axis] - eps],
          [box.max[axis] - out[axis], box.max[axis] + eps],
        ]
        for (const [dist, value] of candidates) {
          const valid =
            !bounds ||
            (value >= bounds.min[axis] + BOUNDS_PADDING && value <= bounds.max[axis] - BOUNDS_PADDING)
          const better = valid === bestValid ? dist < bestDist : valid
          if (better) {
            bestDist = dist
            bestAxis = axis
            bestValue = value
            bestValid = valid
          }
        }
      }
      out[bestAxis] = bestValue
      moved = true
    }
    if (!moved) break
  }
  return out
}

export function clampToBounds(p: Vec3, bounds: AABB, padding = BOUNDS_PADDING): Vec3 {
  const out: Vec3 = [...p]
  for (let axis = 0; axis < 3; axis++) {
    const lo = bounds.min[axis] + padding
    const hi = bounds.max[axis] - padding
    // A degenerate axis (padding wider than the box) settles at the centre.
    out[axis] = lo > hi ? (bounds.min[axis] + bounds.max[axis]) / 2 : clamp(out[axis], lo, hi)
  }
  return out
}

/**
 * Spring arm: walk from anchor towards desired and stop COLLIDER_SKIN short
 * of the first box the segment enters. The anchor is trusted (a standpoint's
 * eye, an inspected object) — the desired end is not.
 */
export function springArm(anchor: Vec3, desired: Vec3, colliders: AABB[] | undefined): Vec3 {
  if (!colliders?.length) return desired
  const dx = desired[0] - anchor[0]
  const dy = desired[1] - anchor[1]
  const dz = desired[2] - anchor[2]
  const len = Math.hypot(dx, dy, dz)
  if (len < 1e-9) return desired

  let tHit: number | null = null
  for (const box of colliders) {
    // A box the anchor itself sits in cannot block the arm — an object
    // embedded in its own furniture would pin the camera to its centre.
    // Leaving such a box is pushOutOfColliders' job, not the arm's.
    if (pointInAABB(anchor, box)) continue
    const t = segmentEntryT(anchor, desired, box)
    if (t !== null && (tHit === null || t < tHit)) tHit = t
  }
  if (tHit === null) return desired

  const stop = Math.max(0, tHit * len - COLLIDER_SKIN) / len
  return [anchor[0] + dx * stop, anchor[1] + dy * stop, anchor[2] + dz * stop]
}

// ---------------------------------------------------------------------------
// Resolvers
// ---------------------------------------------------------------------------

/**
 * Where the camera actually goes for a look state at a standpoint. The clamps
 * run first, then the spring arm along the dolly segment, then the bounds —
 * so whatever the input was, the result is inside the room and outside the
 * walls.
 */
export function resolveStandpoint(
  station: StationConfig,
  look: LookState,
  sceneBounds?: AABB,
  colliders?: AABB[],
): CameraPose {
  // A standpoint's own bounds win: the scene box is the whole site, and a
  // person standing in a closet should be clamped to the closet.
  const bounds = station.bounds ?? sceneBounds
  const clamped = clampLook(station, look)
  const base = baseAngles(station)
  const yaw = base.yaw + clamped.yawOffset
  const pitch = clamped.pitch
  const dir = forward(yaw, pitch)

  const eye = eyePosition(station)
  const desired: Vec3 = [
    eye[0] + dir[0] * clamped.dolly,
    eye[1] + dir[1] * clamped.dolly,
    eye[2] + dir[2] * clamped.dolly,
  ]

  const position = settle(springArm(eye, desired, colliders), bounds, colliders)

  return {
    position,
    target: [position[0] + dir[0], position[1] + dir[1], position[2] + dir[2]],
    yaw,
    pitch,
  }
}

/**
 * The clamp can push a point back into an interior collider and the push-out
 * can leave the padded bounds — so both run twice, push-out last where the
 * geometry allows and bounds-clamp last where it does not. Two passes settle
 * every layout the sweep tests exercise.
 */
function settle(p: Vec3, bounds: AABB | undefined, colliders: AABB[] | undefined): Vec3 {
  let out = pushOutOfColliders(p, colliders, bounds)
  if (bounds) out = clampToBounds(out, bounds)
  out = pushOutOfColliders(out, colliders, bounds)
  if (bounds) out = clampToBounds(out, bounds)
  return out
}

/** The pose a standpoint arrives at and resets to. */
export function defaultPose(station: StationConfig, bounds?: AABB, colliders?: AABB[]): CameraPose {
  const base = baseAngles(station)
  return resolveStandpoint(station, { yawOffset: 0, pitch: base.pitch, dolly: 0 }, bounds, colliders)
}

/**
 * The inspect sub-mode: a short, constrained orbit around one small object.
 * Radius is clamped hard, and the same spring arm and bounds apply — the
 * anchor is the object, so a wall behind it pushes the camera around, never
 * through.
 */
export function resolveInspect(
  center: Vec3,
  yaw: number,
  pitch: number,
  radius: number,
  bounds?: AABB,
  colliders?: AABB[],
): CameraPose {
  const r = clamp(radius, INSPECT_RADIUS_MIN, INSPECT_RADIUS_MAX)
  const p = clamp(pitch, INSPECT_PITCH_LIMITS[0], INSPECT_PITCH_LIMITS[1])
  const desired: Vec3 = [
    center[0] + Math.sin(yaw) * Math.cos(p) * r,
    center[1] + Math.sin(p) * r,
    center[2] + Math.cos(yaw) * Math.cos(p) * r,
  ]

  const position = settle(springArm(center, desired, colliders), bounds, colliders)

  return { position, target: center, yaw, pitch: p }
}

/** Padded interior, for assertions and debug draws. */
export function paddedBounds(bounds: AABB, padding = BOUNDS_PADDING): AABB {
  return {
    min: [bounds.min[0] + padding, bounds.min[1] + padding, bounds.min[2] + padding],
    max: [bounds.max[0] - padding, bounds.max[1] - padding, bounds.max[2] - padding],
  }
}
