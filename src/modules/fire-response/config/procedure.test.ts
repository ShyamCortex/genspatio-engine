/**
 * The fire-response module, headless. Every teaching moment in the brief is a
 * scenario here, driven through the real machine and the real tick with fixed
 * timesteps — no rendering, no clock, fully reproducible.
 *
 * Time only passes inside explicit tick() calls, so each scenario states
 * exactly how long the trainee took. That is what makes "too slow" testable.
 */

import { describe, expect, it } from 'vitest'
import { ENFORCE_POLICY, applyAction, startProcedure } from '@engine/machine/procedure'
import type { ProcedureState } from '@engine/machine/procedure'
import type { TickInputs } from '@engine/machine/tick'
import { tick } from '@engine/machine/tick'
import { referencedPointIds } from '@engine/types/module'
import { validateNavigation } from '@engine/nav/graph'
import { validateEnvironment } from '@engine/scene/environmentManifest'
import { flag, num, text } from '@engine/types/world'
import { FIRE_BASE as config } from './base'
import { PT, RULE, STEP, W } from './ids'

let at = 0
const start = () => startProcedure(config, ++at).state
const click = (state: ProcedureState, pointId: string) =>
  applyAction(config, state, { pointId, at: ++at }, ENFORCE_POLICY)
const tk = (state: ProcedureState, ms: number, inputs: TickInputs = {}) =>
  tick(config, state, inputs, ms, ++at, ENFORCE_POLICY)

/** Tick in fixed chunks until the predicate holds or the cap runs out. */
function tickUntil(
  state: ProcedureState,
  done: (s: ProcedureState) => boolean,
  { chunkMs = 500, capMs = 120_000, inputs = {} as TickInputs } = {},
): ProcedureState {
  let elapsed = 0
  while (!done(state) && elapsed < capMs) {
    state = tk(state, chunkMs, inputs).state
    elapsed += chunkMs
  }
  return state
}

/** The correct response, up to standing at the attack mark with pin pulled. */
function readyToFight(agentPoint: string = PT.pickCo2): ProcedureState {
  let s = start()
  s = click(s, PT.callPoint).state
  s = click(s, PT.shout).state
  s = click(s, PT.assessFire).state
  s = click(s, PT.mainSwitch).state
  s = click(s, PT.atRack).state // navigation arrival: procedurally silent
  s = click(s, agentPoint).state
  s = click(s, PT.gauge).state
  s = click(s, PT.atAttack).state
  s = click(s, PT.pullPin).state
  return s
}

/** Aim (held 2.1s), squeeze, one full sweep. */
function executePass(s: ProcedureState): ProcedureState {
  s = tk(s, 2100, { engaged: true }).state
  s = click(s, PT.squeeze).state
  s = tk(s, 16, { sweepDelta: 3.2 }).state
  return s
}

// ---------------------------------------------------------------------------

describe('config integrity', () => {
  it('references only points that exist', () => {
    const ids = new Set(config.points.map((p) => p.id))
    for (const id of referencedPointIds(config)) {
      expect(ids.has(id), id).toBe(true)
    }
  })

  it('has a sound navigation graph', () => {
    expect(validateNavigation(config)).toEqual([])
  })

  it('has a well-formed environment manifest', () => {
    expect(validateEnvironment(config.environment)).toEqual([])
  })

  it('wires every hazard threshold rule to a declared hazard rule', () => {
    const ruleIds = new Map(config.procedure.rules.map((r) => [r.id, r]))
    for (const hazard of config.hazards ?? []) {
      for (const threshold of hazard.thresholds ?? []) {
        if (!threshold.ruleId) continue
        const rule = ruleIds.get(threshold.ruleId)
        expect(rule, `${hazard.id}/${threshold.id}`).toBeDefined()
        expect(rule!.trigger, threshold.ruleId).toBe('hazard')
      }
    }
  })

  it('declares every tool the pickups can grant', () => {
    const toolIds = new Set(config.inventory!.tools.map((t) => t.id))
    for (const point of config.points.filter((p) => p.carries)) {
      expect(toolIds.has(point.carries!), point.id).toBe(true)
    }
  })

  it('has every referenced string in English, and full key parity in te/hi', () => {
    const en = config.locales.en
    const keys: string[] = [config.titleKey, config.subtitleKey, config.instituteLineKey]
    for (const step of config.procedure.steps) {
      keys.push(step.titleKey, step.instructionKey, step.hintKey)
      for (const action of step.actions) keys.push(action.labelKey)
    }
    for (const point of config.points) keys.push(point.labelKey)
    for (const rule of config.procedure.rules) keys.push(rule.titleKey, rule.explanationKey)
    for (const tool of config.inventory!.tools) keys.push(tool.labelKey)
    for (const station of config.stations!) keys.push(station.labelKey)
    for (const q of config.quiz) {
      keys.push(q.promptKey)
      for (const o of q.options) keys.push(o.labelKey, o.feedbackKey)
    }
    for (const key of keys) expect(en[key], key).toBeDefined()

    expect(Object.keys(config.locales.te).sort()).toEqual(Object.keys(en).sort())
    expect(Object.keys(config.locales.hi).sort()).toEqual(Object.keys(en).sort())
  })
})

