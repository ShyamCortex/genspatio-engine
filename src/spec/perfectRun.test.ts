/**
 * The generic perfect trainee, on every procedure module we have.
 *
 * A perfect run must pass with no violations and every procedure mark — on
 * hand-written LOTO, on LOTO hydrated from its spec, and on Fire, whose run
 * depends on time (the fire has to be out before it can be confirmed out).
 * Nothing here is scripted per module: the runner is handed the config and
 * nothing else.
 */

import { describe, expect, it } from 'vitest'
import type { ModuleConfig } from '@engine/types/module'
import { LEARN_POLICY } from '@engine/machine/procedure'
import { flag, num } from '@engine/types/world'
import { FIRE_BASE } from '@modules/fire-response/config/base'
import { PT as FIRE_PT, W as FIRE_W } from '@modules/fire-response/config/ids'
import { LOTO_BASE } from '@modules/loto/config/base'
import { PT } from '@modules/loto/config/ids'
import lotoSpecJson from './loto.spec.json'
import { hydrateSpec } from './hydrate'
import { perfectRun } from './perfectRun'
import type { PerfectRunResult } from './perfectRun'

const LOTO_SPEC = hydrateSpec(lotoSpecJson, LOTO_BASE.scene.renderers, {
  locales: LOTO_BASE.locales,
  presentation: {
    scene: (({ camera: _c, objects: _o, renderers: _r, ...look }) => look)(LOTO_BASE.scene),
    environment: LOTO_BASE.environment,
    ambient: LOTO_BASE.ambient,
    audio: LOTO_BASE.audio,
    tour: LOTO_BASE.tour,
  },
})

function expectPerfect(run: PerfectRunResult) {
  expect(run.stuck).toBeUndefined()
  expect(run.state.status).toBe('passed')
  expect(run.state.violations).toEqual([])
  expect(run.state.hintsUsed).toBe(0)
  expect(run.state.stepResults.every((r) => r.completed && !r.skipped)).toBe(true)
  expect(run.score.procedureEarned).toBe(run.score.procedureMax)
}

describe('perfect run: LOTO', () => {
  it('passes clean with full procedure marks', () => {
    expectPerfect(perfectRun(LOTO_BASE))
  })

  it('derives exactly the hand-written correct run from the config', () => {
    expect(perfectRun(LOTO_BASE).dispatched).toEqual([
      PT.notice, PT.stopButton, PT.isolatorHandle,
      PT.haspPickup, PT.haspTarget, PT.padlockPickup, PT.padlockTarget,
      PT.tagPickup, PT.tagTarget,
      PT.testerPickup, PT.provingTerminals, PT.panelTerminals, PT.provingTerminals,
      PT.contactorTarget,
      PT.tagTarget, PT.padlockTarget, PT.haspTarget, PT.isolatorHandle, PT.startButton, PT.allClear,
    ])
  })
})

describe('perfect run: LOTO from its spec', () => {
  it('passes clean with full procedure marks', () => {
    expectPerfect(perfectRun(LOTO_SPEC))
  })

  it('ends in the same state as hand-written LOTO', () => {
    expect(perfectRun(LOTO_SPEC)).toEqual(perfectRun(LOTO_BASE))
  })

  it('passes clean in Learn mode too', () => {
    expectPerfect(perfectRun(LOTO_SPEC, { policy: LEARN_POLICY }))
  })
})

describe('perfect run: Fire', () => {
  it('passes clean with full procedure marks, and the fire is really out', () => {
    const run = perfectRun(FIRE_BASE)
    expectPerfect(run)
    expect(flag(run.state.world, FIRE_W.fireOut)).toBe(true)
  })

  it('walks to the rack before taking a cylinder, as the pickups require', () => {
    const { dispatched } = perfectRun(FIRE_BASE)
    expect(dispatched.indexOf(FIRE_PT.atRack)).toBeGreaterThanOrEqual(0)
    expect(dispatched.indexOf(FIRE_PT.atRack)).toBeLessThan(dispatched.indexOf(FIRE_PT.pickCo2))
  })

  // The time-dependence the plan warned about. A fast sweep finishes while the
  // fire still burns. confirmOut's enabledWhen (fire out) is what makes the
  // runner wait — the same gate the hotspot puts in front of a real trainee.
  it('waits for the fire to go out when the sweep is fast', () => {
    const run = perfectRun(FIRE_BASE, { sweepsPerSecond: 20 })
    expectPerfect(run)
    expect(flag(run.state.world, FIRE_W.fireOut)).toBe(true)
  })

  it('without that gate, the same run "passes" with the fire still burning', () => {
    const ungated: ModuleConfig = {
      ...FIRE_BASE,
      points: FIRE_BASE.points.map(({ enabledWhen: _e, ...point }) => point),
    }
    const run = perfectRun(ungated, { sweepsPerSecond: 20 })
    expect(run.state.status).toBe('passed')
    expect(flag(run.state.world, FIRE_W.fireOut)).toBe(false)
    expect(num(run.state.world, FIRE_W.fireIntensity)).toBeGreaterThan(1.5)
  })
})

describe('perfect run: the runner itself', () => {
  it('is deterministic', () => {
    expect(perfectRun(FIRE_BASE)).toEqual(perfectRun(FIRE_BASE))
  })

  it('reports where it got stuck instead of spinning', () => {
    const blocked: ModuleConfig = {
      ...LOTO_BASE,
      points: LOTO_BASE.points.map((p) =>
        p.id === PT.notice ? { ...p, enabledWhen: () => false } : p,
      ),
    }
    const run = perfectRun(blocked, { capMs: 5_000 })
    expect(run.state.status).toBe('running')
    expect(run.elapsedMs).toBe(5_000)
    expect(run.stuck).toContain(PT.notice)
  })
})
