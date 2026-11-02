/**
 * The procedure state machine.
 *
 * Pure TypeScript: no React, no THREE, no `Date.now()` (the caller supplies
 * `at`), no randomness. The same action log always produces the same state,
 * which is what makes both the tests and a scored assessment defensible — a
 * training officer can be told exactly why a trainee failed.
 *
 * The machine is (stepIndex, actionIndex, world). Steps are ordered, actions
 * within a step are ordered, and every departure from that order is handled by
 * the module's rule list — never by engine-side special cases.
 */

import type {
  ExpectedAction,
  ModuleConfig,
  ProcedureStep,
  Severity,
  ViolationContext,
  ViolationRule,
} from '../types/module'
import { findPoint, findRule } from '../types/module'
import type { ProcedureAction, World } from '../types/world'
import { patchWorld } from '../types/world'

export type ProcedureStatus = 'running' | 'failed' | 'passed'

export interface RecordedViolation {
  ruleId: string
  stepIndex: number
  severity: Severity
  penalty: number
  at: number
}

export type ProcedureEvent =
  | { type: 'started'; at: number }
  | { type: 'action'; pointId: string; stepIndex: number; accepted: boolean; at: number }
  | { type: 'stepCompleted'; stepId: string; stepIndex: number; at: number }
  | { type: 'violation'; ruleId: string; stepIndex: number; at: number }
  | { type: 'hint'; stepIndex: number; at: number }
  | { type: 'completed'; at: number }
  | { type: 'failed'; ruleId: string; at: number }

export interface StepResult {
  stepId: string
  completed: boolean
  /** Left unfinished because the trainee started a later step. */
  skipped: boolean
  violations: number
  startedAt?: number
  completedAt?: number
}

export interface ProcedureState {
  status: ProcedureStatus
  stepIndex: number
  actionIndex: number
  world: World
  startedAt: number
  endedAt?: number
  events: ProcedureEvent[]
  violations: RecordedViolation[]
  hintsUsed: number
  stepResults: StepResult[]
}

export type Outcome =
  | { kind: 'advanced'; stepIndex: number; actionIndex: number }
  | { kind: 'stepCompleted'; stepIndex: number }
  | { kind: 'skipped'; from: number; to: number }
  | { kind: 'completed' }
  | { kind: 'violation'; ruleId: string; severity: Severity; failed: boolean }
  | { kind: 'blocked'; reasonKey: string }
  | { kind: 'ignored' }

export interface Transition {
  state: ProcedureState
  outcomes: Outcome[]
}

/**
 * LEARN blocks mistakes with a hint and records nothing against the trainee.
 * PRACTICE and TEST let the consequence happen.
 */
export interface Policy {
  violations: 'enforce' | 'block'
}

export const LEARN_POLICY: Policy = { violations: 'block' }
export const ENFORCE_POLICY: Policy = { violations: 'enforce' }

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const stepAt = (config: ModuleConfig, index: number): ProcedureStep | undefined =>
  config.procedure.steps[index]

/** Does this point satisfy this expected action, directly or as an alternative? */
const actionMatches = (expected: ExpectedAction, pointId: string): boolean =>
  expected.pointId === pointId || (expected.altPointIds?.includes(pointId) ?? false)

/** A bad predicate in a module config must never take down an assessment. */
function safely<T>(fn: () => T, fallback: T, label: string): T {
  try {
    return fn()
  } catch (error) {
    if (import.meta.env?.DEV) console.error(`[procedure] ${label} threw`, error)
    return fallback
  }
}

function bumpStepViolations(results: StepResult[], stepIndex: number): StepResult[] {
  return results.map((r, i) => (i === stepIndex ? { ...r, violations: r.violations + 1 } : r))
}

function markStepStarted(results: StepResult[], stepIndex: number, at: number): StepResult[] {
  return results.map((r, i) =>
    i === stepIndex && r.startedAt === undefined ? { ...r, startedAt: at } : r,
  )
}

function markStepCompleted(results: StepResult[], stepIndex: number, at: number): StepResult[] {
  return results.map((r, i) =>
    i === stepIndex ? { ...r, completed: true, completedAt: at } : r,
  )
}

function penaltyFor(config: ModuleConfig, rule: ViolationRule): number {
  return rule.penalty ?? config.scoring.penaltyBySeverity[rule.severity] ?? 0
}

