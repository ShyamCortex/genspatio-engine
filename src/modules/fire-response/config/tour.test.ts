/**
 * The fire tour and the three modes, headless.
 *
 * The tour must be able to demonstrate the whole response through the real
 * machine — ghost actions carry the tick's completion mark, because a tour
 * narrates a hold, it cannot perform one. And the scoring behind Practice
 * and Test has to produce marks a training officer can defend.
 */

import { describe, expect, it } from 'vitest'
import { ENFORCE_POLICY, applyAction, startProcedure } from '@engine/machine/procedure'
import { scoreAttempt } from '@engine/machine/scoring'
import { tick } from '@engine/machine/tick'
import { makeTranslate } from '@engine/i18n/I18nProvider'
import { narrationText } from '@engine/tutor/tutorStore'
import { establishingShot } from '@engine/tutor/framing'
import { flag } from '@engine/types/world'
import { FIRE_BASE as config } from './base'
import { OBJ, RULE, W } from './ids'

const tour = config.tour!

/** Play every ghost action through the real machine, as the tour player does. */
function replayGhosts() {
  let state = startProcedure(config, 0).state
  let at = 0
  for (const shot of tour) {
    if (!shot.ghostAction) continue
    state = applyAction(
      config,
      state,
      { pointId: shot.ghostAction, at: ++at, payload: { fromTick: true } },
      ENFORCE_POLICY,
    ).state
  }
  return state
}

describe('the fire tour', () => {
  it('opens and closes on the establishing shot', () => {
    const wide = establishingShot(config)
    expect(tour[0].cameraTo).toEqual(wide)
    expect(tour[tour.length - 1].cameraTo).toEqual(wide)
  })

  it('performs exactly the whole procedure, in order', () => {
    const expected = config.procedure.steps.flatMap((step) =>
      step.actions.map((action) => action.pointId),
    )
    expect(tour.map((s) => s.ghostAction).filter(Boolean)).toEqual(expected)
  })

  it('ghost actions drive the real machine to a clean pass', () => {
    const state = replayGhosts()
    expect(state.status).toBe('passed')
    expect(state.violations).toEqual([])
  })

  it('walks the rack: all four cylinders called out before one is taken', () => {
    const callouts = tour.filter((s) => s.id?.startsWith('callout-'))
    expect(callouts.map((s) => s.focusMeshId)).toEqual([
      OBJ.extWater,
      OBJ.extFoam,
      OBJ.extCo2,
      OBJ.extPowder,
    ])
    for (const callout of callouts) expect(callout.highlight).toBe('outline')
    // All of them come before the take.
    const takeIndex = tour.findIndex((s) => s.id === 'action-a-take')
    for (const callout of callouts) expect(tour.indexOf(callout)).toBeLessThan(takeIndex)
  })

  it('narrates every shot in resolvable English, module outro included', () => {
    const t = makeTranslate(config, 'en')
    for (const shot of tour) {
      const line = narrationText(t, shot)
      expect(line, shot.id).not.toBe('')
      expect(line, shot.id).not.toMatch(/^mod\.fire\./)
    }
    expect(narrationText(t, tour[tour.length - 1])).toContain('alarm went first')
  })

  it('frames every shot inside the room with finite coordinates', () => {
    for (const shot of tour) {
      if (!shot.cameraTo) continue
      const [x, y, z] = shot.cameraTo.position
      expect(Number.isFinite(x + y + z), shot.id).toBe(true)
      expect(Math.abs(x), shot.id).toBeLessThan(4.5)
      expect(Math.abs(z), shot.id).toBeLessThan(4.2)
      expect(y, shot.id).toBeGreaterThan(0.2)
      expect(y, shot.id).toBeLessThan(3.2)
    }
  })
})

describe('the modes behind the tour', () => {
  it('scores a clean pass with a full quiz at 100', () => {
    const state = replayGhosts()
    const breakdown = scoreAttempt(config, state, { correct: 4, total: 4, answers: {} })
    expect(breakdown.score).toBe(100)
    expect(breakdown.passed).toBe(true)
  })

  it('a conduction death prints partial credit, stamped failed', () => {
    let state = startProcedure(config, 0).state
    let at = 0
    const go = (pointId: string, payload?: { fromTick: boolean }) => {
      state = applyAction(config, state, { pointId, at: ++at, ...(payload ? { payload } : {}) }, ENFORCE_POLICY).state
    }
    go('callPoint'); go('shout'); go('assessFire')
    go('atRack'); go('pickWater'); go('gauge'); go('atAttack')
    go('pullPin'); go('aimBase', { fromTick: true }); go('squeeze')
    state = tick(config, state, {}, 100, ++at, ENFORCE_POLICY).state

    expect(state.status).toBe('failed')
    expect(state.violations.map((v) => v.ruleId)).toContain(RULE.conduction)
    const breakdown = scoreAttempt(config, state, { correct: 0, total: 4, answers: {} })
    expect(breakdown.failedAttempt).toBe(true)
    expect(breakdown.passed).toBe(false)
    expect(breakdown.score).toBeGreaterThan(0) // partial credit, honestly shown
    expect(breakdown.score).toBeLessThan(config.scoring.passMark)
  })

  it('evacuating a too-late fire passes the attempt but not with full marks', () => {
    let state = startProcedure(config, 0).state
    let elapsed = 0
    while (!flag(state.world, W.beyondIncipient) && elapsed < 120_000) {
      state = tick(config, state, {}, 1000, elapsed, ENFORCE_POLICY).state
      elapsed += 1000
    }
    state = applyAction(config, state, { pointId: 'atExit', at: elapsed + 1 }, ENFORCE_POLICY).state
    expect(state.status).toBe('passed')

    const breakdown = scoreAttempt(config, state, { correct: 4, total: 4, answers: {} })
    // Only the evacuation earned procedure marks; the fight was never fought.
    expect(breakdown.stepsCompleted).toBe(1)
    expect(breakdown.score).toBeLessThan(config.scoring.passMark)
  })
})
