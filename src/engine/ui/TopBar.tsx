/**
 * The persistent top bar: title, the three modes, the projector toggle,
 * language and sound.
 *
 * Language sits here rather than in a settings screen because the requirement is
 * that it is reachable from every screen without a reload — and because in a
 * real classroom it gets pressed mid-sentence.
 */

import { useEffect } from 'react'
import type { ReactNode } from 'react'
import type { AppMode } from '../state/appStore'
import { useAppStore } from '../state/appStore'
import { isFullscreen, onFullscreenChange } from './fullscreen'
import { toggleProjectorView } from './projector'
import { useModuleConfig } from '../registry'
import { useT } from '../i18n/I18nProvider'
import { LOCALES, resolveFeatures } from '../types/module'
import { IconButton, Segmented } from './controls'
import {
  ExpandIcon,
  MotionOffIcon,
  MotionOnIcon,
  SoundOffIcon,
  SoundOnIcon,
} from './icons'

export function TopBar({ children }: { children?: ReactNode }) {
  const t = useT()
  const config = useModuleConfig()
  const mode = useAppStore((s) => s.mode)
  const setMode = useAppStore((s) => s.setMode)
  const muted = useAppStore((s) => s.muted)
  const toggleMute = useAppStore((s) => s.toggleMute)
  const teachView = useAppStore((s) => s.teachView)
  const setTeachView = useAppStore((s) => s.setTeachView)
  const cameraMotion = useAppStore((s) => s.cameraMotion)
  const toggleCameraMotion = useAppStore((s) => s.toggleCameraMotion)

  // Esc and F11 leave fullscreen without going near our button, so the browser
  // gets to be the source of truth rather than the store.
  useEffect(
    () =>
      onFullscreenChange(() => {
        if (!isFullscreen() && useAppStore.getState().teachView) setTeachView(false)
      }),
    [setTeachView],
  )

  return (
    <header className="topbar no-print">
      <div className="topbar__brand">
        <span className="topbar__title">{t(config.titleKey)}</span>
        <span className="topbar__subtitle">{t(config.subtitleKey)}</span>
      </div>

      {resolveFeatures(config).modes && (
        <Segmented<AppMode>
          ariaLabel={t('mode.learn')}
          value={mode}
          onChange={setMode}
          options={[
            { value: 'learn', label: t('mode.learn'), title: t('mode.learn.hint') },
            { value: 'practice', label: t('mode.practice'), title: t('mode.practice.hint') },
            { value: 'test', label: t('mode.test'), title: t('mode.test.hint') },
          ]}
        />
      )}

      <div className="topbar__spacer" />

      <div className="topbar__group">
        {children}
        <IconButton
          label={teachView ? t('action.teachOff') : t('action.teachOn')}
          onClick={toggleProjectorView}
          active={teachView}
        >
          <ExpandIcon />
        </IconButton>
        <LanguageToggle />
        <IconButton
          label={cameraMotion ? t('action.motionOff') : t('action.motionOn')}
          onClick={toggleCameraMotion}
          active={!cameraMotion}
        >
          {cameraMotion ? <MotionOnIcon /> : <MotionOffIcon />}
        </IconButton>
        <IconButton
          label={muted ? t('action.unmute') : t('action.mute')}
          onClick={toggleMute}
          silent
        >
          {muted ? <SoundOffIcon /> : <SoundOnIcon />}
        </IconButton>
        <VolumeSlider disabled={muted} />
      </div>
    </header>
  )
}

/** Master volume, next to mute where a teacher looks for sound. */
function VolumeSlider({ disabled }: { disabled?: boolean }) {
  const t = useT()
  const volume = useAppStore((s) => s.volume)
  const setVolume = useAppStore((s) => s.setVolume)

  return (
    <input
      type="range"
      className="topbar__volume"
      style={{ width: 72 }}
      min={0}
      max={1}
      step={0.05}
      value={volume}
      disabled={disabled}
      aria-label={t('action.volume')}
      title={t('action.volume')}
      onChange={(e) => setVolume(Number(e.target.value))}
    />
  )
}

export function LanguageToggle({ large }: { large?: boolean }) {
  const t = useT()
  const locale = useAppStore((s) => s.locale)
  const setLocale = useAppStore((s) => s.setLocale)

  return (
    <Segmented
      ariaLabel={t('lang.label')}
      value={locale}
      large={large}
      onChange={setLocale}
      options={LOCALES.map((code) => ({ value: code, label: t(`lang.${code}`) }))}
    />
  )
}