/**
 * Is this point expected by some step other than where we are standing?
 * Used by modules to write a single "out of order" rule instead of enumerating
 * every wrong click.
 */
function findOtherStepExpecting(
  config: ModuleConfig,
  pointId: string,
  stepIndex: number,
): number {
  for (let i = 0; i < config.procedure.steps.length; i++) {
    if (i === stepIndex) continue
    if (config.procedure.steps[i].actions.some((a) => actionMatches(a, pointId))) return i
  }
  return -1
}

/**
 * The trainee has started a later step. Only its *first* action counts as an
 * entry point — you cannot drop into the middle of a step — and every step
 * being stepped over has to be skippable.
 */
function findForwardJump(config: ModuleConfig, pointId: string, fromStep: number): number {
  for (let i = fromStep + 1; i < config.procedure.steps.length; i++) {
    const first = config.procedure.steps[i].actions[0]
    if (!first || !actionMatches(first, pointId)) continue
    for (let j = fromStep; j < i; j++) {
      if (config.procedure.steps[j].mandatory) return -1
    }
    return i
  }
  return -1
}

function markSkipped(results: StepResult[], from: number, to: number): StepResult[] {
  return results.map((r, i) =>
    i >= from && i < to && !r.completed ? { ...r, skipped: true } : r,
  )
}

function recordViolation(
  config: ModuleConfig,
  state: ProcedureState,
  rule: ViolationRule,
  at: number,
): Transition {
  const penalty = penaltyFor(config, rule)
  const world = patchWorld(
    state.world,
    rule.effect ? safely(() => rule.effect!(state.world), null, `rule ${rule.id} effect`) : null,
  )
  const failed = rule.severity === 'fail' && config.scoring.failEndsAttempt

  const events: ProcedureEvent[] = [
    ...state.events,
    { type: 'violation', ruleId: rule.id, stepIndex: state.stepIndex, at },
  ]
  if (failed) events.push({ type: 'failed', ruleId: rule.id, at })

  return {
    state: {
      ...state,
      world,
      status: failed ? 'failed' : state.status,
      endedAt: failed ? at : state.endedAt,
      events,
      violations: [
        ...state.violations,
        { ruleId: rule.id, stepIndex: state.stepIndex, severity: rule.severity, penalty, at },
      ],
      stepResults: bumpStepViolations(state.stepResults, state.stepIndex),
    },
    outcomes: [{ kind: 'violation', ruleId: rule.id, severity: rule.severity, failed }],
  }
}

/**
 * Run the rules a step declares on entry.
 *
 * This is how a deferred consequence works: "the panel is re-energized by a
 * coworker while you are working on it" is not caused by anything the trainee
 * clicks — it happens because they reached the work step without a lock on.
 */
function enterStep(config: ModuleConfig, state: ProcedureState, at: number): Transition {
  const step = stepAt(config, state.stepIndex)
  if (!step) return { state, outcomes: [] }

  let next: ProcedureState = {
    ...state,
    stepResults: markStepStarted(state.stepResults, state.stepIndex, at),
  }
  const outcomes: Outcome[] = []

  for (const ruleId of step.onEnterRuleIds ?? []) {
    const rule = findRule(config, ruleId)
    if (!rule || rule.trigger !== 'stepEnter') continue

    const ctx: ViolationContext = {
      world: next.world,
      stepIndex: next.stepIndex,
      actionIndex: next.actionIndex,
      matchesOtherStep: false,
      otherStepIndex: -1,
    }
    if (!safely(() => rule.when(ctx), false, `rule ${rule.id} when`)) continue

    const result = recordViolation(config, next, rule, at)
    next = result.state
    outcomes.push(...result.outcomes)
    if (next.status !== 'running') break
  }

  return { state: next, outcomes }
}

/**
 * Advance past any expected action that does not apply to the world as it
 * stands, cascading into the next step if that finishes the current one.
 *
 * Assumes the current step's on-enter rules have already run. Nothing is
 * recorded: the trainee is not credited with these and not marked down for
 * them — there was simply nothing to do.
 */
