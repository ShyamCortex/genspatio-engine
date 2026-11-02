/**
 * One attempt at the procedure, from the briefing screen to the score sheet.
 *
 * The machine itself is pure and lives in engine/machine/procedure.ts. This is
 * the impure shell around it: it owns the clock, the consequence overlay, the
 * quiz answers and the trainee's name, and it is where the mode's policy gets
 * chosen.
 */

import { create } from 'zustand'
import type { ModuleConfig, Severity } from '../types/module'
import { findPoint, resolveFeatures } from '../types/module'
import type { ProcedureAction } from '../types/world'
import { patchWorld } from '../types/world'
import type { Outcome, ProcedureState } from '../machine/procedure'
import {
  ENFORCE_POLICY,
  LEARN_POLICY,
  applyAction,
  requestHint,
  startExplore,
  startProcedure,
} from '../machine/procedure'
import type { TickInputs } from '../machine/tick'
import { tick } from '../machine/tick'
import type { QuizResult } from '../machine/scoring'
import { scoreAttempt } from '../machine/scoring'
import { appState } from './appStore'
import { resetTickInputs } from '../interaction/continuousInput'
import { play } from '../audio/sfx'
import { playPointEvent, playRuleEvent, playStepCompletedEvent } from '../audio/mixer'
import { saveAttempt } from '../scoring/attempts'
import type { AppMode } from './appStore'

export type Phase = 'briefing' | 'running' | 'quiz' | 'results'

export interface Consequence {
  ruleId: string
  severity: Severity
  titleKey: string
  explanationKey: string
  effect: 'arcFlash' | 'alarm' | 'warning'
  /** Bumped on every new consequence so the overlay can re-animate. */
  seq: number
}

export interface Trainee {
  name: string
  roll: string
}

interface SessionState {
  phase: Phase
  procedure: ProcedureState | null
  consequence: Consequence | null
  /** i18n key of the last "not now" nudge, shown briefly. */
  blockedKey: string | null
  blockedSeq: number
  trainee: Trainee
  quizIndex: number
  quizAnswers: Record<string, string>
  startedAtWall: number
  /** The point most recently dispatched — where a consequence's FX anchors. */
  lastPointId: string | null

  begin: (config: ModuleConfig) => void
  /**
   * The payload rides into the machine untouched. `{ fromTick: true }` marks
   * a completion made by sustained input (the tick) or by a tour ghost — the
   * only ways a continuous action is allowed to complete.
   */
  dispatchPoint: (config: ModuleConfig, pointId: string, payload?: ProcedureAction['payload']) => void
  /** One frame of hazard growth and continuous progress. No-op when idle. */
  tickFrame: (config: ModuleConfig, inputs: TickInputs, dtMs: number) => void
  useHint: () => void
  dismissConsequence: () => void
  setTrainee: (trainee: Partial<Trainee>) => void
  answerQuiz: (questionId: string, optionId: string) => void
  nextQuiz: (config: ModuleConfig) => void
  finish: (config: ModuleConfig) => void
  restart: (config: ModuleConfig) => void
  backToBriefing: () => void
  quizResult: (config: ModuleConfig) => QuizResult
}

const policyFor = (mode: AppMode) => (mode === 'learn' ? LEARN_POLICY : ENFORCE_POLICY)

let consequenceSeq = 0
let blockedSeq = 0

