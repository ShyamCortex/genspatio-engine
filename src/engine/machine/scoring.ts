/**
 * Turning an attempt into a mark out of 100.
 *
 * Kept pure and separate from the machine so a training officer can be shown
 * exactly where every mark went — the breakdown is what gets printed, not just
 * the total.
 */

import type { ModuleConfig } from '../types/module'
import { totalStepPoints } from '../types/module'
import type { ProcedureState } from './procedure'

export interface QuizResult {
  correct: number
  total: number
  /** questionId -> chosen option id */
  answers: Record<string, string>
}

export interface ScoreBreakdown {
  /** Marks earned for steps completed, before deductions. */
  procedureEarned: number
  procedureMax: number
  quizEarned: number
  quizMax: number
  hintDeduction: number
  violationDeduction: number
  /** Before clamping, so the sheet can show a deep negative honestly as 0. */
  raw: number
  score: number
  passed: boolean
  failedAttempt: boolean
  stepsCompleted: number
  stepsTotal: number
}

export function scoreAttempt(
  config: ModuleConfig,
  state: ProcedureState,
  quiz: QuizResult | null,
): ScoreBreakdown {
  const scoring = config.scoring
  const stepsTotal = config.procedure.steps.length
  const maxStepPoints = totalStepPoints(config)

  const earnedStepPoints = config.procedure.steps.reduce(
    (sum, step, i) => (state.stepResults[i]?.completed ? sum + step.points : sum),
    0,
  )
  const stepsCompleted = state.stepResults.filter((r) => r.completed).length

  const procedureEarned =
    maxStepPoints > 0 ? (earnedStepPoints / maxStepPoints) * scoring.procedureWeight : 0

  const quizEarned =
    quiz && quiz.total > 0 ? (quiz.correct / quiz.total) * scoring.quizWeight : 0

  const hintDeduction = state.hintsUsed * scoring.hintPenalty
  const violationDeduction = state.violations.reduce((sum, v) => sum + v.penalty, 0)

  const raw = procedureEarned + quizEarned - hintDeduction - violationDeduction
  const failedAttempt = state.status === 'failed'

  const score =
    failedAttempt && scoring.failedAttemptScore === 'zero'
      ? 0
      : Math.max(0, Math.min(scoring.total, Math.round(raw)))

  return {
    procedureEarned: round1(procedureEarned),
    procedureMax: scoring.procedureWeight,
    quizEarned: round1(quizEarned),
    quizMax: scoring.quizWeight,
    hintDeduction: round1(hintDeduction),
    violationDeduction: round1(violationDeduction),
    raw: round1(raw),
    score,
    // A failed attempt never passes, however many marks it accumulated.
    passed: !failedAttempt && score >= scoring.passMark,
    failedAttempt,
    stepsCompleted,
    stepsTotal,
  }
}

const round1 = (n: number): number => Math.round(n * 10) / 10
