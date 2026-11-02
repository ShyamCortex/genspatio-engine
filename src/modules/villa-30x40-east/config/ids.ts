/**
 * Every id this module uses, in one place, as const objects — so a typo is a
 * compile error rather than a thing that silently never renders.
 */

export const OBJ = {
  plot: 'plot',
  dressing: 'dressing',
} as const

export const STATION = {
  gate: 'gate',
} as const

export const KEY = {
  villa: 'mod.villa',
} as const
