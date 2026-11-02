/**
 * INFO CARDS — what a thing is, in words, when you point at it.
 *
 * The engine knows how to show a card and how to build one for a room, which
 * it can do because rooms are engine data. It knows nothing about what a sofa
 * is: a module (or Phase 4's placement system) hands it a card and the engine
 * renders it.
 *
 * Every string is a LOCALE KEY, including the units. "12'0" × 12'0"" looks
 * like it needs no translation until Telugu wants "చ.అడుగులు" for square feet
 * and its own thin space around the ×. So numbers are numbers here and the
 * bundle owns the punctuation.
 *
 * Pure — no React, no THREE — so the formatting is testable on its own.
 */

import type { BuiltRoom } from '../architecture/build'
import { FT } from '../architecture/build'

/** One row of a card: a label on the left, a formatted value on the right. */
export interface InfoLine {
  labelKey: string
  valueKey: string
  params?: Record<string, string | number>
}

export interface InfoCard {
  titleKey: string
  /** Optional second line under the title — a category, a variant name. */
  subtitleKey?: string
  lines: InfoLine[]
}

type Translate = (key: string, vars?: Record<string, string | number>) => string

/**
 * Feet as a plan reads them: 12', 5'2". Rounded to the nearest inch, and a
 * value that lands on 12 inches carries into the next foot rather than
 * printing 5'12".
 */
export function formatFeet(t: Translate, feet: number): string {
  let whole = Math.floor(feet + 1e-9)
  let inches = Math.round((feet - whole) * 12)
  if (inches === 12) {
    whole += 1
    inches = 0
  }
  return inches === 0
    ? t('info.feet', { ft: whole })
    : t('info.feetInches', { ft: whole, in: inches })
}

/** The card for a room, built from the architecture the module already declared. */
export function roomCard(room: BuiltRoom, t: Translate): InfoCard {
  const lines: InfoLine[] = []
  if (room.dimsFt) {
    lines.push({
      labelKey: 'info.dimensions',
      valueKey: 'info.dims',
      params: { w: formatFeet(t, room.dimsFt[0]), d: formatFeet(t, room.dimsFt[1]) },
    })
  }
  lines.push({
    labelKey: 'info.areaLabel',
    valueKey: 'info.area',
    params: { area: Math.round(room.areaSqFt) },
  })
  return { titleKey: room.nameKey, lines }
}

/**
 * A card for anything with a size: placed furniture, fittings. Phase 4 feeds
 * this; it lives here so the one place that formats feet is this file.
 */
export function itemCard(
  t: Translate,
  titleKey: string,
  subtitleKey: string | undefined,
  widthM?: number,
): InfoCard {
  const lines: InfoLine[] = []
  if (widthM !== undefined) {
    lines.push({
      labelKey: 'info.width',
      valueKey: 'info.dimsSingle',
      params: { v: formatFeet(t, widthM / FT) },
    })
  }
  return { titleKey, ...(subtitleKey ? { subtitleKey } : {}), lines }
}
