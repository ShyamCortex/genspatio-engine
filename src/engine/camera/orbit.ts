/**
 * THE EXTERIOR ORBIT MODEL — PURE.
 *
 * A camera on a sphere around the building, with the three clamps that make it
 * an estate agent's turntable rather than a flight simulator:
 *
 *   radius  — never inside the walls, never so far the plot is a postage stamp
 *   pitch   — never below 5 degrees, so the camera cannot go under the ground
 *             and look up through the slab
 *   target  — fixed at the bounding sphere's centre, so the house does not
 *             slide off the screen while you turn
 *
 * NO TRANSPARENCY. Nothing here fades, ghosts or cuts away, and there is a
 * test that walks every architecture material to keep it that way. A solid
 * house seen from outside is the product; an x-ray of one is a diagram.
 */

import type { Vec3 } from '../types/world'

export interface OrbitLimits {
  /** Metres from the target. */
  minRadius: number
  maxRadius: number
  /** Radians above the horizon. */
  minPitch: number
  maxPitch: number
}

export interface OrbitState {
  target: Vec3
  radius: number
  /** Around the target, radians. 0 looks from +Z toward -Z. */
  yaw: number
  /** Above the horizon, radians. */
  pitch: number
}

/** 5 degrees up is the floor: below it the camera would be under the site. */
export const ORBIT_PITCH_MIN = (5 * Math.PI) / 180
export const ORBIT_PITCH_MAX = (85 * Math.PI) / 180

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))

/**
 * Sensible limits for a plot, from the building's bounds and the site's.
 *
 * The near stop is the building's own radius plus a metre and a half, which
 * puts the camera just outside the compound wall of a plot this size rather
 * than inside the front bedroom. The far stop shows the whole site with a
 * margin — far enough to sell the plot, near enough that the house is still
 * the subject.
 */
export function orbitLimitsFor(buildingRadius: number, siteRadius: number): OrbitLimits {
  const min = buildingRadius + 1.5
  return {
    minRadius: min,
    maxRadius: Math.max(min + 4, siteRadius * 1.9),
    minPitch: ORBIT_PITCH_MIN,
    maxPitch: ORBIT_PITCH_MAX,
  }
}

export function clampOrbit(state: OrbitState, limits: OrbitLimits): OrbitState {
  return {
    target: state.target,
    radius: clamp(state.radius, limits.minRadius, limits.maxRadius),
    yaw: state.yaw,
    pitch: clamp(state.pitch, limits.minPitch, limits.maxPitch),
  }
}

/** Where the camera sits for an orbit state. Y is guaranteed above the target. */
export function orbitPosition(state: OrbitState): Vec3 {
  const c = Math.cos(state.pitch)
  return [
    state.target[0] + Math.sin(state.yaw) * c * state.radius,
    state.target[1] + Math.sin(state.pitch) * state.radius,
    state.target[2] + Math.cos(state.yaw) * c * state.radius,
  ]
}

/**
 * Zoom by a wheel notch or a pinch, multiplicatively.
 *
 * Multiplicative because a fixed number of metres per notch is either useless
 * far out or violent up close, and the whole range here is a factor of ten.
 */
export function zoomOrbit(state: OrbitState, notches: number, limits: OrbitLimits): OrbitState {
  return clampOrbit({ ...state, radius: state.radius * Math.pow(1.12, notches) }, limits)
}

/**
 * The orbit state that looks at a building from a given compass direction.
 *
 * `directionYaw` is where the CAMERA stands, not where it looks: the villa
 * opens facing east, so the arrival view stands to the east and looks west.
 */
export function orbitFrom(
  target: Vec3,
  directionYaw: number,
  limits: OrbitLimits,
  pitch = (22 * Math.PI) / 180,
  radiusFraction = 0.62,
): OrbitState {
  return clampOrbit(
    {
      target,
      yaw: directionYaw,
      pitch,
      radius: limits.minRadius + (limits.maxRadius - limits.minRadius) * radiusFraction,
    },
    limits,
  )
}

/**
 * The orbit yaw that stands the camera due EAST of its target, for a module
 * that has declared which way north is.
 *
 * This is the whole reason `architecture.plotNorth` exists. "Viewed from the
 * road side" is a compass fact, and a plan sheet drawn with west up — as this
 * villa's is — would otherwise arrive looking at the back garden.
 */
export function eastYaw(plotNorth: [number, number] = [0, -1]): number {
  const [nx, nz] = plotNorth
  // East is north turned a quarter clockwise in plan.
  return Math.atan2(-nz, nx)
}

/** Yaw that puts the camera due east of its target, for a +X-is-east module. */
export const YAW_EAST = Math.PI / 2
