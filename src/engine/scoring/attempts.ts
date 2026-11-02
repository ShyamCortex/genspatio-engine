/**
 * Attempt history, on the device only.
 *
 * No account, no server, no export beyond the printed sheet. Twenty attempts is
 * enough for a shared lab machine to hold a morning's batch of trainees without
 * growing without bound.
 */

import { load, remove, save } from '../state/storage'
import type { RecordedViolation, StepResult } from '../machine/procedure'
import type { QuizResult, ScoreBreakdown } from '../machine/scoring'

export interface StoredAttempt {
  at: string
  trainee: { name: string; roll: string }
  durationSec: number
  breakdown: ScoreBreakdown
  stepResults: StepResult[]
  violations: RecordedViolation[]
  hintsUsed: number
  quiz: QuizResult
}

const HISTORY_LIMIT = 20
const key = (moduleId: string) => `attempts.${moduleId}.v1`

export function loadAttempts(moduleId: string): StoredAttempt[] {
  const history = load<StoredAttempt[]>(key(moduleId), [])
  return Array.isArray(history) ? history : []
}

export function saveAttempt(moduleId: string, attempt: StoredAttempt): void {
  save(key(moduleId), [attempt, ...loadAttempts(moduleId)].slice(0, HISTORY_LIMIT))
}

export function clearAttempts(moduleId: string): void {
  remove(key(moduleId))
}

export const latestAttempt = (moduleId: string): StoredAttempt | null =>
  loadAttempts(moduleId)[0] ?? null