export const useSessionStore = create<SessionState>((set, get) => ({
  phase: 'briefing',
  procedure: null,
  consequence: null,
  blockedKey: null,
  blockedSeq: 0,
  trainee: { name: '', roll: '' },
  quizIndex: 0,
  quizAnswers: {},
  startedAtWall: 0,
  lastPointId: null,

  begin: (config) => {
    const now = Date.now()
    // Starting an attempt always thaws. A frozen scene plus a fresh attempt is a
    // dead end: every click is silently swallowed and nothing says why.
    appState().setFrozen(false)
    resetTickInputs()
    // A module with no step engine never constructs one. The session is the
    // world and nothing that could advance, complete or fail it.
    const { state } = resolveFeatures(config).procedure
      ? startProcedure(config, now)
      : { state: startExplore(config, now) }
    set({
      phase: 'running',
      procedure: state,
      consequence: null,
      blockedKey: null,
      quizIndex: 0,
      quizAnswers: {},
      startedAtWall: now,
    })
  },

  dispatchPoint: (config, pointId, payload) => {
    const { procedure } = get()
    if (!procedure || procedure.status !== 'running') return
    // Recorded before the machine runs: if this dispatch raises a
    // consequence, the FX anchors at the point that caused it.
    set({ lastPointId: pointId })
    // A frozen scene is a frozen scene, whatever anyone clicks.
    if (appState().frozen) return

    // No step engine: a touch still changes the WORLD (a door opens, a fan
    // starts), it is simply never right or wrong. Same "physics is not
    // credit" split the procedure path already makes — with the credit half
    // absent rather than suppressed.
    if (!resolveFeatures(config).procedure) {
      const point = findPoint(config, pointId)
      if (!point?.effect) return
      if (point.enabledWhen && !point.enabledWhen(procedure.world)) return
      set({
        procedure: {
          ...procedure,
          world: patchWorld(procedure.world, point.effect(procedure.world)),
        },
      })
      playPointEvent(config, pointId)
      return
    }

    const { state, outcomes } = applyAction(
      config,
      procedure,
      { pointId, at: Date.now(), ...(payload ? { payload } : {}) },
      policyFor(appState().mode),
    )
    // An ACCEPTED action gets its module sound (clank, pin pull), positioned
    // at the point that was touched. Refusals keep the engine's error tone.
    if (outcomes.some((o) => o.kind === 'advanced' || o.kind === 'stepCompleted')) {
      playPointEvent(config, pointId)
    }
    settleTransition(config, state, outcomes, set, get)
  },

  tickFrame: (config, inputs, dtMs) => {
    const { procedure } = get()
    if (!procedure || procedure.status !== 'running') return
    // Freeze holds the whole simulation still — hazards included, or the
    // instructor could never talk over a burning scene.
    if (appState().frozen) return

    const { state, outcomes } = tick(
      config,
      procedure,
      inputs,
      dtMs,
      Date.now(),
      policyFor(appState().mode),
    )
    // Identity means the tick had nothing to do: no set, no render.
    if (state === procedure) return
    settleTransition(config, state, outcomes, set, get)
  },

  useHint: () => {
    const { procedure } = get()
    if (!procedure) return
    play('click')
    set({ procedure: requestHint(procedure, Date.now()).state })
  },

  dismissConsequence: () => {
    const { procedure } = get()
    set({ consequence: null })
    // A fatal one takes the trainee straight to the sheet.
    if (procedure && procedure.status === 'failed') set({ phase: 'results' })
  },

  setTrainee: (trainee) => set({ trainee: { ...get().trainee, ...trainee } }),

  answerQuiz: (questionId, optionId) =>
    set({ quizAnswers: { ...get().quizAnswers, [questionId]: optionId } }),

  nextQuiz: (config) => {
    const next = get().quizIndex + 1
    if (next < config.quiz.length) {
      set({ quizIndex: next })
      return
    }
    get().finish(config)
  },

  finish: (config) => {
    const { procedure, trainee } = get()
    if (procedure) recordAttempt(config, procedure, get().quizResult(config), trainee)
    play('success')
    set({ phase: 'results' })
  },

  restart: (config) => {
    set({ consequence: null })
    get().begin(config)
  },

  backToBriefing: () =>
    set({ phase: 'briefing', procedure: null, consequence: null, quizAnswers: {}, quizIndex: 0 }),

  quizResult: (config) => {
    const answers = get().quizAnswers
    let correct = 0
    for (const question of config.quiz) {
      const chosen = answers[question.id]
      if (chosen && question.options.find((o) => o.id === chosen)?.correct) correct++
    }
    return { correct, total: config.quiz.length, answers }
  },
}))

// ---------------------------------------------------------------------------

/**
 * Land a transition from either half of the machine — a click through
 * applyAction or a frame through tick — identically: consequences to the
 * overlay, a fatal one to the record, a pass onward to quiz or results.
 */
function settleTransition(
  config: ModuleConfig,
  state: ProcedureState,
  outcomes: Outcome[],
  set: (partial: Partial<SessionState>) => void,
  get: () => SessionState,
): void {
  const patch: Partial<SessionState> = { procedure: state }
  handleOutcomes(config, outcomes, patch)
  set(patch)

  // A fatal consequence ends the attempt; the overlay carries the explanation
  // and the trainee moves on from there.
  if (state.status === 'failed') {
    recordAttempt(config, state, get().quizResult(config), get().trainee)
  } else if (state.status === 'passed') {
    // Learn and Practice stop at the end of the procedure; Test goes on to
    // the written questions.
    if (appState().mode === 'test' && config.quiz.length > 0) {
      set({ phase: 'quiz', quizIndex: 0 })
    } else {
      recordAttempt(config, state, get().quizResult(config), get().trainee)
      set({ phase: 'results' })
    }
  }
}

function handleOutcomes(
  config: ModuleConfig,
  outcomes: Outcome[],
  patch: Partial<SessionState>,
): void {
  for (const outcome of outcomes) {
    if (outcome.kind === 'violation') {
      const rule = config.procedure.rules.find((r) => r.id === outcome.ruleId)
      if (!rule) continue
      patch.consequence = {
        ruleId: rule.id,
        severity: rule.severity,
        titleKey: rule.titleKey,
        explanationKey: rule.explanationKey,
        effect: rule.consequence ?? 'warning',
        seq: ++consequenceSeq,
      }
      patch.blockedKey = null
      // A module-supplied violation sound wins; the synth tones are the floor.
      if (!playRuleEvent(config, rule.id)) {
        play(rule.consequence === 'arcFlash' || rule.consequence === 'alarm' ? 'alarm' : 'error')
      }
    } else if (outcome.kind === 'blocked') {
      // Only nudge if nothing more serious is already on screen.
      if (!patch.consequence) {
        patch.blockedKey = outcome.reasonKey
        patch.blockedSeq = ++blockedSeq
        play('error')
      }
    } else if (outcome.kind === 'stepCompleted') {
      if (!playStepCompletedEvent(config)) play('success')
    } else if (outcome.kind === 'advanced') {
      play('click')
    }
  }
}

function recordAttempt(
  config: ModuleConfig,
  state: ProcedureState,
  quiz: QuizResult,
  trainee: Trainee,
): void {
  // Only a Test attempt goes on the record — Learn and Practice are for
  // practising, and a training officer's file should not fill up with them.
  if (appState().mode !== 'test') return
  const breakdown = scoreAttempt(config, state, quiz)
  saveAttempt(config.id, {
    at: new Date().toISOString(),
    trainee,
    durationSec: Math.max(0, Math.round(((state.endedAt ?? Date.now()) - state.startedAt) / 1000)),
    breakdown,
    stepResults: state.stepResults,
    violations: state.violations,
    hintsUsed: state.hintsUsed,
    quiz,
  })
}

export const sessionState = () => useSessionStore.getState()
