/**
 * LOTO-as-spec is LOTO.
 *
 * src/spec/loto.spec.json is LOTO's procedure written in the spec language.
 * These tests hold the hydrated spec to the hand-written config on everything
 * the engine can observe:
 *
 *   - the data is the same data (every field, functions aside);
 *   - every scenario in modules/loto/config/procedure.test.ts, replayed
 *     through both, gives identical ProcedureStates and outcomes after EVERY
 *     click, in Practice/Test and in Learn;
 *   - beyond those scenarios, every single wrong click at every point of the
 *     correct run, followed by the rest of the run, does too;
 *   - in every world any of that reaches, every point's visibleWhen and
 *     enabledWhen and every action's skipWhen answer the same.
 *
 * Then the other half of the contract: the spec language refuses what it
 * cannot express faithfully, with a sentence a person can act on.
 */

import { describe, expect, it } from 'vitest'
import { ENFORCE_POLICY, LEARN_POLICY, applyAction, startProcedure } from '@engine/machine/procedure'
import type { Policy, Transition } from '@engine/machine/procedure'
import { scoreAttempt } from '@engine/machine/scoring'
import type { ModuleConfig } from '@engine/types/module'
import type { World } from '@engine/types/world'
import { LOTO_BASE } from '@modules/loto/config/base'
import { PT } from '@modules/loto/config/ids'
import lotoSpecJson from './loto.spec.json'
import { SpecError, compileCond, hydrateSpec } from './hydrate'
import type { Cond } from './schema'

const assets = {
  locales: LOTO_BASE.locales,
  presentation: {
    scene: (({ camera: _c, objects: _o, renderers: _r, ...look }) => look)(LOTO_BASE.scene),
    environment: LOTO_BASE.environment,
    ambient: LOTO_BASE.ambient,
    audio: LOTO_BASE.audio,
    tour: LOTO_BASE.tour,
  },
}
const hydrated = hydrateSpec(lotoSpecJson, LOTO_BASE.scene.renderers, assets)

/** A fresh, mutable copy of the spec JSON for the negative tests. */
const specCopy = () => JSON.parse(JSON.stringify(lotoSpecJson))

// ---------------------------------------------------------------------------
// The scenarios of modules/loto/config/procedure.test.ts, as data
// ---------------------------------------------------------------------------

const CORRECT_RUN: string[] = [
  PT.notice, PT.stopButton, PT.isolatorHandle,
  PT.haspPickup, PT.haspTarget, PT.padlockPickup, PT.padlockTarget,
  PT.tagPickup, PT.tagTarget,
  PT.testerPickup, PT.provingTerminals, PT.panelTerminals, PT.provingTerminals,
  PT.contactorTarget,
  PT.tagTarget, PT.padlockTarget, PT.haspTarget, PT.isolatorHandle, PT.startButton, PT.allClear,
]
const upTo = (point: string) => CORRECT_RUN.slice(0, CORRECT_RUN.indexOf(point))

const SCENARIOS: Record<string, string[]> = {
  'correct run': CORRECT_RUN,
  'live work before isolating': [PT.notice, PT.stopButton, PT.contactorTarget],
  'arc flash: isolated, not proved': [...upTo(PT.testerPickup), PT.contactorTarget],
  'work after proving dead': [...upTo(PT.contactorTarget), PT.contactorTarget],
  'panel probed with tester in hand': [...upTo(PT.panelTerminals), PT.panelTerminals],
  'unproved tester': [...upTo(PT.provingTerminals), PT.panelTerminals],
  'unproved tester, recovered': [
    ...upTo(PT.provingTerminals),
    PT.panelTerminals, PT.provingTerminals, PT.panelTerminals, PT.provingTerminals,
  ],
  'skipped lock': [
    PT.notice, PT.stopButton, PT.isolatorHandle, PT.tagPickup, PT.tagTarget,
    PT.testerPickup, PT.provingTerminals, PT.panelTerminals, PT.provingTerminals,
  ],
  'skipped tag, to work': [
    PT.notice, PT.stopButton, PT.isolatorHandle,
    PT.haspPickup, PT.haspTarget, PT.padlockPickup, PT.padlockTarget,
    PT.testerPickup, PT.provingTerminals, PT.panelTerminals, PT.provingTerminals,
  ],
  'isolator closed while locked': [...upTo(PT.tagPickup), PT.isolatorHandle],
  'restart while locked': [...upTo(PT.tagPickup), PT.startButton],
  'skipped tag, handed back': [
    PT.notice, PT.stopButton, PT.isolatorHandle,
    PT.haspPickup, PT.haspTarget, PT.padlockPickup, PT.padlockTarget,
    PT.testerPickup, PT.provingTerminals, PT.panelTerminals, PT.provingTerminals,
    PT.contactorTarget,
    PT.padlockTarget, PT.haspTarget, PT.isolatorHandle, PT.startButton, PT.allClear,
  ],
  'isolated before stopping': [PT.notice, PT.isolatorHandle],
  'inert click': [PT.notice, 'somethingInert'],
  'learn: three mistakes': [PT.contactorTarget, PT.startButton, PT.panelTerminals],
  'messy attempt': [
    PT.notice, PT.isolatorHandle,
    PT.haspPickup, PT.haspTarget, PT.padlockPickup, PT.padlockTarget,
    PT.startButton,
    PT.tagPickup, PT.tagTarget,
    PT.testerPickup, PT.provingTerminals, PT.panelTerminals, PT.provingTerminals,
    PT.contactorTarget,
  ],
}

