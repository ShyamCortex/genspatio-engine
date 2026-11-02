/**
 * Tutor mode — the guided demonstration.
 *
 * Press it and the app takes over: the camera is released into Free Look,
 * flies to whatever is being talked about, narrates the reasoning in English,
 * and performs each action itself through the ordinary dispatch path — the
 * tour cannot do anything a trainee could not, and the moment it stops, the
 * camera and the controls are theirs.
 *
 * The tour itself is DATA: config.tour, an array of shots the module authors.
 * The engine is only the projector. It plays the array once, top to bottom,
 * and every await checks a cancellation token, so Stop is always one frame
 * away. A module without a tour simply has no Tutor button.
 */

import { create } from 'zustand'
import type { ModuleConfig, NarrationLine, NarrationParam, TourShot } from '../types/module'
import { makeTranslate } from '../i18n/I18nProvider'
import type { Translate } from '../i18n/I18nProvider'
import { appState } from '../state/appStore'
import { sessionState } from '../state/sessionStore'
import { director, flyTo, releaseCamera } from '../scene/cameraDirector'
import { cancelSpeech, primeVoices, speak, wait } from './speech'

/** Narration is English-only for now, whatever the interface is set to. */
const NARRATION_LOCALE = 'en' as const

const FLY_MS = 1150
const BEAT_MS = 420

interface TutorState {
  running: boolean
  /** The line currently being spoken, shown as a caption. */
  caption: string | null
  /** Which step the tour is on, for the progress readout. */
  stepIndex: number
  /** What the current shot is calling out, for the scene to highlight. */
  focusMeshId: string | null
  highlight: 'outline' | 'isolate' | 'none'

  start: (config: ModuleConfig) => void
  stop: () => void
}

let token = 0

export const useTutorStore = create<TutorState>((set, get) => ({
  running: false,
  caption: null,
  stepIndex: 0,
  focusMeshId: null,
  highlight: 'none',

  start: (config) => {
    if (get().running) return
    if (!config.tour || config.tour.length === 0) return
    const run = ++token
    const cancelled = () => token !== run

    primeVoices()
    // A tour cannot drive a frozen scene.
    appState().setFrozen(false)
    // Always demonstrate the whole procedure, not the tail of whatever the
    // trainee had half-finished.
    sessionState().begin(config)

    set({ running: true, caption: null, stepIndex: 0, focusMeshId: null, highlight: 'none' })
    void play(config, config.tour, cancelled, set).finally(() => {
      if (token !== run) return
      releaseCamera()
      set({ running: false, caption: null, focusMeshId: null, highlight: 'none' })
    })
  },

  stop: () => {
    token++
    cancelSpeech()
    releaseCamera()
    set({ running: false, caption: null, focusMeshId: null, highlight: 'none' })
  },
}))

// ---------------------------------------------------------------------------

type Setter = (partial: Partial<TutorState>) => void

async function play(
  config: ModuleConfig,
  tour: TourShot[],
  cancelled: () => boolean,
  set: Setter,
): Promise<void> {
  const t = makeTranslate(config, NARRATION_LOCALE)
  const muted = () => appState().muted

  for (const shot of tour) {
    if (cancelled()) return

    if (shot.stepIndex !== undefined) set({ stepIndex: shot.stepIndex })
    set({ focusMeshId: shot.focusMeshId ?? null, highlight: shot.highlight ?? 'none' })

    if (shot.cameraTo) {
      // Wait for the first frame of Free Look, or the flight starts from origin.
      for (let i = 0; i < 60 && !director.ready && !cancelled(); i++) {
        await wait(16, cancelled)
      }
      if (cancelled()) return
      flyTo(shot.cameraTo.position, shot.cameraTo.target, shot.durationMs ?? FLY_MS, {
        from: shot.cameraFrom,
        easing: shot.easing,
      })
    }

    const line = narrationText(t, shot)
    if (line) {
      set({ caption: line })
      await speak(line, { isCancelled: cancelled, muted: muted() })
      if (cancelled()) return
    }

    if (shot.ghostAction) {
      // Through the ordinary dispatch path — nothing a trainee could not do.
      // fromTick lets a ghost complete a continuous action: the tour narrates
      // the hold or the sweep, it cannot physically perform one.
      sessionState().dispatchPoint(config, shot.ghostAction, { fromTick: true })
    }

    const hold = shot.holdMs ?? (shot.ghostAction ? BEAT_MS : 0)
    if (hold > 0) await wait(hold, cancelled)
  }

  releaseCamera()
}

/** Resolve a shot's narration lines into the one utterance that is spoken. */
export function narrationText(t: Translate, shot: TourShot): string {
  const lines: NarrationLine[] =
    shot.narration ?? (shot.narrationKey ? [{ key: shot.narrationKey }] : [])

  return lines
    .map((line) => {
      const vars: Record<string, string | number> = {}
      for (const [name, param] of Object.entries(line.params ?? {})) {
        vars[name] = resolveParam(t, param)
      }
      return t(line.key, vars)
    })
    .join('. ')
}

function resolveParam(t: Translate, param: NarrationParam): string | number {
  if (typeof param !== 'object') return param
  const value = t(param.key)
  return param.stripLeadingNumber ? stripLeadingNumber(value) : value
}

/**
 * Step titles are numbered for the UI ("4. Lock it off"), and the narration
 * adds its own "Step 4", so the number is dropped rather than duplicated
 * into "Step 4. 4. Lock it off".
 */
export function stripLeadingNumber(title: string): string {
  return title.replace(/^\s*\d+\s*[.)]\s*/, '')
}

export const tutorState = () => useTutorStore.getState()
