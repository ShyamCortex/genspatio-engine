/**
 * The printable score sheet.
 *
 * Hidden on screen, shown by @media print. Training officers file paper, so
 * this has to come out of an ordinary browser print dialog as one clean A4 page
 * with somewhere for both parties to sign.
 */

import type { ModuleConfig } from '../types/module'
import type { StoredAttempt } from '../scoring/attempts'
import { useT } from '../i18n/I18nProvider'
import type { Translate } from '../i18n/I18nProvider'
import { useAppStore } from '../state/appStore'

const formatTime = (seconds: number): string => {
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

const formatDate = (iso: string, t: Translate): string => {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return t('result.notReached')
  return d.toLocaleString()
}

interface ScoreSheetProps {
  config: ModuleConfig
  attempt: StoredAttempt
}

export function ScoreSheet({ config, attempt }: ScoreSheetProps) {
  const t = useT()
  const mode = useAppStore((s) => s.mode)
  const { breakdown } = attempt

  return (
    <div className="print-only sheet">
      <div className="sheet__head">
        <div className="sheet__institute">{t(config.instituteLineKey)}</div>
        <div className="sheet__module">{t('sheet.title')}</div>
      </div>

      <div className="sheet__meta">
        <div>
          <b>{t('sheet.module')}</b> {t(config.titleKey)}
        </div>
        <div>
          <b>{t('sheet.date')}</b> {formatDate(attempt.at, t)}
        </div>
        <div>
          <b>{t('sheet.trainee')}</b> {attempt.trainee.name || '—'}
        </div>
        <div>
          <b>{t('sheet.roll')}</b> {attempt.trainee.roll || '—'}
        </div>
        <div>
          <b>{t('sheet.duration')}</b> {formatTime(attempt.durationSec)}
        </div>
        <div>
          <b>{t('sheet.mode')}</b> {t(`mode.${mode}`)}
        </div>
      </div>

      <div className="sheet__score">
        <span className="sheet__score-value">
          {breakdown.score} / {config.scoring.total}
        </span>
        <span className="sheet__stamp">
          {breakdown.failedAttempt
            ? t('result.failedAttempt')
            : breakdown.passed
              ? t('result.pass')
              : t('result.fail')}
        </span>
        <span>
          {t('result.procedure')} {breakdown.procedureEarned}/{breakdown.procedureMax} ·{' '}
          {t('result.quiz')} {breakdown.quizEarned}/{breakdown.quizMax} · {t('result.hints')} −
          {breakdown.hintDeduction} · {t('result.penalties')} −{breakdown.violationDeduction}
        </span>
      </div>

      <h3>{t('sheet.stepTable')}</h3>
      <table>
        <thead>
          <tr>
            <th style={{ width: '8%' }}>#</th>
            <th>{t('result.step')}</th>
            <th style={{ width: '18%' }}>{t('result.status')}</th>
            <th style={{ width: '14%' }}>{t('result.violations')}</th>
          </tr>
        </thead>
        <tbody>
          {config.procedure.steps.map((step, i) => {
            const result = attempt.stepResults[i]
            return (
              <tr key={step.id}>
                <td>{i + 1}</td>
                <td>{t(step.titleKey)}</td>
                <td>
                  {result?.completed
                    ? t('result.done')
                    : result?.skipped
                      ? t('result.skipped')
                      : t('result.notReached')}
                </td>
                <td>{result?.violations ?? 0}</td>
              </tr>
            )
          })}
        </tbody>
      </table>

      <h3>{t('sheet.violationTable')}</h3>
      {attempt.violations.length === 0 ? (
        <p>{t('result.noViolations')}</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th style={{ width: '8%' }}>#</th>
              <th style={{ width: '30%' }}>{t('result.violations')}</th>
              <th>{t('result.breakdown')}</th>
            </tr>
          </thead>
          <tbody>
            {attempt.violations.map((violation, i) => {
              const rule = config.procedure.rules.find((r) => r.id === violation.ruleId)
              if (!rule) return null
              return (
                <tr key={`${violation.ruleId}-${i}`}>
                  <td>{violation.stepIndex + 1}</td>
                  <td>{t(rule.titleKey)}</td>
                  <td>{t(rule.explanationKey)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}

      {config.quiz.length > 0 && (
        <>
          <h3>{t('sheet.quizTable')}</h3>
          <table>
            <thead>
              <tr>
                <th>{t('quiz.title')}</th>
                <th style={{ width: '18%' }}>{t('sheet.correct')}</th>
              </tr>
            </thead>
            <tbody>
              {config.quiz.map((question) => {
                const chosen = attempt.quiz.answers[question.id]
                const option = question.options.find((o) => o.id === chosen)
                return (
                  <tr key={question.id}>
                    <td>{t(question.promptKey)}</td>
                    <td>{option?.correct ? '✓' : '✗'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </>
      )}

      <div className="sheet__signatures">
        <div className="sheet__sign">{t('sheet.signTrainee')}</div>
        <div className="sheet__sign">{t('sheet.signInstructor')}</div>
      </div>

      <p className="sheet__note">{t('sheet.note')}</p>
    </div>
  )
}
