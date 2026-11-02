/**
 * Feet in, metres out.
 *
 * The plan this module reconstructs is dimensioned in feet and inches, and
 * every argument about whether a door is wide enough will be had in feet. The
 * engine is metric throughout, so the conversion happens exactly once, here,
 * at the point where plan numbers are written down.
 */

/** Metres per foot. Exact by definition since 1959. */
export const FT = 0.3048

/** Feet, and optionally inches, to metres. */
export const ft = (feet: number, inches = 0): number => (feet + inches / 12) * FT

/** A [x, z] pair in feet to metres, for plan coordinates. */
export const ftXZ = (x: number, z: number): [number, number] => [x * FT, z * FT]
