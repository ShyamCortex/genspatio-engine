/**
 * Same shape and weights as LOTO, so score sheets from the two modules read
 * comparably on a training officer's desk.
 */

import type { ScoringConfig } from '@engine/types/module'

export const SCORING: ScoringConfig = {
  total: 100,
  procedureWeight: 80,
  quizWeight: 20,
  hintPenalty: 2,
  penaltyBySeverity: { fail: 25, deduct: 10, warn: 0 },
  failEndsAttempt: true,
  failedAttemptScore: 'computed',
  passMark: 70,
}
