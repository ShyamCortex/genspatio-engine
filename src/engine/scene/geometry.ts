/**
 * Cached geometry primitives.
 *
 * Every renderer pulls its geometry from these module-level caches, so a scene
 * full of objects allocates one sphere, one cylinder and one torus — not one
 * per object. On integrated graphics that difference is the whole performance
 * budget.
 */

import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

const geometryCache = new Map<string, THREE.BufferGeometry>()

function cached<T extends THREE.BufferGeometry>(key: string, make: () => T): T {
  const hit = geometryCache.get(key)
  if (hit) return hit as T
  const made = make()
  geometryCache.set(key, made)
  return made
}

export const boxGeometry = () => cached('box', () => new THREE.BoxGeometry(1, 1, 1))

export const sphereGeometry = (segments = 12) =>
  cached(
    `sphere${segments}`,
    () => new THREE.SphereGeometry(0.5, segments, Math.max(6, Math.round(segments / 2))),
  )

export const cylinderGeometry = (segments = 14) =>
  cached(`cyl${segments}`, () => new THREE.CylinderGeometry(0.5, 0.5, 1, segments, 1))

export const coneGeometry = (segments = 12) =>
  cached(`cone${segments}`, () => new THREE.ConeGeometry(0.5, 1, segments))

export const torusGeometry = (segments = 20, tube = 8) =>
  cached(`torus${segments}_${tube}`, () => new THREE.TorusGeometry(0.5, 0.14, tube, segments))

export const ringGeometry = (segments = 28) =>
  cached(`ring${segments}`, () => new THREE.RingGeometry(0.5, 0.62, segments))

/**
 * A box with its edges knocked off.
 *
 * Nothing in a real workshop has a perfectly sharp arris, and a bevel two
 * millimetres wide is what catches the environment light along an edge. This is
 * the cheapest step from "programmer box" to "manufactured object" — far
 * cheaper than more polygons anywhere else.
 */
export const roundedBoxGeometry = (
  width: number,
  height: number,
  depth: number,
  radius = 0.02,
  segments = 2,
) =>
  cached(
    `rbox${width}_${height}_${depth}_${radius}_${segments}`,
    () => new RoundedBoxGeometry(width, height, depth, segments, radius),
  )

/**
 * A slung cable or hose: a tube through the curve a rope takes under its own
 * weight, running along local +Z and centred on the origin.
 *
 * Deliberately NOT cached, unlike everything else here: callers stamp
 * per-instance wear attributes onto the returned geometry, and a shared one
 * would have them overwrite each other. Cables are few; the saving is not
 * worth the aliasing.
 */
export function catenaryGeometry(
  radius: number,
  sag: number,
  span: number,
  segments = 14,
): THREE.TubeGeometry {
  // cosh through seven samples is indistinguishable from the real curve at
  // workshop scale, and avoids solving for the catenary parameter.
  const points: THREE.Vector3[] = []
  const ends = Math.cosh(1.1)
  for (let i = 0; i <= 6; i++) {
    const u = i / 6
    const droop = (Math.cosh((u - 0.5) * 2.2) - ends) / (1 - ends)
    points.push(new THREE.Vector3(0, -sag * droop, (u - 0.5) * span))
  }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), segments, radius, 6, false)
}

/** The sag profile alone, for tests and for anything that needs the curve. */
export function catenaryProfile(sag: number, samples = 7): number[] {
  const ends = Math.cosh(1.1)
  return Array.from({ length: samples }, (_, i) => {
    const u = i / (samples - 1)
    return -sag * ((Math.cosh((u - 0.5) * 2.2) - ends) / (1 - ends))
  })
}

export const planeGeometry = () => cached('plane', () => new THREE.PlaneGeometry(1, 1))

export const circleGeometry = (segments = 20) =>
  cached(`circle${segments}`, () => new THREE.CircleGeometry(0.5, segments))

export function disposeGeometryCache(): void {
  for (const g of geometryCache.values()) g.dispose()
  geometryCache.clear()
}
