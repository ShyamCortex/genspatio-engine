/**
 * The perfect trainee — a generic, headless run of any module's procedure.
 *
 * Until now each module proved "the correct procedure passes" with its own
 * hand-scripted click list. A generated module has nobody to write that list,
 * so this derives it from the config alone: at every moment, do exactly what
 * the machine expects next, the way a trainee in the real UI would have to.
 *
 * "The way the real UI would have to" is the part that matters. The machine
 * itself does not check `enabledWhen` — the hotspot layer does, by refusing
 * the click. A runner that ignored it could pick an extinguisher from across
 * the room, or confirm a fire out while it is still burning, and the machine
 * would credit both. That is a pass that proves nothing. So when the next
 * point is not usable yet, the runner does what a person does:
 *
 *   1. walks — tries each station's arrivalPointId (the same dispatch the nav
 *      layer makes on arrival) and keeps the first whose arrival makes the
 *      point usable without moving the procedure or costing a violation;
 *   2. otherwise waits — lets one frame of time pass, so hazards evolve (the
 *      fire dies down under the sweep) until the point opens up.
 *
 * Continuous actions are never clicked (the machine refuses a click on them);
 * they are fed through tick() — `engaged: true` for a hold, a steady
 * `sweepDelta` for a sweep — until the tick completes them itself.
 *
 * Pure, like the machine: a fixed frame, a clock that starts at 0 and only
 * moves inside tick(), and a cap on simulated time, so a module that can never
 * finish reports where it got stuck instead of spinning.
 */

import { ENFORCE_POLICY, applyAction, currentStep, startProcedure } from '@engine/machine/procedure'
import type { Policy, ProcedureState } from '@engine/machine/procedure'
import { tick } from '@engine/machine/tick'
import type { TickInputs } from '@engine/machine/tick'
import { scoreAttempt } from '@engine/machine/scoring'
import type { ScoreBreakdown } from '@engine/machine/scoring'
import type { ContinuousSpec, ModuleConfig } from '@engine/types/module'
import { findPoint } from '@engine/types/module'
import type { World } from '@engine/types/world'

export interface PerfectRunOptions {
  /** Defaults to Practice/Test rules: consequences happen and are recorded. */
  policy?: Policy
  /** One frame of simulated time, ms. Also the pause after every click. */
  dtMs?: number
  /** Arcs per second fed to a sweep. One steady arc a second is a calm trainee. */
  sweepsPerSecond?: number
  /** Give up after this much simulated time, ms. */
  capMs?: number
  /**
   * Called just before each expected click, with the state it lands on. The
   * Generator's validator uses it to try every OTHER click a trainee could make
   * at that moment, on a copy (the machine is pure), and see what it does.
   */
  onClick?: (state: ProcedureState, pointId: string, at: number) => void
}

export interface PerfectRunResult {
  state: ProcedureState
  /** Procedure only: the quiz is outside the machine, so it is scored as not taken. */
  score: ScoreBreakdown
  /** Every point dispatched, in order — walks (arrival points) included. */
  dispatched: string[]
  elapsedMs: number
  /** Set when the run ended still 'running': where it stopped, and why. */
  stuck?: string
}

const DEFAULTS = { dtMs: 250, sweepsPerSecond: 1, capMs: 10 * 60_000 }

/** Would the hotspot layer let a trainee touch this point right now? */
const usable = (config: ModuleConfig, world: World, pointId: string): boolean => {
  const point = findPoint(config, pointId)
  return !point?.enabledWhen || point.enabledWhen(world)
}

/** What sustained input satisfies this continuous action for one frame. */
const inputsFor = (spec: ContinuousSpec, dtMs: number, sweepsPerSecond: number): TickInputs =>
  spec.mode === 'hold' ? { engaged: true } : { sweepDelta: sweepsPerSecond * (dtMs / 1000) }

/**
 * Walk to the station whose arrival makes `pointId` usable — or null.
 *
 * Each arrival is tried on the current state; the machine is pure, so a trial
 * that is not kept costs nothing. An arrival is kept only if it leaves the
 * procedure exactly where it was (an arrival that is itself a later step's
 * first action would jump forward and skip steps) and records no violation.
 */
function walkToward(
  config: ModuleConfig,
  state: ProcedureState,
  pointId: string,
  at: number,
  policy: Policy,
): { state: ProcedureState; arrivalPointId: string } | null {
  for (const station of config.stations ?? []) {
    if (!station.arrivalPointId) continue
    const next = applyAction(config, state, { pointId: station.arrivalPointId, at }, policy).state
    const unmoved =
      next.status === 'running' &&
      next.stepIndex === state.stepIndex &&
      next.actionIndex === state.actionIndex &&
      next.violations.length === state.violations.length
    if (unmoved && usable(config, next.world, pointId)) {
      return { state: next, arrivalPointId: station.arrivalPointId }
    }
  }
  return null
}

export function perfectRun(config: ModuleConfig, options: PerfectRunOptions = {}): PerfectRunResult {
  const policy = options.policy ?? ENFORCE_POLICY
  const dtMs = options.dtMs ?? DEFAULTS.dtMs
  const sweepsPerSecond = options.sweepsPerSecond ?? DEFAULTS.sweepsPerSecond
  const capMs = options.capMs ?? DEFAULTS.capMs

  let now = 0
  let state = startProcedure(config, now).state
  const dispatched: string[] = []

  const frame = (inputs: TickInputs = {}) => {
    now += dtMs
    state = tick(config, state, inputs, dtMs, now, policy).state
  }

  while (state.status === 'running' && now < capMs) {
    const action = currentStep(config, state)?.actions[state.actionIndex]
    if (!action) break

    if (action.continuous) {
      frame(inputsFor(action.continuous, dtMs, sweepsPerSecond))
      continue
    }

    if (!usable(config, state.world, action.pointId)) {
      const walked = walkToward(config, state, action.pointId, now, policy)
      if (walked) {
        state = walked.state
        dispatched.push(walked.arrivalPointId)
      } else {
        frame()
      }
      continue
    }

    options.onClick?.(state, action.pointId, now)
    state = applyAction(config, state, { pointId: action.pointId, at: now }, policy).state
    dispatched.push(action.pointId)
    // The pause between one click and the next: time a real trainee takes.
    if (state.status === 'running') frame()
  }

  let stuck: string | undefined
  if (state.status === 'running') {
    const step = currentStep(config, state)
    const action = step?.actions[state.actionIndex]
    stuck = action
      ? `step ${step!.id}, action ${action.id} (point ${action.pointId}) not done after ${now} ms`
      : `no expected action at step index ${state.stepIndex}`
  }

  return { state, score: scoreAttempt(config, state, null), dispatched, elapsedMs: now, stuck }
}
