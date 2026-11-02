/**
 * THE PLOT, and the coordinate convention everything else in this module is
 * written against. Fixing it here once is what lets the wall list be plain
 * numbers off the plan.
 *
 *   +X is EAST     (towards the road)      0 .. 40 ft
 *   +Z is SOUTH                            0 .. 30 ft
 *   +Y is UP
 *   origin (0, 0) is the plot's NORTH-WEST corner, at ground level.
 *
 * THE SHEET IS NOT DRAWN NORTH-UP. `30X40-EAST.pdf` is drawn with WEST at the
 * top of the page, NORTH to the right, EAST (the road) at the bottom. Every
 * number below is a TRUE COMPASS position, converted once, here, from the
 * sheet. The compass vector itself is declared as `plotNorth` in
 * architecture.ts so that nothing downstream has to rediscover it.
 *
 * A top-down orthographic camera looking down -Y with its up vector along -Z
 * reproduces a north-up plan, which is what scripts/plan-render.mjs draws —
 * the sheet rotated a quarter turn, not the sheet.
 *
 *   X   0 .. 3      rear (west) setback
 *   X   3 .. 31     built footprint, 28 ft deep
 *   X  31 .. 40     front garden strip, 9 ft deep, then the compound wall
 *   Z   0 .. 2.5    north setback
 *   Z   2.5 .. 27.5 built footprint, 25 ft wide
 *   Z  27.5 .. 30   south setback
 *
 * 28 x 25 = 700 sq ft, which is the BUILT-UP area the sheet prints. Carpet
 * area is ~627: walls take the difference, and no sum of room areas will ever
 * reach 700.
 */

import { ft } from './units'

export const PLOT = {
  /** Plot extent in feet: 40 deep (E-W) by 30 wide (N-S). */
  depthFt: 40,
  widthFt: 30,
  /** The built footprint, feet, as outer faces of the external walls. */
  builtWestFt: 3,
  builtEastFt: 31,
  builtNorthFt: 2.5,
  builtSouthFt: 27.5,
  /** Front garden runs from the built mass to the compound wall at the road. */
  gardenEastFt: 40,
  /**
   * Plinth: how far the finished floor stands above the garden. Three risers
   * of 6 in at the porch, which is what the plan draws outside the main door.
   */
  plinthFt: 1.5,
  /**
   * Floor to floor, feet. ASSUMED — the sheet does not dimension it. 10 ft 6
   * is the number that makes the drawn stair work exactly: 18 risers of 7 in,
   * nine to the half landing and nine off it.
   */
  storeyFt: 10.5,
  /** Floor to ceiling: the storey less the slab it hangs from. */
  clearFt: 10,
} as const

export const PLOT_M = {
  depth: ft(PLOT.depthFt),
  width: ft(PLOT.widthFt),
  builtWest: ft(PLOT.builtWestFt),
  builtEast: ft(PLOT.builtEastFt),
  builtNorth: ft(PLOT.builtNorthFt),
  builtSouth: ft(PLOT.builtSouthFt),
  plinth: ft(PLOT.plinthFt),
  storey: ft(PLOT.storeyFt),
}

/** Level Y of each floor slab, metres. */
export const FLOOR_Y: Record<'ground' | 'first', number> = {
  ground: 0,
  first: PLOT_M.storey,
}
