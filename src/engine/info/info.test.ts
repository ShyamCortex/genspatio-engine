/**
 * Info cards: the formatting, and the promise that every string on one is a
 * locale key rather than a literal.
 */

import { describe, expect, it } from 'vitest'
import { buildArchitecture } from '../architecture/build'
import { formatFeet, itemCard, roomCard } from './info'
import { VILLA_ARCHITECTURE } from '../../modules/villa-30x40-east/config/architecture'
import en from '../i18n/locales/en.json'
import villaEn from '../../modules/villa-30x40-east/locales/en.json'

const BUNDLE: Record<string, string> = { ...en, ...villaEn }

/** The real lookup, so a missing key fails here rather than on a projector. */
const t = (key: string, vars?: Record<string, string | number>): string => {
  const hit = BUNDLE[key]
  if (hit === undefined) throw new Error(`missing locale key: ${key}`)
  return vars ? hit.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k])) : hit
}

describe('formatFeet', () => {
  it('prints whole feet without inches', () => {
    expect(formatFeet(t, 12)).toBe('12′')
  })

  it('prints feet and inches', () => {
    expect(formatFeet(t, 5.5)).toBe('5′6″')
    expect(formatFeet(t, 14.667)).toBe('14′8″')
  })

  it('carries into the next foot instead of printing 5 feet 12 inches', () => {
    expect(formatFeet(t, 5.999)).toBe('6′')
  })
})

describe('roomCard', () => {
  const built = buildArchitecture(VILLA_ARCHITECTURE)
  const room = (id: string) => built.rooms.find((r) => r.id === id)!

  it('names the room and states its size and area', () => {
    const card = roomCard(room('bed1'), t)
    expect(t(card.titleKey)).toBe('Bed Room 1')
    const values = card.lines.map((l) => t(l.valueKey, l.params))
    expect(values).toContain('12′ × 12′')
    expect(values).toContain('144 sq ft')
  })

  it('drops the dimensions row for a room the plan does not dimension', () => {
    const card = roomCard(room('terrace'), t)
    expect(card.lines).toHaveLength(1)
    expect(t(card.lines[0].labelKey)).toBe('Area')
  })

  it('resolves every key on every room, in every module locale', () => {
    for (const r of built.rooms) {
      const card = roomCard(r, t)
      expect(() => t(card.titleKey)).not.toThrow()
      for (const line of card.lines) {
        expect(() => t(line.labelKey)).not.toThrow()
        expect(() => t(line.valueKey, line.params)).not.toThrow()
      }
    }
  })

  it('puts no literal text on a card — only keys', () => {
    const card = roomCard(room('hall'), t)
    // A key, not a sentence: the card must be renderable in Telugu without
    // this file having an opinion about it.
    expect(card.titleKey).toMatch(/^mod\./)
    for (const line of card.lines) {
      expect(line.labelKey).toMatch(/^info\./)
      expect(line.valueKey).toMatch(/^info\./)
    }
  })
})

describe('itemCard', () => {
  it('carries a title, a variant subtitle and a width in feet', () => {
    const card = itemCard(t, 'mod.villa.room.hall', 'mod.villa.room.kitchen', 2.1844)
    expect(card.subtitleKey).toBe('mod.villa.room.kitchen')
    expect(t(card.lines[0].valueKey, card.lines[0].params)).toBe('7′2″')
  })

  it('omits the width row when there is no width to state', () => {
    expect(itemCard(t, 'mod.villa.room.hall', undefined).lines).toHaveLength(0)
  })
})