export function settle(config: ModuleConfig, state: ProcedureState, at: number): Transition {
  let next = state
  const outcomes: Outcome[] = []
  // Bounded: every iteration either consumes an action or a step.
  let guard = config.procedure.steps.length * 4 + 16

  while (next.status === 'running' && guard-- > 0) {
    const step = stepAt(config, next.stepIndex)
    if (!step) break

    const action = step.actions[next.actionIndex]
    if (action) {
      const unneeded =
        !!action.skipWhen &&
        safely(() => action.skipWhen!(next.world), false, `action ${action.id} skipWhen`)
      if (!unneeded) break
      next = { ...next, actionIndex: next.actionIndex + 1 }
      continue
    }

    // Ran out of actions: the step is done.
    const completedIndex = next.stepIndex
    next = {
      ...next,
      stepIndex: completedIndex + 1,
      actionIndex: 0,
      stepResults: markStepCompleted(next.stepResults, completedIndex, at),
      events: [
        ...next.events,
        { type: 'stepCompleted', stepId: step.id, stepIndex: completedIndex, at },
      ],
    }
    outcomes.push({ kind: 'stepCompleted', stepIndex: completedIndex })

    if (next.stepIndex >= config.procedure.steps.length) {
      next = {
        ...next,
        status: 'passed',
        endedAt: at,
        events: [...next.events, { type: 'completed', at }],
      }
      outcomes.push({ kind: 'completed' })
      break
    }

    const entered = enterStep(config, next, at)
    next = entered.state
    outcomes.push(...entered.outcomes)
  }

  return { state: next, outcomes }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export function startProcedure(config: ModuleConfig, at: number): Transition {
  const base: ProcedureState = {
    status: 'running',
    stepIndex: 0,
    actionIndex: 0,
    world: { ...config.procedure.initialWorld },
    startedAt: at,
    events: [{ type: 'started', at }],
    violations: [],
    hintsUsed: 0,
    stepResults: config.procedure.steps.map((step) => ({
      stepId: step.id,
      completed: false,
      skipped: false,
      violations: 0,
    })),
  }
  const entered = enterStep(config, base, at)
  const settled = settle(config, entered.state, at)
  return { state: settled.state, outcomes: [...entered.outcomes, ...settled.outcomes] }
}

/**
 * A session with NO procedure over it — PURE.
 *
 * A module with `features.procedure: false` (a walkthrough, a showroom) still
 * needs somewhere for the world to live: renderers read it, and so will hover
 * cards and placed furniture. What it does not have is an ordered job to be
 * right or wrong about.
 *
 * So this is startProcedure without enterStep and without settle. On today's
 * code the two agree for a zero-step module, but only by accident of
 * settle()'s `if (!step) break`: change that line to complete the attempt
 * when the steps run out — which is a perfectly reasonable-looking change —
 * and every explore module would open on a score sheet for a house nobody
 * has walked through. A session with no procedure should not have its
 * lifecycle resting on an edge case in the procedure machinery.
 *
 * Status stays 'running' for the life of the session, so every world-reading
 * layer behaves exactly as it does mid-procedure, and nothing ever advances
 * it because the engine gates applyAction and tick on the same flag.
 */
export function startExplore(config: ModuleConfig, at: number): ProcedureState {
  return {
    status: 'running',
    stepIndex: 0,
    actionIndex: 0,
    world: { ...config.procedure.initialWorld },
    startedAt: at,
    events: [{ type: 'started', at }],
    violations: [],
    hintsUsed: 0,
    stepResults: [],
  }
}

/**
 * Fire one rule by id, outside the click path. This is how a hazard threshold
 * becomes a consequence: the tick decides *that* it fires, this decides what
 * firing means — the same recording, penalty and fail handling as any other
 * violation, so nothing downstream needs a second code path.
 *
 * Only rules declared `trigger: 'hazard'` are honoured; the crossing is the
 * condition, so `when` is not consulted.
 */
export function fireRuleById(
  config: ModuleConfig,
  state: ProcedureState,
  ruleId: string,
  at: number,
): Transition {
  if (state.status !== 'running') return { state, outcomes: [{ kind: 'ignored' }] }
  const rule = findRule(config, ruleId)
  if (!rule || rule.trigger !== 'hazard') return { state, outcomes: [{ kind: 'ignored' }] }
  return recordViolation(config, state, rule, at)
}

export function requestHint(state: ProcedureState, at: number): Transition {
  if (state.status !== 'running') return { state, outcomes: [{ kind: 'ignored' }] }
  return {
    state: {
      ...state,
      hintsUsed: state.hintsUsed + 1,
      events: [...state.events, { type: 'hint', stepIndex: state.stepIndex, at }],
    },
    outcomes: [],
  }
}

export function applyAction(
  config: ModuleConfig,
  state: ProcedureState,
  action: ProcedureAction,
  policy: Policy,
): Transition {
  if (state.status !== 'running') return { state, outcomes: [{ kind: 'ignored' }] }

  const step = stepAt(config, state.stepIndex)
  if (!step) return { state, outcomes: [{ kind: 'ignored' }] }

  // Physics first: what touching the point does to the world happens whether
  // or not the procedure wanted it now. Credit is decided below, on the world
  // as it now stands.
  const touched = findPoint(config, action.pointId)
  if (touched?.effect) {
    const patch = safely(
      () => touched.effect!(state.world, action),
      null,
      `point ${touched.id} effect`,
    )
    if (patch) state = { ...state, world: patchWorld(state.world, patch) }
  }

  const expected = step.actions[state.actionIndex]

  // ---- 1. The expected action ---------------------------------------------
  if (expected && actionMatches(expected, action.pointId)) {
    // A continuous action is completed by sustained input through the tick,
    // never by a click on its target — otherwise "hold the aim for two
    // seconds" would be one tap. The click gets the step's hint as a nudge.
    if (expected.continuous && action.payload?.fromTick !== true) {
      return {
        state: {
          ...state,
          events: [
            ...state.events,
            { type: 'action', pointId: action.pointId, stepIndex: state.stepIndex, accepted: false, at: action.at },
          ],
        },
        outcomes: [{ kind: 'blocked', reasonKey: step.hintKey }],
      }
    }
    return acceptAction(config, state, action, step)
  }

  // ---- 2. Learn mode: nothing counts against the trainee -------------------
  if (policy.violations === 'block') {
    return {
      state: {
        ...state,
        events: [
          ...state.events,
          { type: 'action', pointId: action.pointId, stepIndex: state.stepIndex, accepted: false, at: action.at },
        ],
      },
      outcomes: [{ kind: 'blocked', reasonKey: step.hintKey }],
    }
  }

  // ---- 3. The module's rules decide, in config order -----------------------
  const otherStepIndex = findOtherStepExpecting(config, action.pointId, state.stepIndex)
  const withinStepLater = step.actions.some(
    (a, i) => i > state.actionIndex && actionMatches(a, action.pointId),
  )
  const ctx: ViolationContext = {
    action,
    world: state.world,
    stepIndex: state.stepIndex,
    actionIndex: state.actionIndex,
    matchesOtherStep: otherStepIndex >= 0 || withinStepLater,
    otherStepIndex,
  }

  let next: ProcedureState = {
    ...state,
    events: [
      ...state.events,
      { type: 'action', pointId: action.pointId, stepIndex: state.stepIndex, accepted: false, at: action.at },
    ],
  }
  const outcomes: Outcome[] = []

  // Only the first matching rule fires, so a module orders them most-specific
  // first: "you touched live terminals" beats "that was out of order".
  for (const rule of config.procedure.rules) {
    if (rule.trigger !== 'action') continue
    if (!safely(() => rule.when(ctx), false, `rule ${rule.id} when`)) continue
    const fired = recordViolation(config, next, rule, action.at)
    next = fired.state
    outcomes.push(...fired.outcomes)
    break
  }

  // A fatal consequence ends it here — nothing advances.
  if (next.status !== 'running') return { state: next, outcomes }

  // ---- 4. Starting a later step: skip forward ------------------------------
  const target = findForwardJump(config, action.pointId, state.stepIndex)
  if (target >= 0) {
    const jumped: ProcedureState = {
      ...next,
      stepResults: markSkipped(next.stepResults, state.stepIndex, target),
      stepIndex: target,
      actionIndex: 0,
    }
    outcomes.push({ kind: 'skipped', from: state.stepIndex, to: target })

    // The new step's own consequences run before the action lands — this is how
    // "a coworker re-energizes the panel as you start work" happens to someone
    // who never fitted a lock.
    const entered = enterStep(config, jumped, action.at)
    if (entered.state.status !== 'running') {
      return { state: entered.state, outcomes: [...outcomes, ...entered.outcomes] }
    }

    // The action was already written to the log as rejected while the rules were
    // being evaluated; accepting it now upgrades that entry rather than adding a
    // second one. One trainee click must be exactly one event, or replaying an
    // attempt would perform it twice.
    const accepted = acceptAction(config, entered.state, action, config.procedure.steps[target], true)
    return {
      state: accepted.state,
      outcomes: [...outcomes, ...entered.outcomes, ...accepted.outcomes],
    }
  }

  // ---- 5. Recognised, but not now ------------------------------------------
  if (outcomes.length > 0) return { state: next, outcomes }
  if (ctx.matchesOtherStep) {
    return { state: next, outcomes: [{ kind: 'blocked', reasonKey: step.hintKey }] }
  }

  // ---- 6. An inert click ---------------------------------------------------
  return { state: next, outcomes: [{ kind: 'ignored' }] }
}

function acceptAction(
  config: ModuleConfig,
  state: ProcedureState,
  action: ProcedureAction,
  step: ProcedureStep,
  alreadyLogged = false,
): Transition {
  const expected = step.actions[state.actionIndex]
  const world = patchWorld(
    state.world,
    expected.effect
      ? safely(() => expected.effect!(state.world, action), null, `action ${expected.id} effect`)
      : null,
  )

  let events: ProcedureEvent[]
  if (alreadyLogged) {
    let last = -1
    for (let i = state.events.length - 1; i >= 0; i--) {
      if (state.events[i].type === 'action') {
        last = i
        break
      }
    }
    events = state.events.map((e, i) => (i === last ? { ...e, accepted: true } : e))
  } else {
    events = [
      ...state.events,
      { type: 'action', pointId: action.pointId, stepIndex: state.stepIndex, accepted: true, at: action.at },
    ]
  }

  const nextActionIndex = state.actionIndex + 1

  // Still inside the step.
  if (nextActionIndex < step.actions.length) {
    const advanced: ProcedureState = { ...state, world, actionIndex: nextActionIndex, events }
    const settled = settle(config, advanced, action.at)
    return {
      state: settled.state,
      outcomes: [
        { kind: 'advanced', stepIndex: state.stepIndex, actionIndex: nextActionIndex },
        ...settled.outcomes,
      ],
    }
  }

  // Step finished.
  events.push({ type: 'stepCompleted', stepId: step.id, stepIndex: state.stepIndex, at: action.at })
  const completedIndex = state.stepIndex
  const afterStep: ProcedureState = {
    ...state,
    world,
    events,
    stepIndex: state.stepIndex + 1,
    actionIndex: 0,
    stepResults: markStepCompleted(state.stepResults, completedIndex, action.at),
  }
  const outcomes: Outcome[] = [{ kind: 'stepCompleted', stepIndex: completedIndex }]

  // Whole procedure finished.
  if (afterStep.stepIndex >= config.procedure.steps.length) {
    return {
      state: {
        ...afterStep,
        status: 'passed',
        endedAt: action.at,
        events: [...afterStep.events, { type: 'completed', at: action.at }],
      },
      outcomes: [...outcomes, { kind: 'completed' }],
    }
  }

  // Next step may have consequences waiting for it, and may open with actions
  // that no longer apply.
  const entered = enterStep(config, afterStep, action.at)
  const settled = settle(config, entered.state, action.at)
  return {
    state: settled.state,
    outcomes: [...outcomes, ...entered.outcomes, ...settled.outcomes],
  }
}

// ---------------------------------------------------------------------------
// Replay — used by the tests, and the reason the reducer is pure
// ---------------------------------------------------------------------------

export function replay(
  config: ModuleConfig,
  actions: ProcedureAction[],
  policy: Policy,
  startAt = 0,
): ProcedureState {
  let state = startProcedure(config, startAt).state
  for (const action of actions) {
    state = applyAction(config, state, action, policy).state
  }
  return state
}

/** The action log of a finished attempt, replayable to reproduce it exactly. */
export function actionLog(state: ProcedureState): ProcedureAction[] {
  return state.events
    .filter((e): e is Extract<ProcedureEvent, { type: 'action' }> => e.type === 'action')
    .map((e) => ({ pointId: e.pointId, at: e.at }))
}

export const currentStep = (
  config: ModuleConfig,
  state: ProcedureState,
): ProcedureStep | undefined => stepAt(config, state.stepIndex)

export const elapsedSeconds = (state: ProcedureState, now: number): number =>
  Math.max(0, Math.round(((state.endedAt ?? now) - state.startedAt) / 1000))
