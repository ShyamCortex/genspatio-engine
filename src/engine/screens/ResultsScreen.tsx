/**
 * The result of an attempt, and the printable sheet that goes with it.
 *
 * Every violation is listed with the explanation, not just the name — a trainee
 * who failed should leave knowing why, and the instructor should have it in
 * writing.
 */

import { useMemo } from 'react'
import { useModuleConfig } from '../registry'
import { useT } from '../i18n/I18nProvider'
import { useAppStore } from '../state/appStore'
import { useSessionStore } from '../state/sessionStore'
import { scoreAttempt } from '../machine/scoring'
import { elapsedSeconds } from '../machine/procedure'
import { loadAttempts } from '../scoring/attempts'
import type { StoredAttempt } from '../scoring/attempts'
import { TopBar } from '../ui/TopBar'
import { Button } from '../ui/controls'
import { ScoreSheet } from '../ui/ScoreSheet'
import { PrintIcon, ResetIcon } from '../ui/icons'

const formatTime = (seconds: number): string => {
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

export function ResultsScreen() {
  const t = useT()
  const config = useModuleConfig()
  const mode = useAppStore((s) => s.mode)
  const procedure = useSessionStore((s) => s.procedure)
  const trainee = useSessionStore((s) => s.trainee)
  const restart = useSessionStore((s) => s.restart)
  const backToBriefing = useSessionStore((s) => s.backToBriefing)
  const quizResult = useSessionStore((s) => s.quizResult)

  const attempt: StoredAttempt | null = useMemo(() => {
    if (!procedure) return null
    const quiz = quizResult(config)
    return {
      at: new Date(procedure.endedAt ?? Date.now()).toISOString(),
      trainee,
      durationSec: elapsedSeconds(procedure, Date.now()),
      breakdown: scoreAttempt(config, procedure, quiz),
      stepResults: procedure.stepResults,
      violations: procedure.violations,
      hintsUsed: procedure.hintsUsed,
      quiz,
    }
  }, [procedure, config, trainee, quizResult])

  const isTest = mode === 'test'
  const history = isTest ? loadAttempts(config.id).slice(1) : []

  if (!procedure || !attempt) return null
  const { breakdown } = attempt

  return (
    <div className="app">
      <TopBar />
      <main className="main">
        <div className="centered">
          <div className="card">
            <h1 className="card__title">{t('result.title')}</h1>

            {/*
              Only a Test attempt gets a mark. Learn and Practice never sit the
              written questions, so a score out of 100 there would be 20 marks
              short by construction and would mean nothing to anyone.
            */}
            {isTest ? (
              <>
                <div className="score">
                  <span className="score__value">
                    {t('result.scored', { score: breakdown.score, total: config.scoring.total })}
                  </span>
                  <span className={`stamp ${breakdown.passed ? 'stamp--pass' : 'stamp--fail'}`}>
                    {breakdown.failedAttempt
                      ? t('result.failedAttempt')
                      : breakdown.passed
                        ? t('result.pass')
                        : t('result.fail')}
                  </span>
                </div>
                <p className="tiny muted">
                  {t('result.time')}: {formatTime(attempt.durationSec)} · {t('result.procedure')}{' '}
                  {breakdown.procedureEarned}/{breakdown.procedureMax} · {t('result.quiz')}{' '}
                  {breakdown.quizEarned}/{breakdown.quizMax} · {t('result.hints')} −
                  {breakdown.hintDeduction} · {t('result.penalties')} −
                  {breakdown.violationDeduction}
                </p>
              </>
            ) : (
              <p className="tiny muted">
                {t('result.time')}: {formatTime(attempt.durationSec)} · {t('result.steps')}{' '}
                {breakdown.stepsCompleted}/{breakdown.stepsTotal}
              </p>
            )}

            <h2 className="panel__title" style={{ marginTop: 18 }}>
              {t('result.steps')}
            </h2>
            <table className="sheet-table">
              <thead>
                <tr>
                  <th style={{ width: 34 }}>#</th>
                  <th>{t('result.step')}</th>
                  <th style={{ width: 110 }}>{t('result.status')}</th>
                </tr>
              </thead>
              <tbody>
                {config.procedure.steps.map((step, i) => {
                  const result = procedure.stepResults[i]
                  const label = result.completed
                    ? t('result.done')
                    : result.skipped
                      ? t('result.skipped')
                      : t('result.notReached')
                  const tone = result.completed ? 'ok' : result.skipped ? 'skip' : 'no'
                  return (
                    <tr key={step.id}>
                      <td>{i + 1}</td>
                      <td>{t(step.titleKey)}</td>
                      <td>
                        <span className={`tag tag--${tone}`}>{label}</span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>

            <h2 className="panel__title">{t('result.violations')}</h2>
            {procedure.violations.length === 0 ? (
              <div className="feedback feedback--good">{t('result.noViolations')}</div>
            ) : (
              procedure.violations.map((violation, i) => {
                const rule = config.procedure.rules.find((r) => r.id === violation.ruleId)
                if (!rule) return null
                return (
                  <div
                    key={`${violation.ruleId}-${i}`}
                    className={`feedback ${violation.severity === 'warn' ? 'feedback--hint' : 'feedback--bad'}`}
                  >
                    <strong>{t(rule.titleKey)}</strong>
                    <br />
                    {t(rule.explanationKey)}
                  </div>
                )
              })
            )}

            {isTest && (
              <>
                <h2 className="panel__title" style={{ marginTop: 16 }}>
                  {t('result.history')}
                </h2>
                {history.length === 0 ? (
                  <p className="tiny muted">{t('result.noHistory')}</p>
                ) : (
                  <table className="sheet-table">
                    <tbody>
                      {history.map((past) => (
                        <tr key={past.at}>
                          <td>{new Date(past.at).toLocaleString()}</td>
                          <td>{past.trainee.name || '—'}</td>
                          <td>
                            {past.breakdown.score} / {config.scoring.total}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                <p className="tiny muted">{t('result.savedHere')}</p>
              </>
            )}

            <div className="row" style={{ marginTop: 18 }}>
              {isTest && (
                <Button variant="primary" onClick={() => window.print()}>
                  <PrintIcon size={18} />
                  {t('action.print')}
                </Button>
              )}
              <Button variant={isTest ? 'default' : 'primary'} onClick={() => restart(config)}>
                <ResetIcon size={18} />
                {t('action.restart')}
              </Button>
              <Button variant="ghost" onClick={backToBriefing}>
                {t('action.back')}
              </Button>
            </div>
          </div>
        </div>
      </main>

      <ScoreSheet config={config} attempt={attempt} />
    </div>
  )
}
