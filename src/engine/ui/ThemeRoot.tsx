/**
 * Writes the active palette onto :root as CSS custom properties, and mirrors the
 * locale onto <html lang> so the Telugu font stack and line-height kick in.
 *
 * Doing it here means no component ever has to know which mode it is rendering
 * in just to pick a colour.
 */

import { useEffect } from 'react'
import type { ReactNode } from 'react'
import { PALETTES, paletteToCssVars } from '../theme/tokens'
import { paletteForView, useAppStore } from '../state/appStore'

export function ThemeRoot({ children }: { children: ReactNode }) {
  const teachView = useAppStore((s) => s.teachView)
  const locale = useAppStore((s) => s.locale)

  useEffect(() => {
    const vars = paletteToCssVars(PALETTES[paletteForView(teachView)])
    const root = document.documentElement
    for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v)
    const meta = document.querySelector('meta[name="theme-color"]')
    if (meta) meta.setAttribute('content', vars['--c-bg'] ?? '#EEF1F3')
  }, [teachView])

  useEffect(() => {
    document.documentElement.setAttribute('lang', locale)
  }, [locale])

  return <>{children}</>
}