// ---------------------------------------------------------------------------

describe('the correct response', () => {
  it('passes clean with CO2', () => {
    let s = executePass(readyToFight(PT.pickCo2))
    expect(flag(s.world, W.discharging)).toBe(true)
    s = tickUntil(s, (x) => flag(x.world, W.fireOut), { capMs: 30_000 })
    expect(flag(s.world, W.fireOut)).toBe(true)
    expect(flag(s.world, W.agentEmpty)).toBe(false)

    s = click(s, PT.confirmOut).state
    s = click(s, PT.atExit).state
    expect(s.status).toBe('passed')
    expect(s.violations).toEqual([])
    expect(s.stepResults.every((r) => r.completed)).toBe(true)
  })

  it('passes equally with dry powder — both non-conductors are right', () => {
    let s = executePass(readyToFight(PT.pickPowder))
    s = tickUntil(s, (x) => flag(x.world, W.fireOut), { capMs: 30_000 })
    s = click(s, PT.confirmOut).state
    s = click(s, PT.atExit).state
    expect(s.status).toBe('passed')
    expect(s.violations).toEqual([])
  })

  it('never lets a click complete the aim — PASS is held, not tapped', () => {
    const s = readyToFight()
    const { state, outcomes } = click(s, PT.aimBase)
    expect(outcomes[0].kind).toBe('blocked')
    expect(flag(state.world, W.aimedAtBase)).toBe(false)
  })
})

// ---------------------------------------------------------------------------

describe('the consequences', () => {
  it('water on the live panel conducts: flash, attempt FAILED', () => {
    let s = start()
    s = click(s, PT.callPoint).state
    s = click(s, PT.shout).state
    s = click(s, PT.assessFire).state
    // Never isolated — the panel is live, and water is on the rack.
    s = click(s, PT.atRack).state
    s = click(s, PT.pickWater).state
    s = click(s, PT.gauge).state
    s = click(s, PT.atAttack).state
    s = click(s, PT.pullPin).state
    s = tk(s, 2100, { engaged: true }).state
    s = click(s, PT.squeeze).state

    s = tk(s, 50).state // the jet conducts almost instantly
    expect(s.status).toBe('failed')
    expect(s.violations.map((v) => v.ruleId)).toContain(RULE.conduction)
  })

  it('water on the ISOLATED panel is a warning, and suppresses nothing', () => {
    let s = executePass(readyToFight(PT.pickWater))
    const before = num(s.world, W.fireIntensity)
    s = tk(s, 2000).state
    expect(s.status).toBe('running')
    expect(s.violations.map((v) => v.ruleId)).toContain(RULE.wrongAgentDead)
    // Wrong agent: the fire kept growing straight through the discharge.
    expect(num(s.world, W.fireIntensity)).toBeGreaterThan(before)
  })

  it('aiming at the flames never reduces the fire — timeout failure', () => {
    let s = readyToFight()
    // Holding the jet on the flames: the aim volume is never satisfied.
    s = tickUntil(s, (x) => x.status !== 'running', { inputs: { engaged: false } })
    expect(s.status).toBe('failed')
    expect(s.violations.map((v) => v.ruleId)).toContain(RULE.fireSpread)
    // The machine never got past the aim.
    expect(flag(s.world, W.aimedAtBase)).toBe(false)
    expect(num(s.world, W.aimProgress)).toBe(0)
  })

  it('skipping the gauge check kills the extinguisher mid-use', () => {
    let s = start()
    s = click(s, PT.callPoint).state
    s = click(s, PT.shout).state
    s = click(s, PT.assessFire).state
    s = click(s, PT.mainSwitch).state
    s = click(s, PT.atRack).state
    s = click(s, PT.pickCo2).state
    s = click(s, PT.atAttack).state // straight past the gauge
    expect(s.stepResults.find((r) => r.stepId === STEP.gauge)?.skipped).toBe(true)

    s = click(s, PT.pullPin).state
    s = tk(s, 2100, { engaged: true }).state
    s = click(s, PT.squeeze).state
    s = tk(s, 2600).state // ...and 2.5 seconds in, it dies
    expect(flag(s.world, W.pressureFailed)).toBe(true)
    expect(flag(s.world, W.discharging)).toBe(false)
    expect(s.violations.map((v) => v.ruleId)).toContain(RULE.extinguisherFailed)
    expect(s.status).toBe('running') // survivable — IF they now evacuate

    s = click(s, PT.atExit).state
    expect(s.status).toBe('passed')
  })

  it('standing past the fire blocks the escape route: FAILED', () => {
    let s = start()
    s = click(s, PT.callPoint).state
    s = click(s, PT.atFarSide).state
    expect(s.status).toBe('failed')
    expect(s.violations.map((v) => v.ruleId)).toContain(RULE.escapeBlocked)
  })

  it('walking past the fire is fine once the fire is out', () => {
    let s = executePass(readyToFight())
    s = tickUntil(s, (x) => flag(x.world, W.fireOut), { capMs: 30_000 })
    s = click(s, PT.confirmOut).state
    const { state, outcomes } = click(s, PT.atFarSide)
    expect(state.status).toBe('running')
    expect(outcomes[0].kind).toBe('ignored')
  })

  it('acting before the alarm is a marked-down entry, not a wall', () => {
    let s = start()
    s = click(s, PT.assessFire).state // straight to the fire, alarm unpulled
    expect(s.violations.map((v) => v.ruleId)).toContain(RULE.outOfOrder)

    s = click(s, PT.atRack).state
    s = click(s, PT.pickCo2).state // jumping into selection triggers the deferred rule
    expect(s.violations.map((v) => v.ruleId)).toContain(RULE.noAlarmFirst)
    expect(s.status).toBe('running')
    // But only once — negligence is recorded, not farmed for marks.
    s = click(s, PT.gauge).state
    s = click(s, PT.atAttack).state
    expect(s.violations.filter((v) => v.ruleId === RULE.noAlarmFirst)).toHaveLength(1)
  })
})

