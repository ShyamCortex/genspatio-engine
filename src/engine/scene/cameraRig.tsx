/**
 * Camera. Fixed view with a small, clamped azimuth swing.
 *
 * A free orbit is the wrong tool here: an instructor at a projector needs the
 * same view every time, and a trainee must never end up looking at the back of
 * the wall with no obvious way to recover.
 */

import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import type { Vec3 } from '../types/world'

export interface CameraSpec {
  position: Vec3
  target: Vec3
  fov: number
}

export const orbitState = {
  /** Current, smoothed. */
  azimuth: 0,
  /** Where the pointer wants it to be. */
  target: 0,
}

export function resetOrbit(): void {
  orbitState.target = 0
  orbitState.azimuth = 0
}

const UP = new THREE.Vector3(0, 1, 0)
const tmp = new THREE.Vector3()

export function CameraRig({ camera: spec, resetKey = 0 }: { camera: CameraSpec; resetKey?: number }) {
  const camera = useThree((s) => s.camera)
  const base = useRef(new THREE.Vector3(...spec.position))
  const target = useRef(new THREE.Vector3(...spec.target))
  /** 0 → 1 ease used when taking the camera back from Free Look. */
  const blend = useRef(1)

  useEffect(() => {
    base.current.set(...spec.position)
    target.current.set(...spec.target)
    if (camera instanceof THREE.PerspectiveCamera) {
      camera.fov = spec.fov
      camera.updateProjectionMatrix()
    }
  }, [spec, camera])

  // Whenever this rig takes control back, glide to the authored view instead of
  // snapping — a hard cut after a free-camera tour looks like a bug.
  useEffect(() => {
    blend.current = 0
  }, [resetKey])

  useFrame((_, delta) => {
    if (Math.abs(orbitState.target - orbitState.azimuth) > 1e-4) {
      orbitState.azimuth += (orbitState.target - orbitState.azimuth) * 0.18
    } else {
      orbitState.azimuth = orbitState.target
    }

    tmp.copy(base.current).sub(target.current)
    tmp.applyAxisAngle(UP, orbitState.azimuth)
    tmp.add(target.current)

    if (blend.current < 1) {
      blend.current = Math.min(1, blend.current + delta * 2.6)
      // Ease-out, so it settles rather than arriving at speed.
      const k = 1 - Math.pow(1 - blend.current, 3)
      camera.position.lerp(tmp, k)
      camera.lookAt(target.current)
      return
    }

    if (!camera.position.equals(tmp)) {
      camera.position.copy(tmp)
      camera.lookAt(target.current)
    }
  })

  return null
}
