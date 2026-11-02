/**
 * Where a placed piece actually goes — PURE.
 *
 * An anchor says "here, facing that way"; this turns that into a world
 * transform, and it is the only place that knows a wall anchor hangs by its
 * base while a floor anchor stands on the slab. No THREE, no React, so the
 * snapping is arithmetic a test can check rather than something to be judged
 * by looking at it.
 */

import type { AnchorDef, VariantDef } from '../types/placement'
import { FACING_Y } from '../types/placement'
import type { ModuleConfig } from '../types/module'
import type { Vec3 } from '../types/world'
import { FT, polygonAreaFt, pointInPolygon } from '../architecture/build'
import { roomsOf } from '../architecture/derive'

export interface PlacedTransform {
  /** Centre of the piece, metres. */
  position: Vec3
  /** Full size, metres. */
  size: Vec3
  rotationY: number
}

/**
 * The transform for one variant on one anchor.
 *
 * `floorY` is the level the anchor's room stands on, metres — passed in
 * rather than looked up so this stays free of the architecture.
 */
export function placedTransform(
  anchor: AnchorDef,
  variant: VariantDef,
  floorY: number,
): PlacedTransform {
  const [wFt, dFt, hFt] = variant.dimsFt
  const size: Vec3 = [wFt * FT, hFt * FT, dFt * FT]

  // A floor piece sits ON the slab, so its centre is half its height up. A
  // wall piece hangs from `heightFt`, which is its BASE — the number a fitter
  // would measure, not the number a mesh wants.
  const baseFt = anchor.type === 'wall' ? (anchor.heightFt ?? 0) : 0
  const y = floorY + baseFt * FT + size[1] / 2

  return {
    position: [anchor.position[0] * FT, y, anchor.position[1] * FT],
    size,
    rotationY: FACING_Y[anchor.facing ?? 'south'],
  }
}

/** Every anchor belonging to one room. */
export const anchorsInRoom = (config: ModuleConfig, roomId: string | null): AnchorDef[] =>
  roomId ? (config.placement?.anchors ?? []).filter((a) => a.roomRef === roomId) : []

export const findAnchor = (config: ModuleConfig, anchorId: string): AnchorDef | undefined =>
  config.placement?.anchors.find((a) => a.id === anchorId)

export const findVariant = (anchor: AnchorDef, variantId: string): VariantDef | undefined =>
  anchor.variants.find((v) => v.id === variantId)

/**
 * Config integrity, in the same spirit as every other validator here: an
 * anchor pointing at a room that does not exist, or standing outside the room
 * it claims, should be a failing test rather than furniture in a wall.
 */
export function validatePlacement(config: ModuleConfig): string[] {
  const placement = config.placement
  if (!placement) return []

  const issues: string[] = []
  const rooms = new Map(roomsOf(config).map((r) => [r.id, r]))
  const seenAnchors = new Set<string>()
  const seenCategories = new Set<string>()

  for (const anchor of placement.anchors) {
    if (seenAnchors.has(anchor.id)) issues.push(`duplicate anchor id "${anchor.id}"`)
    seenAnchors.add(anchor.id)

    const key = `${anchor.roomRef}/${anchor.category}`
    if (seenCategories.has(key)) {
      issues.push(`room ${anchor.roomRef} has two "${anchor.category}" anchors`)
    }
    seenCategories.add(key)

    const room = rooms.get(anchor.roomRef)
    if (!room) {
      issues.push(`anchor ${anchor.id} names unknown room "${anchor.roomRef}"`)
      continue
    }
    // The anchor's own room must actually contain it, or the furnish panel
    // offers a piece that appears somewhere else entirely.
    if (!pointInPolygon([anchor.position[0] * FT, anchor.position[1] * FT], room.polygon)) {
      issues.push(`anchor ${anchor.id} is outside room ${anchor.roomRef}`)
    }
    if (anchor.type === 'wall' && anchor.heightFt === undefined) {
      issues.push(`wall anchor ${anchor.id} does not say how high it hangs`)
    }
    if (anchor.variants.length === 0) {
      issues.push(`anchor ${anchor.id} offers no variants`)
    }

    const seenVariants = new Set<string>()
    for (const variant of anchor.variants) {
      if (seenVariants.has(variant.id)) {
        issues.push(`anchor ${anchor.id} has two variants called "${variant.id}"`)
      }
      seenVariants.add(variant.id)

      if (variant.dimsFt.some((d) => d <= 0)) {
        issues.push(`variant ${anchor.id}/${variant.id} has a non-positive dimension`)
      }
      // A renderer key must exist; a .glb url is the module's own problem and
      // is checked by the loader at runtime like every other vendored asset.
      if (!variant.model.endsWith('.glb') && !placement.renderers[variant.model]) {
        issues.push(
          `variant ${anchor.id}/${variant.id} names renderer "${variant.model}", which does not exist`,
        )
      }
      // Furniture bigger than the room it stands in is always a typo.
      const footprint = variant.dimsFt[0] * variant.dimsFt[1]
      if (footprint > polygonAreaFt(room.polygon.map(([x, z]) => [x / FT, z / FT]))) {
        issues.push(`variant ${anchor.id}/${variant.id} is larger than room ${anchor.roomRef}`)
      }
    }
  }
  return issues
}

/** Draw-call estimate for a fully furnished house, for the budget test. */
export function placementDrawCallEstimate(config: ModuleConfig, meshesPerPiece = 6): number {
  return (config.placement?.anchors.length ?? 0) * meshesPerPiece
}
