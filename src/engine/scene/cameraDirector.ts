/**
 * Lets something other than the mouse drive the camera.
 *
 * Tutor mode needs to fly the view to whichever part of the panel it is talking
 * about, while still being *in* Free Look so the user gets the camera back the
 * moment the tour stops. Rather than fight OrbitControls for ownership, the
 * director takes over: while it is enabled, orbit input is switched off and both
 * the camera position and the orbit target are interpolated. On release the
 * orbit controls pick up exactly where the flight ended, so there is no jump.
 *
 * Plain mutable state, not a store: this is read every frame from inside
 * useFrame and never needs to trigger a React render.
 */

import * as THREE from 'three'
import type { Vec3 } from '../types/world'

const from = new THREE.Vector3()
const to = new THREE.Vector3()
const targetFrom = new THREE.Vector3()
const targetTo = new THREE.Vector3()

export const director = {
  /** True while a script owns the camera. */
  enabled: false,
  elapsed: 0,
  duration: 0,
  /** How the flight is timed; 'linear' only when a script asks for it. */
  easing: 'inOut' as 'inOut' | 'linear',
  from,
  to,
  targetFrom,
  targetTo,
  /** Where the camera actually is, published every frame by the controller. */
  livePosition: new THREE.Vector3(),
  liveTarget: new THREE.Vector3(),
  /** False until a controller has run once; flights before that would start from origin. */
  ready: false,
  /**
   * How far ahead of the body the head turns, as a multiple of the flight's
   * progress. 1 = they arrive together (what a tour wants: the shot lands on
   * exactly the authored framing). Above 1 the look leads, which is how a
   * person actually walks somewhere — you turn towards where you are going
   * before you get there.
   */
  lookLead: 1,
}

/**
 * Begin a flight from wherever the camera is right now.
 *
 * Blending from the live position rather than the previous leg's endpoint means
 * a new instruction arriving mid-flight continues smoothly instead of snapping.
 */
export function flyTo(
  position: Vec3,
  target: Vec3,
  durationMs: number,
  options?: { from?: Vec3; easing?: 'inOut' | 'linear'; lookLead?: number },
): void {
  if (options?.from) director.from.set(...options.from)
  else director.from.copy(director.livePosition)
  director.targetFrom.copy(director.liveTarget)
  director.to.set(...position)
  director.targetTo.set(...target)
  director.elapsed = 0
  director.duration = Math.max(1, durationMs)
  director.easing = options?.easing ?? 'inOut'
  // Default 1: a tour beat must land on its authored framing exactly, so the
  // lead is opt-in and only walking asks for it.
  director.lookLead = Math.max(1, options?.lookLead ?? 1)
  director.enabled = true
}

/** Progress of the look, given the body's progress. Pure, so it is testable. */
export const lookProgress = (bodyK: number, lookLead: number): number =>
  Math.min(1, bodyK * Math.max(1, lookLead))

/** Hand the camera back to the user. */
export function releaseCamera(): void {
  director.enabled = false
  director.elapsed = 0
  director.duration = 0
}

/** Smooth in and out — a linear camera move reads as mechanical. */
export const easeInOut = (t: number): number =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2

/**
 * Which way the camera is looking, as a compass yaw in radians.
 *
 * 0 looks along -Z and positive turns toward +X, matching every other angle in
 * the engine. Read from the live pose the cameras publish each frame, so the
 * one caller that needs it — the compass overlay — does not have to be inside
 * the canvas to ask.
 */
export function cameraHeading(): number {
  const dx = director.liveTarget.x - director.livePosition.x
  const dz = director.liveTarget.z - director.livePosition.z
  if (Math.abs(dx) < 1e-9 && Math.abs(dz) < 1e-9) return 0
  return Math.atan2(dx, -dz)
}
