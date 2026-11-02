import { useCallback, useEffect } from 'react'
import type { ModuleConfig } from '@engine/types/module'
import { resolveFeatures } from '@engine/types/module'
import { ModuleProvider, setActiveModule } from '@engine/registry'
import { I18nProvider, useT } from '@engine/i18n/I18nProvider'
import { ThemeRoot } from '@engine/ui/ThemeRoot'
import { useAppStore } from '@engine/state/appStore'
import { useSessionStore } from '@engine/state/sessionStore'
import { useKeyboard } from '@engine/interaction/useKeyboard'
import { BriefingScreen } from '@engine/screens/BriefingScreen'
import { RunScreen } from '@engine/screens/RunScreen'
import { QuizScreen } from '@engine/screens/QuizScreen'
import { ResultsScreen } from '@engine/screens/ResultsScreen'
import { primeAudio } from '@engine/audio/sfx'
import { primeMixer } from '@engine/audio/mixer'
import { resetOrbit } from '@engine/scene/cameraRig'

export function App({ module }: { module: ModuleConfig }) {
  setActiveModule(module)

  return (
    <ModuleProvider value={module}>
      <I18nProvider>
        <ThemeRoot>
          <Shell module={module} />
        </ThemeRoot>
      </I18nProvider>
    </ModuleProvider>
  )
}

function Shell({ module }: { module: ModuleConfig }) {
  const t = useT()
  const phase = useSessionStore((s) => s.phase)
  const mode = useAppStore((s) => s.mode)
  const locale = useAppStore((s) => s.locale)
  const backToBriefing = useSessionStore((s) => s.backToBriefing)
  const restart = useSessionStore((s) => s.restart)
  const begin = useSessionStore((s) => s.begin)
  const features = resolveFeatures(module)

  /**
   * The tab's name is the module's own, in the active language — so each
   * per-module export identifies itself in a browser tab, a bookmark and a
   * shared link, and switching language renames it too. index.html carries
   * only a neutral placeholder for the moment before this runs.
   */
  useEffect(() => {
    document.title = `${t(module.titleKey)} — ${t(module.subtitleKey)}`
    document.documentElement.lang = locale
  }, [t, module, locale])

  // Switching mode starts over: a Practice attempt half-finished is not a Test
  // attempt, and carrying one into the other would put nonsense on a score sheet.
  // A module with no mode switch has nothing to switch, and must not be thrown
  // back to a briefing card it does not have.
  useEffect(() => {
    if (!features.modes) return
    backToBriefing()
    resetOrbit()
  }, [mode, backToBriefing, features.modes])

  // No briefing card: open straight into the scene, and go back into it if
  // anything ever lands us on the briefing phase again.
  useEffect(() => {
    if (!features.briefing && phase === 'briefing') begin(module)
  }, [features.briefing, phase, begin, module])

  useKeyboard({ onReset: useCallback(() => restart(module), [restart, module]) })

  // Browsers only allow an AudioContext to start inside a gesture. Both
  // contexts — the synth tones' and the sample mixer's — unlock together.
  useEffect(() => {
    const prime = () => {
      primeAudio()
      primeMixer()
    }
    window.addEventListener('pointerdown', prime, { once: true })
    return () => window.removeEventListener('pointerdown', prime)
  }, [])

  /**
   * Dev-only bridge, so the procedure can be driven from the console without a
   * pointer — useful for walking a scenario end to end while checking the UI.
   * Stripped from the production build by the `import.meta.env.DEV` guard.
   */
  useEffect(() => {
    if (!import.meta.env.DEV) return
    const handle = window as unknown as Record<string, unknown>
    handle.__loto = {
      module,
      session: useSessionStore,
      app: useAppStore,
      go: (pointId: string) => useSessionStore.getState().dispatchPoint(module, pointId),
    }
    return () => {
      delete handle.__loto
    }
  }, [module])

  if (phase === 'briefing') return <BriefingScreen />
  if (phase === 'quiz') return <QuizScreen />
  if (phase === 'results') return <ResultsScreen />
  return <RunScreen />
}