// ---------------------------------------------------------------------------

/** Every transition of a run, start included. */
function trace(config: ModuleConfig, points: string[], policy: Policy): Transition[] {
  const transitions: Transition[] = [startProcedure(config, 0)]
  for (const [i, pointId] of points.entries()) {
    const prev = transitions[transitions.length - 1].state
    transitions.push(applyAction(config, prev, { pointId, at: (i + 1) * 1000 }, policy))
  }
  return transitions
}

/** Every distinct world reached across all the runs below, for the predicate check. */
const worldsSeen = new Map<string, World>()

function expectSameRun(points: string[], policy: Policy) {
  const expected = trace(LOTO_BASE, points, policy)
  const actual = trace(hydrated, points, policy)
  expect(actual).toEqual(expected)
  const final = expected[expected.length - 1].state
  expect(scoreAttempt(hydrated, actual[actual.length - 1].state, null)).toEqual(
    scoreAttempt(LOTO_BASE, final, null),
  )
  for (const t of expected) worldsSeen.set(JSON.stringify(t.state.world), t.state.world)
}

const POLICIES: [string, Policy][] = [
  ['enforce', ENFORCE_POLICY],
  ['learn', LEARN_POLICY],
]

describe('LOTO-as-spec: the data', () => {
  it('hydrates to the same data as the hand-written config, functions aside', () => {
    const asData = (c: ModuleConfig) => JSON.parse(JSON.stringify(c))
    expect(asData(hydrated)).toEqual(asData(LOTO_BASE))
  })

  it('has a closure exactly where the hand-written config has one', () => {
    const fnKeys = (o: object) =>
      Object.entries(o)
        .filter(([, v]) => typeof v === 'function')
        .map(([k]) => k)
        .sort()
    const pairs: [object, object][] = [
      ...LOTO_BASE.points.map((p, i): [object, object] => [p, hydrated.points[i]]),
      ...LOTO_BASE.procedure.steps.flatMap((s, i) =>
        s.actions.map((a, j): [object, object] => [a, hydrated.procedure.steps[i].actions[j]]),
      ),
      ...LOTO_BASE.procedure.rules.map((r, i): [object, object] => [r, hydrated.procedure.rules[i]]),
    ]
    for (const [hand, spec] of pairs) expect(fnKeys(spec)).toEqual(fnKeys(hand))
  })
})

describe.each(POLICIES)('LOTO-as-spec behaves identically (%s)', (_name, policy) => {
  it.each(Object.entries(SCENARIOS))('scenario: %s', (_title, points) => {
    expectSameRun(points, policy)
  })

  it('for every single wrong click at every point of the correct run', () => {
    const candidates = [...LOTO_BASE.points.map((p) => p.id), 'somethingInert']
    for (let k = 0; k <= CORRECT_RUN.length; k++) {
      for (const wrong of candidates) {
        expectSameRun([...CORRECT_RUN.slice(0, k), wrong, ...CORRECT_RUN.slice(k)], policy)
      }
    }
  })
})

describe('LOTO-as-spec: predicates', () => {
  // Runs after the replay suites above have filled worldsSeen (file order).
  it('answer the same in every world the runs reached', () => {
    expect(worldsSeen.size).toBeGreaterThan(50)
    for (const world of worldsSeen.values()) {
      LOTO_BASE.points.forEach((hand, i) => {
        const spec = hydrated.points[i]
        expect(spec.visibleWhen?.(world), `${hand.id} visibleWhen`).toBe(hand.visibleWhen?.(world))
        expect(spec.enabledWhen?.(world), `${hand.id} enabledWhen`).toBe(hand.enabledWhen?.(world))
      })
      LOTO_BASE.procedure.steps.forEach((step, i) =>
        step.actions.forEach((hand, j) => {
          const spec = hydrated.procedure.steps[i].actions[j]
          expect(spec.skipWhen?.(world), `${hand.id} skipWhen`).toBe(hand.skipWhen?.(world))
        }),
      )
    }
  })
})

