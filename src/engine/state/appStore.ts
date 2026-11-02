/**
 * Session-level state: which mode, what language, whether the instructor has
 * frozen the scene for the class, sound, and render quality.
 *
 * Note that TEACH is not a mode here — it is a view toggle that works on top of
 * all three. An instructor demonstrating in Learn and an instructor watching a
 * trainee sit a Test both want the same oversized, high-contrast projection.
 */

import { create } from 'zustand'
import type { LocaleCode, QualityTier } from '../types/module'
import type { PaletteName } from '../theme/tokens'
import { load, save } from './storage'

export type AppMode = 'learn' | 'practice' | 'test'

/** 'auto' lets detection and the live frame-rate guard drive the tier. */
export type QualityMode = 'auto' | QualityTier

interface AppState {
  mode: AppMode
  locale: LocaleCode
  muted: boolean
  /** Master volume 0..1, over every bed, event sound and synth tone. */
  volume: number
  /** Projection view: fullscreen, oversized, high contrast. */
  teachView: boolean
  /** Holds the simulation still so the instructor can talk over it. */
  frozen: boolean
  /** The tier actually in force this frame. */
  quality: QualityTier
  /** What the user asked for; 'auto' hands control to detection + the guard. */
  qualityMode: QualityMode
  /** Detection's verdict — the ceiling the guard may step back up to.
   *  Never 'studio': the licensed tier is not detectable, only chosen. */
  detectedTier: QualityTier
  /** STUDIO entitlement, persisted with the key that earned it. */
  studioLicensed: boolean
  /** Forced on by the frame-rate guard when the machine is struggling. */
  reducedMotion: boolean
  /**
   * The trainee's own answer on camera movement, independent of the guard.
   *
   * Idle sway is the one effect in this engine that moves the frame while the
   * user is holding still, so it is also the one most likely to bother someone
   * with motion sensitivity. Defaults to whatever the OS was already told.
   */
  cameraMotion: boolean
  /** Bumped to return the camera to the standpoint's default look. */
  viewResetKey: number

  setMode: (mode: AppMode) => void
  setLocale: (locale: LocaleCode) => void
  toggleMute: () => void
  setVolume: (volume: number) => void
  setTeachView: (on: boolean) => void
  toggleTeachView: () => void
  setFrozen: (frozen: boolean) => void
  toggleFrozen: () => void
  /** Guard-internal stepping; the user-facing entry is setQualityMode. */
  setQuality: (quality: QualityTier) => void
  setQualityMode: (mode: QualityMode) => void
  setDetectedTier: (tier: QualityTier) => void
  setStudioLicensed: (licensed: boolean) => void
  setReducedMotion: (v: boolean) => void
  setCameraMotion: (on: boolean) => void
  toggleCameraMotion: () => void
  resetView: () => void
}

export const paletteForView = (teachView: boolean): PaletteName =>
  teachView ? 'projector' : 'workshop'

/**
 * Has the operating system already been told to keep motion down? Respecting
 * this by default means the accessible behaviour needs no discovery — the
 * toggle is there to override it, not to find it.
 */
export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

export const useAppStore = create<AppState>((set, get) => ({
  mode: 'learn',
  locale: load<LocaleCode>('locale', 'en'),
  muted: load<boolean>('muted', false),
  volume: load<number>('volume', 0.8),
  teachView: false,
  frozen: false,
  // Medium until detection reports in (or a saved manual choice overrides).
  // A persisted 'studio' pick without its licence falls back to HIGH — the
  // graceful downgrade, applied even to yesterday's choice.
  ...(() => {
    const saved = load<QualityMode>('qualityMode', 'auto')
    const licensed = load<boolean>('studioLicensed', false)
    const mode: QualityMode = saved === 'studio' && !licensed ? 'high' : saved
    return {
      quality: (mode === 'auto' ? 'medium' : mode) as QualityTier,
      qualityMode: mode,
      studioLicensed: licensed,
    }
  })(),
  detectedTier: 'medium',
  reducedMotion: false,
  cameraMotion: load<boolean>('cameraMotion', !prefersReducedMotion()),
  viewResetKey: 0,

  // Changing mode always thaws: leaving a frozen screen behind would strand
  // the next person with controls that silently do nothing.
  setMode: (mode) => set({ mode, frozen: false }),

  setLocale: (locale) => {
    save('locale', locale)
    set({ locale })
  },

  toggleMute: () => {
    const muted = !get().muted
    save('muted', muted)
    set({ muted })
  },

  setVolume: (volume) => {
    const clamped = Math.min(1, Math.max(0, volume))
    save('volume', clamped)
    set({ volume: clamped })
  },

  setTeachView: (teachView) => set({ teachView, frozen: teachView ? get().frozen : false }),
  toggleTeachView: () => get().setTeachView(!get().teachView),

  setFrozen: (frozen) => set({ frozen }),
  toggleFrozen: () => set({ frozen: !get().frozen }),
  setQuality: (quality) => set({ quality }),

  setQualityMode: (qualityMode) => {
    // The licence gate, enforced at the ONE place tier choices land.
    const mode = qualityMode === 'studio' && !get().studioLicensed ? 'high' : qualityMode
    save('qualityMode', mode)
    set({
      qualityMode: mode,
      quality: mode === 'auto' ? get().detectedTier : mode,
    })
  },

  setStudioLicensed: (studioLicensed) => {
    save('studioLicensed', studioLicensed)
    set({ studioLicensed })
    // Losing the licence while standing on the tier steps politely down.
    if (!studioLicensed && get().qualityMode === 'studio') get().setQualityMode('high')
  },

  setDetectedTier: (detectedTier) => {
    set({ detectedTier })
    if (get().qualityMode === 'auto') set({ quality: detectedTier })
  },

  setReducedMotion: (reducedMotion) => set({ reducedMotion }),

  setCameraMotion: (cameraMotion) => {
    save('cameraMotion', cameraMotion)
    set({ cameraMotion })
  },
  toggleCameraMotion: () => get().setCameraMotion(!get().cameraMotion),

  resetView: () => set({ viewResetKey: get().viewResetKey + 1 }),
}))

export const appState = () => useAppStore.getState()
