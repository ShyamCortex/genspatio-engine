/**
 * WHERE THE MOVING THINGS ARE. Feet, same site coordinates as everything else.
 *
 * Curtains split by which way they swing, because an ambient `oscillate`
 * element carries one axis: a curtain on an east or west wall pivots about Z,
 * one on a north or south wall about X. Keeping the two in separate lists is
 * what lets both be one instanced mesh and one config line each.
 *
 * Nothing here is rotated per instance, deliberately. The ambient layer applies
 * its rotation in the instance's LOCAL frame, so a panel turned 90 degrees
 * would swing about a different world axis than its neighbours. The panels are
 * oriented by which way their SCALE runs instead, and their local axes stay
 * world axes.
 *
 * Every panel below hangs at a window that architecture.ts actually declares.
 * The toilets get none, which is the difference between dressing a house and
 * scattering cloth.
 */

/** Floor level of the first storey, feet — see plot.ts. */
export const FIRST_LEVEL_FT = 10.5

export const CURTAIN = {
  /** Along the wall. */
  widthFt: 1.5,
  heightFt: 5.5,
  thickFt: 0.09,
  /**
   * Centre height above the storey floor. Every window in this house tops out
   * at 7 ft — the hall's east pair at sill 1.5 plus 5.5, everything else at
   * sill 3 plus 4 — so one number serves them all, and one pivot offset hangs
   * them all from the rail.
   */
  centreFt: 7 - 5.5 / 2,
}

/** The pivot the ambient element swings a panel about: its top edge. */
export const CURTAIN_PIVOT: [number, number, number] = [0, (CURTAIN.heightFt / 2) * 0.3048, 0]

/**
 * Panels on EAST and WEST walls: thin along X, running along Z, swinging
 * about Z. [x, z, levelFt].
 */
export const CURTAINS_X: Array<[number, number, number]> = [
  // Hall, east — the money window, either side of a 4 ft opening onto the
  // garden and the road.
  [30.35, 8.8, 0],
  [30.35, 12.0, 0],
  // Kitchen, east.
  [30.35, 18.4, 0],
  [30.35, 21.6, 0],
  // Bed room 1, west.
  [3.65, 15.22, 0],
  [3.65, 18.42, 0],
  // Bed room 2, west.
  [3.65, 15.22, FIRST_LEVEL_FT],
  [3.65, 18.42, FIRST_LEVEL_FT],
]

/** Panels on NORTH and SOUTH walls: thin along Z, running along X, about X. */
export const CURTAINS_Z: Array<[number, number, number]> = [
  // Hall, north.
  [11.2, 3.15, 0],
  [14.4, 3.15, 0],
  // Bed room 1, south.
  [11.9, 26.85, 0],
  [15.1, 26.85, 0],
  // Bed room 2, south.
  [11.9, 26.85, FIRST_LEVEL_FT],
  [15.1, 26.85, FIRST_LEVEL_FT],
]

/** Ceiling fans: [x, z, levelFt]. Off by default; the hall one is switchable. */
export const FANS: Array<[number, number, number]> = [
  [21, 10, 0], // hall, over the living zone
  [9.5, 21, 0], // bed 1, clear of the bed
  [9.5, 21, FIRST_LEVEL_FT], // bed 2
]

/** Underside of the slab above, feet: a 10 ft 6 storey less a 6 in slab. */
export const CEILING_FT = 10

/** The point that switches the hall fan on: beside the main door, inside. */
export const FAN_SWITCH: [number, number, number] = [30.3, 3.6, 7.2]

/**
 * PLAN-FIXED DRESSING: the things the sheet draws in a particular place, which
 * nobody chooses and nobody moves.
 *
 * These are deliberately NOT placement anchors. An anchor is an offer — stand
 * in the room, pick a sofa — and offering someone a choice of pot plant in the
 * corner of a hall is noise. The plan puts them there; they are there.
 */

/** Potted plants: [x, z, levelFt, scale]. Hall corners and a bedroom. */
export const POTS: Array<[number, number, number, number]> = [
  [29.7, 4.6, 0, 1], // hall, north-east corner by the console
  [29.7, 16.4, 0, 0.85], // hall, by the east window at the dining end
  [4.4, 16.4, 0, 0.8], // bed room 1, in the corner off the west window
]

/**
 * Terrace planter boxes, on the parapet's inside face at the corners, as the
 * plan draws them: [x, z, lengthFt, alongX].
 */
export const PLANTERS: Array<[number, number, number, boolean]> = [
  [5.5, 3.9, 4, true], // north-west, along the north parapet
  [28.5, 3.9, 4, true], // north-east
  [29.6, 8, 4, false], // east parapet, running south
  [29.6, 15, 3.5, false],
]

/**
 * THE SIT-OUT SCREEN: a run of vertical battens across the front-south edge of
 * the first floor, standing on the parapet and carrying a pergola head. It is
 * the one thing on the sheet that Phase 1 could not draw as walls and slabs.
 */
export const SITOUT = {
  /** The screen runs along Z = this, between these X. */
  zFt: 27.0,
  x0Ft: 22.6,
  x1Ft: 30.4,
  /** From the parapet top to the pergola. */
  baseFt: 13.5,
  topFt: 18.2,
  battenFt: 0.28,
  spacingFt: 0.95,
}