// ---------------------------------------------------------------------------

describe('the condition language', () => {
  const world: World = { on: true, off: false, n: 3, s: 'x' }
  const check = (cond: Cond, env: Parameters<ReturnType<typeof compileCond>>[0] = { world }) =>
    compileCond(cond)(env)

  it('reads flags and literals strictly', () => {
    expect(check({ flag: 'on' })).toBe(true)
    expect(check({ flag: 'n' })).toBe(false) // a number is not a flag
    expect(check({ flag: 'missing' })).toBe(false)
    expect(check({ eq: ['s', 'x'] })).toBe(true)
    expect(check({ eq: ['missing', ''] })).toBe(false) // a missing key equals nothing
  })

  it('combines, with the empty cases a logician would expect', () => {
    expect(check({ not: { flag: 'off' } })).toBe(true)
    expect(check({ all: [] })).toBe(true)
    expect(check({ any: [] })).toBe(false)
    expect(check({ all: [{ flag: 'on' }, { eq: ['n', 3] }] })).toBe(true)
    expect(check({ any: [{ flag: 'off' }, { flag: 'missing' }] })).toBe(false)
  })

  it('compares numbers only', () => {
    expect(check({ cmp: ['n', '>=', 3] })).toBe(true)
    expect(check({ cmp: ['n', '<', 3] })).toBe(false)
    expect(check({ cmp: ['s', '<', 3] })).toBe(false)
  })

  it('sees the click only where there is one', () => {
    expect(check({ pointIn: ['a'] })).toBe(false)
    expect(check({ pointIn: ['a', 'b'] }, { world, action: { pointId: 'b' } })).toBe(true)
    expect(check({ matchesOtherStep: true }, { world, matchesOtherStep: true })).toBe(true)
    expect(check({ matchesOtherStep: true })).toBe(false)
  })
})

describe('hydrateSpec refuses what it cannot compile faithfully', () => {
  const hydrate = (spec: unknown) => () => hydrateSpec(spec, {}, assets)

  it('a spec that does not parse, by path', () => {
    const spec = specCopy()
    spec.points[0].kind = 'knob'
    spec.procedure.rules[0].when = { flagg: 'x' }
    expect(hydrate(spec)).toThrow(SpecError)
    try {
      hydrate(spec)()
    } catch (error) {
      const { issues, moduleId } = error as SpecError
      expect(moduleId).toBe('loto')
      expect(issues.some((i) => i.startsWith('points.0.kind: '))).toBe(true)
      expect(issues.some((i) => i.startsWith('procedure.rules.0.when: '))).toBe(true)
    }
  })

  it('an unknown key, which in machine-written JSON is a typo', () => {
    const spec = specCopy()
    spec.points[0].visibleWhn = { flag: 'notified' }
    expect(hydrate(spec)).toThrow(/visibleWhn/)
  })

  it('a schema version it does not know', () => {
    expect(hydrate({ ...specCopy(), schemaVersion: 2 })).toThrow(/schemaVersion/)
  })

  it('a condition or effect on a world key nobody seeds', () => {
    const spec = specCopy()
    spec.procedure.rules[6].when = { not: { flag: 'lockAplied' } }
    spec.procedure.steps[0].actions[0].effect = { notifed: true }
    expect(hydrate(spec)).toThrow(/reads world key "lockAplied"/)
    expect(hydrate(spec)).toThrow(/writes world key "notifed"/)
  })

  it('a click condition where there is no click', () => {
    const spec = specCopy()
    spec.points[4].visibleWhen = { pointIn: ['notice'] }
    expect(hydrate(spec)).toThrow(/always false outside an action rule/)
  })

  it('a pointIn naming a point that does not exist', () => {
    const spec = specCopy()
    spec.procedure.rules[0].when = { pointIn: ['panelTerminal'] }
    expect(hydrate(spec)).toThrow(/names point "panelTerminal"/)
  })

  it('but leaves dangling ids outside conditions to validateModuleConfig', () => {
    const spec = specCopy()
    spec.procedure.steps[0].actions[0].pointId = 'noticeBored'
    expect(hydrate(spec)).not.toThrow()
  })
})
