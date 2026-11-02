/**
 * The per-frame half of the machine.
 *
 * `applyAction` is one click, one transition. This is everything that moves
 * *between* clicks: hazards growing on their own, and continuous interactions
 * (hold an aim, sweep an arc) accumulating progress. Both were commissioned at
 * once and both need per-frame evolution, so they share this one reducer —
 * two parallel evolution systems would eventually disagree about ordering,
 * cancellation and replay.
 *
 * Same purity discipline as applyAction: the caller supplies dt and at, there
 * is no Date.now() and no randomness, so feeding the same tick sequence always
 * produces the same state. A module that declares no hazards and no continuous
 * actions gets the *same state object back* — the capability costs nothing
 * unless it is used.
 *
 * All bookkeeping lives in the world under derivable keys, never in a side
 * store, so a tick-driven attempt can still be replayed and inspected.
 */

import type { ContinuousSpec, HazardConfig, ModuleConfig } from '../types/module'
import type { World } from '../types/world'
import { num, patchWorld } from '../types/world'
import type { Outcome, Policy, ProcedureState, Transition } from './procedure'
import { applyAction, fireRuleById, settle } from './procedure'

/**
 * What the interaction layer observed this frame. The scene decides whether
 * the input is *correct* (aim inside the target volume, sweep moving); the
 * tick only turns correctness-over-time into progress.
 */
export interface TickInputs {
  /** hold: the continuous requirement is currently satisfied. */
  engaged?: boolean
  /** sweep: fraction of the arc traversed this frame (sign ignored). */
  sweepDelta?: number
}

/** Progress bookkeeping key for a continuous action that names none itself. */
export const progressKeyFor = (spec: ContinuousSpec, actionId: string): string =>
  spec.progressKey ?? `ci:${actionId}`

/** "This threshold already fired" marker. Derived from module-named ids only. */
export const firedKeyFor = (hazardId: string, thresholdId: string): string =>
  `hz:${hazardId}:${thresholdId}`

const HOLD_DEFAULT_MS = 3000
const SWEEP_DEFAULT = 3

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v))

/** Module predicates must never take down an attempt — same rule as procedure.ts. */
function safely<T>(fn: () => T, fallback: T, label: string): T {
  try {
    return fn()
  } catch (error) {
    if (import.meta.env?.DEV) console.error(`[tick] ${label} threw`, error)
    return fallback
  }
}

/**
 * Advance the world by one frame.
 *
 * Order within a tick: continuous progress first (the trainee's ongoing act),
 * then hazards (the world's response). A continuous completion dispatches its
 * expected action through applyAction before hazards run, so suppression
 * applied this frame is visible to hazard rates this frame.
 *
 * Under the Learn policy hazard thresholds still apply their world effects
 * (the fire still spreads) but fire no violation rules — Learn blocks
 * mistakes, it does not score them. Same contract as applyAction.
 */
export function tick(
  config: ModuleConfig,
  state: ProcedureState,
  inputs: TickInputs,
  dtMs: number,
  at: number,
  policy: Policy,
): Transition {
  if (state.status !== 'running' || dtMs <= 0) return { state, outcomes: [] }

  let next = state
  const outcomes: Outcome[] = []

  // ---- 1. Continuous interaction on the current expected action ------------
  const step = config.procedure.steps[next.stepIndex]
  const action = step?.actions[next.actionIndex]
  const spec = action?.continuous
  if (action && spec) {
    const key = progressKeyFor(spec, action.id)
    const prev = num(next.world, key)
    let progress = prev

    if (spec.mode === 'hold') {
      if (inputs.engaged) {
        progress += dtMs / (spec.durationMs ?? HOLD_DEFAULT_MS)
      } else if (spec.decayPerSecond) {
        progress -= spec.decayPerSecond * (dtMs / 1000)
      }
    } else {
      const delta = Math.abs(inputs.sweepDelta ?? 0)
      if (delta > 0) {
        progress += delta / (spec.sweeps ?? SWEEP_DEFAULT)
      } else if (spec.decayPerSecond) {
        progress -= spec.decayPerSecond * (dtMs / 1000)
      }
    }

    progress = clamp01(progress)
    if (progress !== prev) {
      next = { ...next, world: { ...next.world, [key]: progress } }
    }

    // Complete: the sustained input has amounted to the action. The payload
    // marks it as tick-made — a raw click on the same point is refused.
    if (progress >= 1 && prev < 1) {
      const done = applyAction(
        config,
        next,
        { pointId: action.pointId, at, payload: { fromTick: true } },
        policy,
      )
      next = done.state
      outcomes.push(...done.outcomes)
      if (next.status !== 'running') return { state: next, outcomes }
    }
  }

  // ---- 2. Hazards -----------------------------------------------------------
  let thresholdFired = false
  for (const hazard of config.hazards ?? []) {
    const result = tickHazard(config, next, hazard, dtMs, at, policy)
    if (result.fired) thresholdFired = true
    next = result.state
    outcomes.push(...result.outcomes)
    if (next.status !== 'running') break
  }

  // A threshold that changed the world can strand the trainee on an expected
  // action whose skipWhen now holds ("assess the fire" once it is beyond
  // fighting). A click would settle; a threshold must too.
  if (thresholdFired && next.status === 'running') {
    const settled = settle(config, next, at)
    next = settled.state
    outcomes.push(...settled.outcomes)
  }

  return { state: next, outcomes }
}

function tickHazard(
  config: ModuleConfig,
  state: ProcedureState,
  hazard: HazardConfig,
  dtMs: number,
  at: number,
  policy: Policy,
): Transition & { fired?: boolean } {
  if (
    hazard.activeWhen &&
    !safely(() => hazard.activeWhen!(state.world), false, `hazard ${hazard.id} activeWhen`)
  ) {
    return { state, outcomes: [] }
  }

  const value = num(state.world, hazard.key)
  const rate = safely(() => hazard.rate(state.world), 0, `hazard ${hazard.id} rate`)
  let nextValue = value + rate * (dtMs / 1000)
  if (hazard.min !== undefined) nextValue = Math.max(hazard.min, nextValue)
  if (hazard.max !== undefined) nextValue = Math.min(hazard.max, nextValue)

  let next = state
  const outcomes: Outcome[] = []
  let fired = false
  if (nextValue !== value) {
    next = { ...next, world: { ...next.world, [hazard.key]: nextValue } }
  }

  for (const threshold of hazard.thresholds ?? []) {
    const rising = (threshold.direction ?? 'rising') === 'rising'
    const crossed = rising
      ? value < threshold.at && nextValue >= threshold.at
      : value > threshold.at && nextValue <= threshold.at
    if (!crossed) continue

    const firedKey = firedKeyFor(hazard.id, threshold.id)
    if ((threshold.once ?? true) && next.world[firedKey] === true) continue
    fired = true

    let world: World = { ...next.world, [firedKey]: true }
    if (threshold.effect) {
      const patch = safely(
        () => threshold.effect!(world),
        null,
        `threshold ${hazard.id}/${threshold.id} effect`,
      )
      world = patchWorld(world, patch)
    }
    next = { ...next, world }

    // The consequence — but never under a policy that blocks mistakes.
    if (threshold.ruleId && policy.violations === 'enforce') {
      const fired = fireRuleById(config, next, threshold.ruleId, at)
      next = fired.state
      outcomes.push(...fired.outcomes.filter((o) => o.kind !== 'ignored'))
      if (next.status !== 'running') break
    }
  }

  return { state: next, outcomes, fired }
}
