/**
 * The screen before an attempt.
 *
 * In Test mode this is also where the trainee's name and roll number are
 * captured — they go on the printed sheet, and a sheet without them is no use
 * to anyone filing it.
 */

import { useState } from 'react'
import { useModuleConfig } from '../registry'
import { useT } from '../i18n/I18nProvider'
import { useAppStore } from '../state/appStore'
import { useSessionStore } from '../state/sessionStore'
import { checkLicence } from '../state/licence'
import { loadAttempts } from '../scoring/attempts'
import { TopBar } from '../ui/TopBar'
import { Button } from '../ui/controls'

export function BriefingScreen() {
  const t = useT()
  const config = useModuleConfig()
  const mode = useAppStore((s) => s.mode)
  const trainee = useSessionStore((s) => s.trainee)
  const setTrainee = useSessionStore((s) => s.setTrainee)
  const begin = useSessionStore((s) => s.begin)

  const isTest = mode === 'test'
  const ready = !isTest || (trainee.name.trim() !== '' && trainee.roll.trim() !== '')

  const best = isTest
    ? loadAttempts(config.id).reduce<number | null>(
        (top, a) => (top === null || a.breakdown.score > top ? a.breakdown.score : top),
        null,
      )
    : null

  const blurb =
    mode === 'learn' ? t('brief.learn') : mode === 'practice' ? t('brief.practice') : t('brief.test', {
      total: config.scoring.total,
      pass: config.scoring.passMark,
    })

  return (
    <div className="app">
      <TopBar />
      <main className="main">
        <div className="centered">
          <div className="card">
            <h1 className="card__title">{t('brief.title')}</h1>
            <p className="muted" style={{ marginTop: 0 }}>
              {t('brief.steps', { count: config.procedure.steps.length })}
            </p>
            <p style={{ fontSize: 16 }}>{blurb}</p>

            {isTest && (
              <>
                <h2 className="panel__title" style={{ marginTop: 20 }}>
                  {t('brief.trainee')}
                </h2>
                <div className="row" style={{ alignItems: 'flex-start', gap: 14 }}>
                  <label className="field" style={{ flex: '1 1 220px' }}>
                    <span className="field__label">{t('brief.name')}</span>
                    <input
                      className="input"
                      value={trainee.name}
                      placeholder={t('brief.namePlaceholder')}
                      onChange={(e) => setTrainee({ name: e.target.value })}
                    />
                  </label>
                  <label className="field" style={{ flex: '0 1 180px' }}>
                    <span className="field__label">{t('brief.roll')}</span>
                    <input
                      className="input"
                      value={trainee.roll}
                      placeholder={t('brief.rollPlaceholder')}
                      onChange={(e) => setTrainee({ roll: e.target.value })}
                    />
                  </label>
                </div>
                {!ready && <p className="tiny muted">{t('brief.needDetails')}</p>}
                {best !== null && (
                  <p className="tiny muted">
                    {t('brief.previousBest', { score: best, total: config.scoring.total })}
                  </p>
                )}
              </>
            )}

            <div className="row" style={{ marginTop: 18 }}>
              <Button variant="primary" size="xl" disabled={!ready} onClick={() => begin(config)}>
                {t('action.start')}
              </Button>
            </div>

            <QualityPicker />
          </div>
        </div>
      </main>
    </div>
  )
}

/**
 * The graphics tier: Auto lets detection and the frame-rate guard drive it;
 * a manual pick pins it. Lives on the briefing screen because changing tiers
 * mid-attempt reallocates shadow maps and the post chain — better done here.
 */
function QualityPicker() {
  const t = useT()
  const qualityMode = useAppStore((s) => s.qualityMode)
  const quality = useAppStore((s) => s.quality)
  const setQualityMode = useAppStore((s) => s.setQualityMode)
  const studioLicensed = useAppStore((s) => s.studioLicensed)

  const options = ['auto', 'low', 'medium', 'high'] as const

  return (
    <div style={{ marginTop: 16 }}>
      <span className="field__label">{t('quality.label')}</span>
      <div className="row" style={{ gap: 6, marginTop: 4 }}>
        {options.map((option) => (
          <Button
            key={option}
            size="sm"
            active={qualityMode === option}
            onClick={() => setQualityMode(option)}
          >
            {t(`quality.${option}`)}
            {option === 'auto' && qualityMode === 'auto' ? ` · ${t(`quality.${quality}`)}` : ''}
          </Button>
        ))}
        {studioLicensed ? (
          <Button size="sm" active={qualityMode === 'studio'} onClick={() => setQualityMode('studio')}>
            {t('quality.studio')}
          </Button>
        ) : (
          <StudioUnlock />
        )}
      </div>
    </div>
  )
}

/**
 * The licence gate in the picker: enter a key, get STUDIO. A failed check
 * distinguishes "not a key" from "could not reach the licence service" —
 * offline is not the same as unlicensed, and the message must not pretend
 * it is. LITE/MEDIUM/HIGH never touch the network at all.
 */
function StudioUnlock() {
  const t = useT()
  const setStudioLicensed = useAppStore((s) => s.setStudioLicensed)
  const setQualityMode = useAppStore((s) => s.setQualityMode)
  const [open, setOpen] = useState(false)
  const [key, setKey] = useState('')
  const [state, setState] = useState<'idle' | 'checking' | 'invalid' | 'offline'>('idle')

  const apply = async () => {
    setState('checking')
    const result = await checkLicence(key)
    if (result.ok) {
      setStudioLicensed(true)
      setQualityMode('studio')
      return
    }
    setState(result.reason ?? 'invalid')
  }

  if (!open) {
    return (
      <Button size="sm" onClick={() => setOpen(true)}>
        {t('quality.studio')} 🔒
      </Button>
    )
  }

  return (
    <span className="row" style={{ gap: 4 }}>
      <input
        className="field__input"
        style={{ width: 150, fontFamily: 'monospace' }}
        placeholder={t('licence.enter')}
        aria-label={t('licence.enter')}
        value={key}
        onChange={(e) => {
          setKey(e.target.value)
          setState('idle')
        }}
      />
      <Button size="sm" onClick={() => void apply()} disabled={state === 'checking'}>
        {t('licence.apply')}
      </Button>
      {state === 'invalid' && <span className="field__label">{t('licence.invalid')}</span>}
      {state === 'offline' && <span className="field__label">{t('licence.offline')}</span>}
    </span>
  )
}
