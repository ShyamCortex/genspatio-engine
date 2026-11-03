/**
 * The catalogs, held to the code they describe.
 *
 * The Generator will choose assets, interactions and consequences from these
 * files, so a fictional entry (a renderer that does not exist, a consequence
 * nothing can show) would let it write a module that cannot work. Each test
 * compares the catalog with the REAL LOTO and Fire configs in both directions:
 * everything the modules use is listed, and everything listed is used.
 *
 * The Record<...> tables below make the compiler list the engine's own
 * unions. If the engine gains a sixth point kind or a fourth consequence, this
 * file stops compiling until the catalog is told about it.
 *
 * Villa is deliberately absent: it is construction, outside the Generator.
 */

import { describe, expect, it } from 'vitest'
import { MODULES } from '@modules/registry'
import type {
  ContinuousSpec,
  InteractionPoint,
  ModuleConfig,
  Severity,
  ToolConfig,
  ViolationRule,
} from '@engine/types/module'
import assets from './assets.json'
import interactions from './interactions.json'
import consequences from './consequences.json'

const POINT_KINDS: Record<InteractionPoint['kind'], true> = {
  button: true, lever: true, terminal: true, target: true, pickup: true,
}
const USE_MODES: Record<ToolConfig['useMode'], true> = {
  instant: true, aim: true, sweep: true, probe: true,
}
const CONTINUOUS_MODES: Record<ContinuousSpec['mode'], true> = { hold: true, sweep: true }
const CONSEQUENCES: Record<NonNullable<ViolationRule['consequence']>, true> = {
  arcFlash: true, alarm: true, warning: true,
}
const SEVERITIES: Record<Severity, true> = { fail: true, deduct: true, warn: true }
const TRIGGERS: Record<ViolationRule['trigger'], true> = { action: true, stepEnter: true, hazard: true }

const sorted = (xs: Iterable<string>) => [...new Set(xs)].sort()

const MODULE_IDS = ['loto', 'fire-response']
const modules: ModuleConfig[] = MODULE_IDS.map((id) => {
  const found = MODULES.find((m) => m.id === id)
  if (!found) throw new Error(`module ${id} is not discovered`)
  return found
})

describe('asset catalog', () => {
  it('has one entry per renderer key a module provides, and no others', () => {
    for (const m of modules) {
      const listed = assets.entries.filter((e) => e.module === m.id).map((e) => e.renderer)
      expect(sorted(listed), m.id).toEqual(sorted(Object.keys(m.scene.renderers)))
    }
    expect(assets.entries.map((e) => e.module)).toEqual(
      expect.not.arrayContaining(['villa-30x40-east']),
    )
  })

  it('gives every entry a unique id of the form module/renderer', () => {
    const ids = assets.entries.map((e) => e.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const e of assets.entries) expect(e.id).toBe(`${e.module}/${e.renderer}`)
  })

  it('lists exactly the objects that use each renderer, and every renderer is drawn', () => {
    for (const e of assets.entries) {
      const m = modules.find((c) => c.id === e.module)!
      const objects = m.scene.objects.filter((o) => o.renderer === e.renderer).map((o) => o.id)
      expect(objects.length, e.id).toBeGreaterThan(0)
      expect(e.objects, e.id).toEqual(objects)
    }
  })

  it('lists the points each renderer hosts, as the config has them', () => {
    for (const e of assets.entries) {
      const m = modules.find((c) => c.id === e.module)!
      const hostedBy = new Map(m.scene.objects.map((o) => [o.id, o.renderer]))
      const real = m.points
        .filter((p) => hostedBy.get(p.objectId) === e.renderer)
        .map((p) => ({ id: p.id, kind: p.kind, objectId: p.objectId, offset: p.offset }))
      expect(e.points, e.id).toEqual(real)
    }
  })

  it('records every point of both modules under some renderer', () => {
    for (const m of modules) {
      const listed = assets.entries.filter((e) => e.module === m.id).flatMap((e) => e.points.map((p) => p.id))
      expect(sorted(listed), m.id).toEqual(sorted(m.points.map((p) => p.id)))
    }
  })

  it('states affordances as the kinds of the points hosted', () => {
    for (const e of assets.entries) {
      expect(e.affordances, e.id).toEqual(sorted(e.points.map((p) => p.kind)))
    }
  })

  it("only names world keys the module seeds in initialWorld", () => {
    for (const e of assets.entries) {
      const m = modules.find((c) => c.id === e.module)!
      for (const key of e.worldKeys) {
        expect(key in m.procedure.initialWorld, `${e.id} reads "${key}"`).toBe(true)
      }
    }
  })
})

describe('interaction catalog', () => {
  const points = modules.flatMap((m) => m.points)
  const tools = modules.flatMap((m) => m.inventory?.tools ?? [])
  const continuous = modules.flatMap((m) =>
    m.procedure.steps.flatMap((s) => s.actions.flatMap((a) => (a.continuous ? [a.continuous.mode] : []))),
  )

  it('lists every point kind the modules use, and the engine has no kind it lacks', () => {
    const listed = interactions.pointKinds.used.map((k) => k.id)
    expect(sorted(listed)).toEqual(sorted(points.map((p) => p.kind)))
    expect(sorted(listed)).toEqual(sorted(Object.keys(POINT_KINDS)))
  })

  it('splits tool use modes into used and declared-but-unused, covering the type', () => {
    const used = interactions.toolUseModes.used.map((k) => k.id)
    const unused = interactions.toolUseModes.declaredNotUsed.map((k) => k.id)
    expect(sorted(used)).toEqual(sorted(tools.map((t) => t.useMode)))
    expect(used.filter((id) => unused.includes(id))).toEqual([])
    expect(sorted([...used, ...unused])).toEqual(sorted(Object.keys(USE_MODES)))
  })

  it('lists every continuous mode the modules use', () => {
    const listed = interactions.continuousModes.used.map((k) => k.id)
    expect(sorted(listed)).toEqual(sorted(continuous))
    expect(sorted(listed)).toEqual(sorted(Object.keys(CONTINUOUS_MODES)))
  })
})

describe('consequence catalog', () => {
  const rules = modules.flatMap((m) => m.procedure.rules)
  const shown = (r: ViolationRule) => r.consequence ?? consequences.defaultConsequence

  it('lists every consequence a rule can show, counting an omitted one as the default', () => {
    const listed = consequences.consequences.map((c) => c.id)
    expect(sorted(listed)).toEqual(sorted(rules.map(shown)))
    expect(sorted(listed)).toEqual(sorted(Object.keys(CONSEQUENCES)))
    expect(listed).toContain(consequences.defaultConsequence)
  })

  it('lists every severity the rules use', () => {
    const listed = consequences.severities.map((s) => s.id)
    expect(sorted(listed)).toEqual(sorted(rules.map((r) => r.severity)))
    expect(sorted(listed)).toEqual(sorted(Object.keys(SEVERITIES)))
  })

  it('lists every trigger the rules use', () => {
    const listed = consequences.triggers.map((t) => t.id)
    expect(sorted(listed)).toEqual(sorted(rules.map((r) => r.trigger)))
    expect(sorted(listed)).toEqual(sorted(Object.keys(TRIGGERS)))
  })

  it('lists exactly the consequence-and-severity pairs the rules use', () => {
    const pair = (c: string, s: string) => `${c}+${s}`
    expect(sorted(consequences.combinations.map((c) => pair(c.consequence, c.severity)))).toEqual(
      sorted(rules.map((r) => pair(shown(r), r.severity))),
    )
  })
})