// ---------------------------------------------------------------------------

describe('the teaching moment: beyond the incipient stage', () => {
  /** Freeze at the workbench until the fire outgrows first-aid firefighting. */
  const frozenTooLong = () =>
    tickUntil(start(), (s) => flag(s.world, W.beyondIncipient))

  it('delay flips the world: a warning card, and the answer becomes evacuate', () => {
    const s = frozenTooLong()
    expect(s.status).toBe('running')
    expect(s.violations.map((v) => v.ruleId)).toContain(RULE.beyondIncipient)
    expect(num(s.world, W.fireIntensity)).toBeGreaterThanOrEqual(60)
  })

  it('evacuating now is the PASSING move, with the fight marked skipped', () => {
    let s = frozenTooLong()
    s = click(s, PT.atExit).state
    expect(s.status).toBe('passed')
    expect(flag(s.world, W.evacuated)).toBe(true)
    // No credit for steps nobody performed.
    const skipped = s.stepResults.filter((r) => r.skipped).map((r) => r.stepId)
    expect(skipped).toContain(STEP.select)
    expect(skipped).toContain(STEP.attack)
  })

  it('continuing to fight instead is now FATAL', () => {
    let s = frozenTooLong()
    s = click(s, PT.atRack).state
    const { state } = click(s, PT.pickCo2)
    expect(state.status).toBe('failed')
    expect(state.violations.map((v) => v.ruleId)).toContain(RULE.tooLateToFight)
  })

  it('reaching the attack step late is caught on entry too', () => {
    // Fast but not fast enough: the whole approach done, then frozen at the
    // mark until the window closes, then trying to start the PASS.
    let s = readyToFight()
    s = tickUntil(s, (x) => flag(x.world, W.beyondIncipient))
    // Already inside the attack step: clicking any fight point is the fail.
    const { state } = click(s, PT.squeeze)
    expect(state.status).toBe('failed')
    expect(state.violations.map((v) => v.ruleId)).toContain(RULE.tooLateToFight)
  })

  it('left alone entirely, the fire takes the workshop', () => {
    const s = tickUntil(start(), (x) => x.status !== 'running')
    expect(s.status).toBe('failed')
    expect(s.violations.map((v) => v.ruleId)).toContain(RULE.fireSpread)
  })
})

// ---------------------------------------------------------------------------

describe('a wanderer is deducted, never stranded', () => {
  it('walking to the attack mark first thing still leads somewhere finishable', () => {
    let s = start()
    s = click(s, PT.atAttack).state // jumps the procedure to the approach
    s = click(s, PT.atRack).state
    s = click(s, PT.pickCo2).state // out of order — but the cylinder IS in hand
    expect(text(s.world, W.carrying)).toBe('co2')
    expect(s.violations.map((v) => v.ruleId)).toContain(RULE.noAlarmFirst)
    expect(s.status).toBe('running')
  })
})
