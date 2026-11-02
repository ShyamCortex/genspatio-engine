/**
 * The written questions, after the practical, in Test mode only.
 *
 * Each one is aimed at the reasoning behind a violation rule — so a trainee who
 * got something wrong with their hands is asked about it in words.
 */

import { useState } from 'react'
import { useModuleConfig } from '../registry'
import { useT } from '../i18n/I18nProvider'
import { useSessionStore } from '../state/sessionStore'
import { TopBar } from '../ui/TopBar'
import { Button } from '../ui/controls'
import { play } from '../audio/sfx'

export function QuizScreen() {
  const t = useT()
  const config = useModuleConfig()
  const index = useSessionStore((s) => s.quizIndex)
  const answers = useSessionStore((s) => s.quizAnswers)
  const answerQuiz = useSessionStore((s) => s.answerQuiz)
  const nextQuiz = useSessionStore((s) => s.nextQuiz)

  const [checked, setChecked] = useState(false)
  const question = config.quiz[index]
  if (!question) return null

  const picked = answers[question.id]
  const pickedOption = question.options.find((o) => o.id === picked)
  const last = index === config.quiz.length - 1

  return (
    <div className="app">
      <TopBar />
      <main className="main">
        <div className="centered">
          <div className="card">
            <span className="step__index">
              {t('quiz.of', { index: index + 1, total: config.quiz.length })}
            </span>
            <h1 className="card__title" style={{ marginTop: 6 }}>
              {t(question.promptKey)}
            </h1>

            <div style={{ marginTop: 14 }}>
              {question.options.map((option) => {
                let className = 'option'
                if (checked && option.correct) className += ' option--right'
                else if (checked && option.id === picked) className += ' option--wrong'
                else if (option.id === picked) className += ' option--picked'
                return (
                  <button
                    key={option.id}
                    type="button"
                    className={className}
                    disabled={checked}
                    onClick={() => {
                      play('click')
                      answerQuiz(question.id, option.id)
                    }}
                  >
                    {t(option.labelKey)}
                  </button>
                )
              })}
            </div>

            {checked && pickedOption && (
              <div className={`feedback ${pickedOption.correct ? 'feedback--good' : 'feedback--bad'}`}>
                {t(pickedOption.feedbackKey)}
              </div>
            )}

            <div className="row">
              {!checked ? (
                <Button
                  variant="primary"
                  disabled={!picked}
                  onClick={() => {
                    setChecked(true)
                    play(pickedOption?.correct ? 'success' : 'error')
                  }}
                >
                  {t('quiz.check')}
                </Button>
              ) : (
                <Button
                  variant="primary"
                  onClick={() => {
                    setChecked(false)
                    nextQuiz(config)
                  }}
                >
                  {last ? t('quiz.finish') : t('quiz.next')}
                </Button>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}
