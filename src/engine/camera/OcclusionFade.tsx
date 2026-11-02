/**
 * The third safety net: whatever still ends up between the camera and the
 * work fades to a ghost instead of blocking the lesson.
 *
 * Every frame, one ray from the camera to the focus (the current expected
 * action's point, else the standpoint's default look-at). Opaque meshes hit
 * on the way fade to ~0.15 coverage using alpha-hash — dithered, so there is
 * no transparency sorting to get wrong — and restore when clear.
 *
 * Faded meshes get a per-mesh CLONE of their material: the engine's material
 * cache shares materials across meshes, and fading the shared one would fade
 * every wall in the room. Interaction is untouched — `mesh.raycast` is never
 * modified, only what the mesh looks like.
 */

import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import type { ModuleConfig } from '../types/module'
import { findPoint, findStation } from '../types/module'
import { pointWorldPosition } from '../tutor/framing'
import { useNavStore } from '../nav/navStore'
import { useSessionStore } from '../state/sessionStore'

const FADED_OPACITY = 0.15
const FADE_SPEED = 7

interface Ghost {
  original: THREE.Material
  ghost: THREE.Material
  /** 1 = fully solid, FADED_OPACITY = fully ghosted. */
  level: number
  wanted: boolean
}

export function OcclusionFade({ config }: { config: ModuleConfig }) {
  const scene = useThree((s) => s.scene)
  const camera = useThree((s) => s.camera)
  const stationId = useNavStore((s) => s.stationId)
  const procedure = useSessionStore((s) => s.procedure)

  const ghosts = useRef(new Map<THREE.Mesh, Ghost>())
  const raycaster = useRef(new THREE.Raycaster())
  const focus = useRef(new THREE.Vector3())
  const dir = useRef(new THREE.Vector3())

  // Restore everything on unmount — a ghosted wall must not outlive the run.
  useEffect(() => {
    const map = ghosts.current
    return () => {
      for (const [mesh, entry] of map) {
        mesh.material = entry.original
        entry.ghost.dispose()
      }
      map.clear()
    }
  }, [])

  useFrame((_, delta) => {
    // ---- Where must remain visible? --------------------------------------
    const step = procedure?.status === 'running'
      ? config.procedure.steps[procedure.stepIndex]
      : undefined
    const action = step?.actions[procedure?.actionIndex ?? 0]
    const point = action ? findPoint(config, action.pointId) : undefined
    const world = point ? pointWorldPosition(config, point) : null
    if (world) {
      focus.current.set(...world)
    } else {
      const station = (stationId ? findStation(config, stationId) : undefined) ?? config.stations?.[0]
      if (!station) return
      focus.current.set(...station.defaultLookAt)
    }

    // ---- One ray, camera to focus ----------------------------------------
    dir.current.copy(focus.current).sub(camera.position)
    const distance = dir.current.length()
    const occluding = new Set<THREE.Mesh>()
    if (distance > 0.3) {
      raycaster.current.set(camera.position, dir.current.normalize())
      raycaster.current.far = distance - 0.15
      for (const hit of raycaster.current.intersectObjects(scene.children, true)) {
        const mesh = hit.object as THREE.Mesh
        if (!mesh.isMesh || mesh.userData.noFade) continue
        const material = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as
          | THREE.Material
          | undefined
        // Only solid, visible things occlude: invisible hit-spheres and the
        // transparent flames/smoke/jet never count.
        if (!material || material.transparent || material.visible === false) continue
        occluding.add(mesh)
        if (!ghosts.current.has(mesh)) {
          const ghost = material.clone()
          ghost.alphaHash = true
          ghost.opacity = 1
          ghosts.current.set(mesh, { original: material, ghost, level: 1, wanted: true })
          mesh.material = ghost
        }
      }
    }

    // ---- Fade towards where each mesh should be --------------------------
    const k = 1 - Math.exp(-FADE_SPEED * delta)
    for (const [mesh, entry] of ghosts.current) {
      entry.wanted = occluding.has(mesh)
      const goal = entry.wanted ? FADED_OPACITY : 1
      entry.level += (goal - entry.level) * k
      entry.ghost.opacity = entry.level

      if (!entry.wanted && entry.level > 0.995) {
        mesh.material = entry.original
        entry.ghost.dispose()
        ghosts.current.delete(mesh)
      }
    }
  })

  return null
}
