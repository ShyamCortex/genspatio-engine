/**
 * Baked contact shadows under the scene's objects — config.scene.contactShadows.
 *
 * The scene has exactly ONE shadow-casting light, and the LOW tier switches it
 * off altogether. That is the tier the target machine runs, and without any
 * shadow at all every object in the room reads as hovering a few millimetres
 * above the slab — the single most reliable way to make a rendered space feel
 * like a diagram.
 *
 * A soft radial blob laid flat under each object fixes it for one instanced
 * draw call across the whole scene, at every tier, with no light involved. It
 * is not a real shadow and does not pretend to be: it is the dark smudge where
 * an object meets the floor, which is the part the eye is actually checking.
 *
 * Objects that do not stand on the floor (a wall panel, a ceiling fixture) opt
 * out with `contactShadow: false` rather than being given a lie beneath them.
 */

import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { ModuleConfig } from '../types/module'

/** One cached radial-gradient sprite serves every blob in the scene. */
let contactTexture: THREE.CanvasTexture | null = null

function getContactTexture(): THREE.CanvasTexture | null {
  if (contactTexture) return contactTexture
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const ctx = canvas.getContext('2d')!
  // Tighter and darker in the middle than the environment blob: this sits
  // under something the trainee is looking straight at.
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62)
  g.addColorStop(0, 'rgba(0,0,0,0.62)')
  g.addColorStop(0.45, 'rgba(0,0,0,0.34)')
  g.addColorStop(0.78, 'rgba(0,0,0,0.12)')
  g.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 128, 128)
  contactTexture = new THREE.CanvasTexture(canvas)
  return contactTexture
}

export function ContactShadows({ config }: { config: ModuleConfig }) {
  const settings = config.scene.contactShadows
  const ref = useRef<THREE.InstancedMesh>(null)
  const texture = getContactTexture()

  const matrices = useMemo(() => {
    if (!settings) return []
    const fallback = settings.radius ?? 0.55
    const y = settings.y ?? 0.012
    const flat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0))

    return config.scene.objects
      .filter((object) => object.contactShadow !== false)
      .map((object) => {
        const radius = (typeof object.contactShadow === 'number' ? object.contactShadow : fallback) *
          (object.scale ?? 1)
        return new THREE.Matrix4().compose(
          // Laid on the floor beneath the object, not at the object's height:
          // a blob that rides up with a wall-mounted box is worse than none.
          new THREE.Vector3(object.position[0], y, object.position[2]),
          flat,
          new THREE.Vector3(radius * 2, radius * 2, 1),
        )
      })
  }, [config, settings])

  useLayoutEffect(() => {
    const mesh = ref.current
    if (!mesh) return
    matrices.forEach((m, i) => mesh.setMatrixAt(i, m))
    mesh.instanceMatrix.needsUpdate = true
  }, [matrices])

  if (!settings || !texture || matrices.length === 0) return null

  return (
    <instancedMesh
      ref={ref}
      name="contact-shadows"
      args={[undefined, undefined, matrices.length]}
      renderOrder={1}
    >
      <planeGeometry args={[1, 1]} />
      <meshBasicMaterial
        map={texture}
        transparent
        opacity={settings.opacity ?? 0.5}
        depthWrite={false}
        // Polygon offset rather than a bigger y-lift: the blob must hug the
        // floor at a grazing angle, which is exactly how these are seen.
        polygonOffset
        polygonOffsetFactor={-4}
      />
    </instancedMesh>
  )
}
