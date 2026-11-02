/**
 * The building, drawn.
 *
 * ONE MERGED MESH PER MATERIAL. Every panel the builder emits is a box, and
 * the obvious implementation is an InstancedMesh per material — one draw call
 * either way. It was the first implementation here, and it cannot be textured:
 * an instanced box carries UV 0..1 whatever its size, so a 25 ft wall and a
 * 9 in pier beside it get the same one tile of plaster, and the wall reads as
 * a photograph taken from three metres further away than the pier.
 *
 * Merging instead costs a few thousand vertices once, and lets each face's UVs
 * be scaled by that face's REAL dimensions in metres. Texel density then
 * matches everywhere — across a wall, between a wall and the floor it meets,
 * and on the reveal inside a window — which is the difference between a room
 * that reads as built and one that reads as modelled.
 *
 * The layer still knows nothing about rooms or bedrooms: it takes panels,
 * groups them by material key, and asks the module's own material table what
 * each key looks like.
 */

import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { ArchMaterialDef, ModuleConfig } from '../types/module'
import { useAppStore } from '../state/appStore'
import { surface } from '../scene/pbr'
import type { Panel } from './build'
import { architectureOf } from './derive'

/** Material keys whose panels should not cast or receive the shadow map. */
const NO_SHADOW = new Set(['glass'])

const FALLBACK: ArchMaterialDef = { color: '#cfc9bd', roughness: 0.92, metalness: 0 }

/** Metres of surface per texture tile, when a material does not say. */
const DEFAULT_TILE_M = 2

export function ArchitectureLayer({
  config,
  /** Level ids to draw. Null = every level, which is the default. */
  levels,
}: {
  config: ModuleConfig
  levels?: Set<string> | null
}) {
  const quality = useAppStore((s) => s.quality)
  const built = architectureOf(config)

  const groups = useMemo(() => {
    if (!built) return []
    /**
     * A leaf that can swing cannot be merged into the batch: merging bakes
     * position and rotation into the vertices, and a hinge needs both to stay
     * live. Those panels are left out here and drawn one mesh each by
     * DoorLayer, which is a handful of extra draw calls for the whole house.
     */
    const movable = new Set(
      built.doors.filter((d) => d.opens !== 'never').map((d) => d.leafId),
    )
    const byMaterial = new Map<string, Panel[]>()
    for (const p of built.panels) {
      if (levels && !levels.has(p.level)) continue
      if (movable.has(p.id)) continue
      byMaterial.set(p.material, [...(byMaterial.get(p.material) ?? []), p])
    }
    return [...byMaterial.entries()]
  }, [built, levels])

  if (!built) return null

  return (
    <group name="architecture">
      {groups.map(([material, panels]) => (
        <PanelBatch
          key={material}
          name={material}
          panels={panels}
          def={config.architecture?.materials?.[material] ?? FALLBACK}
          shadows={quality !== 'low' && !NO_SHADOW.has(material)}
        />
      ))}
    </group>
  )
}

/**
 * A unit box whose UVs have been scaled per face by that face's size in
 * metres, then placed into world space.
 *
 * BoxGeometry lays its 24 vertices out face by face — +X, −X, +Y, −Y, +Z, −Z,
 * four each — so each face's pair of world dimensions is known by index. That
 * is the whole trick, and it is why this is arithmetic rather than a shader.
 */
export function panelGeometry(panel: Panel, tileM: number, local = false): THREE.BufferGeometry {
  const [sx, sy, sz] = panel.size
  const geometry = new THREE.BoxGeometry(sx, sy, sz)
  const uv = geometry.attributes.uv as THREE.BufferAttribute

  // Per face: the two world dimensions its UVs run along.
  const faceSpans: Array<[number, number]> = [
    [sz, sy], // +X
    [sz, sy], // -X
    [sx, sz], // +Y
    [sx, sz], // -Y
    [sx, sy], // +Z
    [sx, sy], // -Z
  ]

  for (let face = 0; face < 6; face++) {
    const [u, v] = faceSpans[face]
    const su = Math.max(u / tileM, 0.001)
    const sv = Math.max(v / tileM, 0.001)
    for (let i = 0; i < 4; i++) {
      const index = face * 4 + i
      uv.setXY(index, uv.getX(index) * su, uv.getY(index) * sv)
    }
  }
  uv.needsUpdate = true

  // `local` leaves the box at the origin so a caller can own its transform —
  // which is exactly what a hinge needs and what merging cannot give.
  if (local) return geometry
  geometry.rotateY(panel.rotationY)
  geometry.translate(panel.position[0], panel.position[1], panel.position[2])
  return geometry
}

/**
 * The material for one architecture key, through the same cached builder the
 * batches use — so a door drawn on its own hinge is the same door.
 */
export function archMaterial(def: ArchMaterialDef): THREE.Material {
  return surface(def.maps ?? null, {
    color: def.color,
    repeat: 1,
    roughness: def.roughness ?? 0.92,
    metalness: def.metalness ?? 0,
    normalScale: def.normalScale ?? 1,
    ...(def.transparent || (def.opacity !== undefined && def.opacity < 1)
      ? { transparent: true, opacity: def.opacity ?? 1 }
      : {}),
  })
}

export const ARCH_FALLBACK = FALLBACK
export const ARCH_TILE_M = DEFAULT_TILE_M

function PanelBatch({
  name,
  panels,
  def,
  shadows,
}: {
  name: string
  panels: Panel[]
  def: ArchMaterialDef
  shadows: boolean
}) {
  const geometry = useMemo(() => {
    const tile = def.tileM ?? DEFAULT_TILE_M
    const parts = panels.map((p) => panelGeometry(p, tile))
    const merged = mergeGeometries(parts, false)
    for (const part of parts) part.dispose()
    // mergeGeometries returns null only on mismatched attributes, which cannot
    // happen here — every part is a BoxGeometry.
    return merged ?? new THREE.BufferGeometry()
  }, [panels, def.tileM])

  useEffect(() => () => geometry.dispose(), [geometry])

  // The engine's shared, cached PBR builder: two materials asking for the same
  // maps and tint get one material and one shader program, and the LOW tier's
  // normal-map stripping applies here for free.
  const material = useMemo(
    () =>
      surface(def.maps ?? null, {
        color: def.color,
        // Tiling is baked into the UVs above, so the texture itself repeats
        // once and wraps.
        repeat: 1,
        roughness: def.roughness ?? 0.92,
        metalness: def.metalness ?? 0,
        normalScale: def.normalScale ?? 1,
        ...(def.transparent || (def.opacity !== undefined && def.opacity < 1)
          ? { transparent: true, opacity: def.opacity ?? 1 }
          : {}),
      }),
    [def],
  )

  // Glass that writes depth hides the room behind it.
  useEffect(() => {
    if (material.transparent) material.depthWrite = false
  }, [material])

  return (
    <mesh
      name={`arch-${name}`}
      geometry={geometry}
      material={material}
      castShadow={shadows}
      receiveShadow={shadows}
    />
  )
}
