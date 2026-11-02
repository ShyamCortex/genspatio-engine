import type { ScoringConfig } from '@engine/types/module'

/**
 * 80 marks for doing the job, 20 for knowing why.
 *
 * A fatal violation ends the attempt but the sheet still prints whatever was
 * earned up to that point, stamped FAILED — a training officer wants to see
 * how far someone got, not just that they stopped.
 */
export const SCORING: ScoringConfig = {
  total: 100,
  procedureWeight: 80,
  quizWeight: 20,
  hintPenalty: 3,
  penaltyBySeverity: {
    fail: 30,
    deduct: 8,
    warn: 2,
  },
  failEndsAttempt: true,
  failedAttemptScore: 'computed',
  passMark: 70,
}
