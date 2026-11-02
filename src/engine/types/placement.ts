/**
 * THE PLACEMENT CONTRACT — an empty house you can furnish.
 *
 * The building is architecture and never moves. Furniture is a separate
 * thing: a set of ANCHORS the module declares (a TV goes on this wall at this
 * height; a sofa goes here facing that way) and a set of VARIANTS for each
 * (43", 55", 65"). What is actually placed is session state, held in memory
 * and gone on reload, because this is a showroom and not a save file.
 *
 * UNITS, as everywhere in this half of the engine: FEET in, metres out. The
 * builder converts once.
 *
 * The engine does not know what a sofa is. It knows an anchor has a position,
 * a facing and a list of things that could sit on it, and it knows how to ask
 * a module to draw one.
 */

import type { ComponentType } from 'react'
import type { PlanPoint } from './architecture'
import type { QualityTier } from './module'

/** Which way a piece faces, as the direction it looks INTO the room. */
export type Facing = 'north' | 'south' | 'east' | 'west'

/**
 * Rotation about Y, radians, for each facing.
 *
 * A piece's local +Z is its FRONT. Rotating by θ about Y sends +Z to
 * (sin θ, 0, cos θ), so θ = 0 faces +Z, which is south in this engine's plan
 * convention. Everything else follows from that one sentence.
 */
export const FACING_Y: Record<Facing, number> = {
  south: 0,
  east: Math.PI / 2,
  north: Math.PI,
  west: -Math.PI / 2,
}

export interface VariantDef {
  id: string
  /** Locale key: "3-seater", "55 inch". The CATEGORY carries the noun. */
  labelKey: string
  /**
   * What to draw: a key into `placement.renderers`, or a vendored .glb URL.
   *
   * Both are supported on purpose. Procedural furniture costs no bytes in a
   * single-file build and is what every module in this repo currently uses;
   * a real CC0 model drops in behind the same variant id the day one is
   * vendored, and nothing else changes.
   */
  model: string
  /** Bounding size in FEET: [width, depth, height]. */
  dimsFt: [number, number, number]
  /** Passed to the renderer untouched — a colour, a finish, a shelf count. */
  params?: Record<string, string | number>
}

export interface AnchorDef {
  id: string
  /** A `architecture.rooms[].id`. The anchor belongs to that room. */
  roomRef: string
  /**
   * 'wall' — the piece's BACK is flat against the wall behind it, and
   *          `heightFt` lifts it (a wall-hung TV, a shelf).
   * 'floor' — the piece stands on the slab.
   */
  type: 'wall' | 'floor'
  /** Plan position of the piece's CENTRE, feet, site coordinates. */
  position: PlanPoint
  /** Which way it faces. Wall anchors face into the room. Default 'south'. */
  facing?: Facing
  /** Wall anchors: base above the floor, feet. Ignored for floor anchors. */
  heightFt?: number
  /** Category id — one row in the furnish panel. Anchors are one per category. */
  category: string
  /** Locale key naming the category: "TV", "Sofa", "Wardrobe". */
  categoryKey: string
  variants: VariantDef[]
  /**
   * The variant that is ALREADY THERE when the module opens.
   *
   * Omitted, the anchor starts empty, which is what a showroom wants: someone
   * furnishes a room, changes their mind, and the next visitor gets a blank
   * canvas. Named, the house arrives furnished the way its plan draws it —
   * which is what a SALES walkthrough wants, because a buyer shown an empty
   * shell cannot tell whether a 6-seat dining table fits, and that is the
   * question they came to ask.
   *
   * Either way the furnish panel still swaps and still clears; this only
   * decides what is standing there before anybody touches it.
   */
  defaultVariant?: string
}

export interface FurnitureProps {
  variant: VariantDef
  /** The variant's size in METRES, already converted. Draw inside this box. */
  size: [number, number, number]
  quality: QualityTier
}

export type FurnitureRenderer = ComponentType<FurnitureProps>

export interface PlacementConfig {
  anchors: AnchorDef[]
  /** Procedural furniture, keyed by `VariantDef.model`. */
  renderers: Record<string, FurnitureRenderer>
}
