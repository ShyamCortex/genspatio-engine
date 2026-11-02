/**
 * Translation. Engine chrome and module content live in separate bundles and are
 * merged here, so a module ships its own strings and the engine never has to
 * know they exist.
 *
 * Lookup falls back locale -> English -> the key itself, so a missing Telugu
 * string degrades to readable English rather than to a blank button.
 */

import { createContext, useContext, useMemo } from 'react'
import type { ReactNode } from 'react'
import type { LocaleBundle, LocaleCode, ModuleConfig } from '../types/module'
import { useModuleConfig } from '../registry'
import { useAppStore } from '../state/appStore'
import engineEn from './locales/en.json'
import engineTe from './locales/te.json'
import engineHi from './locales/hi.json'

const ENGINE_BUNDLES: Record<LocaleCode, LocaleBundle> = {
  en: engineEn as LocaleBundle,
  te: engineTe as LocaleBundle,
  hi: engineHi as LocaleBundle,
}

export type Translate = (key: string, vars?: Record<string, string | number>) => string

interface I18nValue {
  locale: LocaleCode
  t: Translate
}

const I18nContext = createContext<I18nValue | null>(null)

const interpolate = (template: string, vars?: Record<string, string | number>): string =>
  vars ? template.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? `{${k}}`)) : template

const reported = new Set<string>()

/**
 * A translator for one specific language, independent of what the UI is showing.
 *
 * Exported because Tutor mode narrates in English whatever the interface
 * language is — a synthesised Telugu or Hindi voice is rarely installed on a
 * lab machine, and a silent tour is worse than an English one.
 */
export function makeTranslate(config: ModuleConfig, locale: LocaleCode): Translate {
  const active: LocaleBundle = { ...ENGINE_BUNDLES[locale], ...(config.locales[locale] ?? {}) }
  const fallback: LocaleBundle = { ...ENGINE_BUNDLES.en, ...(config.locales.en ?? {}) }

  return (key, vars) => {
    const hit = active[key] ?? fallback[key]
    if (hit === undefined) {
      if (import.meta.env.DEV && !reported.has(key)) {
        reported.add(key)
        console.warn(`[i18n] missing key: ${key}`)
      }
      return key
    }
    return interpolate(hit, vars)
  }
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const config = useModuleConfig()
  const locale = useAppStore((s) => s.locale)

  const value = useMemo<I18nValue>(
    () => ({ locale, t: makeTranslate(config, locale) }),
    [config, locale],
  )

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export function useI18n(): I18nValue {
  const value = useContext(I18nContext)
  if (!value) throw new Error('useI18n must be used inside <I18nProvider>')
  return value
}

export function useT(): Translate {
  return useI18n().t
}

