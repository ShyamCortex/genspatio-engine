/**
 * Locale parity, run automatically.
 *
 * A missing translation silently falls back to English at runtime, which is
 * exactly the kind of thing nobody notices until it is on a projector in front
 * of a principal. This also enforces the length ceiling on instructions: the
 * trainees reading these are not fluent readers of any of the three languages.
 */

import { describe, expect, it } from 'vitest'
import engineEn from './locales/en.json'
import engineTe from './locales/te.json'
import engineHi from './locales/hi.json'
import moduleEn from '../../modules/loto/locales/en.json'
import moduleTe from '../../modules/loto/locales/te.json'
import moduleHi from '../../modules/loto/locales/hi.json'
import fireEn from '../../modules/fire-response/locales/en.json'
import fireTe from '../../modules/fire-response/locales/te.json'
import fireHi from '../../modules/fire-response/locales/hi.json'
import villaEn from '../../modules/villa-30x40-east/locales/en.json'
import villaTe from '../../modules/villa-30x40-east/locales/te.json'
import villaHi from '../../modules/villa-30x40-east/locales/hi.json'

type Bundle = Record<string, string>

const BUNDLES = [
  { name: 'engine', en: engineEn as Bundle, te: engineTe as Bundle, hi: engineHi as Bundle },
  { name: 'loto', en: moduleEn as Bundle, te: moduleTe as Bundle, hi: moduleHi as Bundle },
  { name: 'fire-response', en: fireEn as Bundle, te: fireTe as Bundle, hi: fireHi as Bundle },
  { name: 'villa', en: villaEn as Bundle, te: villaTe as Bundle, hi: villaHi as Bundle },
]

const placeholders = (value: string): string[] => (value.match(/\{(\w+)\}/g) ?? []).sort()

/**
 * The prose of a string, with its placeholders taken out.
 *
 * "{filled}/{total}" has no words in ANY language — the Latin letters in it
 * are slot names, identical in every bundle. Asking whether the English "has
 * words" has to mean the words a reader sees, or a pure-placeholder string
 * gets held to a translation it cannot have.
 */
const prose = (value: string): string => value.replace(/\{\w+\}/g, ' ')

const SCRIPTS = {
  te: /[ఀ-౿]/,
  hi: /[ऀ-ॿ]/,
}

describe.each(BUNDLES)('$name bundle', ({ en, te, hi }) => {
  const translations = { te, hi }

  it.each(['te', 'hi'] as const)('translates every English key into %s', (code) => {
    const missing = Object.keys(en).filter((key) => !(key in translations[code]))
    expect(missing).toEqual([])
  })

  it.each(['te', 'hi'] as const)('has no orphan key in %s', (code) => {
    const extra = Object.keys(translations[code]).filter((key) => !(key in en))
    expect(extra).toEqual([])
  })

  it('has no blank values in any language', () => {
    for (const bundle of [en, te, hi]) {
      for (const [key, value] of Object.entries(bundle)) {
        expect(value.trim(), key).not.toBe('')
      }
    }
  })

  it.each(['te', 'hi'] as const)('keeps the same placeholders in %s', (code) => {
    for (const key of Object.keys(en)) {
      expect(placeholders(translations[code][key] ?? ''), key).toEqual(placeholders(en[key]))
    }
  })

  it.each(['te', 'hi'] as const)('actually uses %s script where the English has words', (code) => {
    const exempt = new Set([
      // Language names and pure-symbol strings are intentionally left alone.
      'lang.en',
      'lang.te',
      'lang.hi',
      'a11y.hotspot',
      'result.scored',
      // Tutor narration is spoken aloud and is English-only for now: a
      // synthesised Telugu or Hindi voice is rarely installed on a lab machine,
      // and a silent tour is worse than an English one. The caption has to match
      // what is being said, so these stay English in every bundle. The button
      // and the status line around them are translated.
      'tutor.intro',
      'tutor.step',
      'tutor.outro',
    ])
    for (const [key, value] of Object.entries(en)) {
      if (exempt.has(key)) continue
      if (!/[A-Za-z]{4,}/.test(prose(value))) continue
      expect(SCRIPTS[code].test(translations[code][key] ?? ''), `${code}/${key}`).toBe(true)
    }
  })
})

describe('namespacing', () => {
  /**
   * Engine chrome a module is ALLOWED to override in its own bundle — the
   * merge order ({...engine, ...module}) exists for exactly this. Anything
   * else outside the module namespace is still treated as a typo.
   */
  const OVERRIDABLE_ENGINE_KEYS = new Set(['brief.title', 'tutor.outro'])

  const MODULE_NAMESPACES = [
    { name: 'loto', bundle: moduleEn as Bundle, prefix: 'mod.loto.' },
    { name: 'fire-response', bundle: fireEn as Bundle, prefix: 'mod.fire.' },
    { name: 'villa', bundle: villaEn as Bundle, prefix: 'mod.villa.' },
  ]

  it.each(MODULE_NAMESPACES)('puts every $name string under its module id', ({ bundle, prefix }) => {
    for (const key of Object.keys(bundle)) {
      if (OVERRIDABLE_ENGINE_KEYS.has(key)) continue
      expect(key.startsWith(prefix), key).toBe(true)
    }
  })

  it('keeps engine strings free of any module namespace', () => {
    for (const key of Object.keys(engineEn)) {
      expect(key.startsWith('mod.'), key).toBe(false)
    }
  })
})

describe('readability for trainees', () => {
  const MODULES = [
    {
      name: 'loto',
      pattern: /^mod\.loto\.step\..*\.instruction$/,
      bundles: { en: moduleEn as Bundle, te: moduleTe as Bundle, hi: moduleHi as Bundle },
    },
    {
      name: 'fire-response',
      pattern: /^mod\.fire\.step\..*\.i$/,
      bundles: { en: fireEn as Bundle, te: fireTe as Bundle, hi: fireHi as Bundle },
    },
  ]

  describe.each(MODULES)('$name', ({ pattern, bundles }) => {
    it.each(['en', 'te', 'hi'] as const)('keeps %s instructions to one short sentence', (code) => {
      for (const [key, value] of Object.entries(bundles[code])) {
        if (!pattern.test(key)) continue
        expect(value.length, `${code}/${key}`).toBeLessThanOrEqual(110)
        // One sentence: at most one full stop, and it belongs at the end.
        const stops = (value.match(/[.।]/g) ?? []).length
        expect(stops, `${code}/${key}`).toBeLessThanOrEqual(1)
      }
    })
  })
})
