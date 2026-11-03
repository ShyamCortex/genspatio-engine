/**
 * The load-time check, held to its two promises: every module the build
 * discovers passes it untouched, and each kind of broken reference it exists
 * to catch is caught with a sentence that names the thing that is wrong.
 */

import { describe, expect, it } from 'vitest'
import { MODULES } from '@modules/registry'
import type { ModuleConfig } from '@engine/types/module'
import lotoModule from '@modules/loto'
import { validateModuleConfig } from './validate'

describe.each(MODULES.map((m) => [m.id, m] as [string, ModuleConfig]))(
  'validateModuleConfig: %s',
  (_id, config) => {
    it('passes as written', () => {
      expect(validateModuleConfig(config)).toEqual([])
    })
  },
)

it('covers LOTO and Fire by name, not only by discovery', () => {
  expect(MODULES.map((m) => m.id)).toEqual(expect.arrayContaining(['loto', 'fire-response']))
})

/** LOTO with one thing changed, deep enough that nothing shared is mutated. */
function broken(change: (c: ModuleConfig) => void): ModuleConfig {
  const config: ModuleConfig = {
    ...lotoModule,
    scene: { ...lotoModule.scene, objects: lotoModule.scene.objects.map((o) => ({ ...o })) },
    points: lotoModule.points.map((p) => ({ ...p })),
    quiz: lotoModule.quiz.map((q) => ({ ...q, options: q.options.map((o) => ({ ...o })) })),
    procedure: {
      ...lotoModule.procedure,
      steps: lotoModule.procedure.steps.map((s) => ({ ...s, actions: s.actions.map((a) => ({ ...a })) })),
      rules: lotoModule.procedure.rules.map((r) => ({ ...r })),
    },
  }
  change(config)
  return config
}

describe('validateModuleConfig catches', () => {
  it('an action on a point that does not exist', () => {
    const issues = validateModuleConfig(broken((c) => (c.procedure.steps[0].actions[0].pointId = 'noticeBored')))
    expect(issues).toContainEqual(expect.stringContaining('names point "noticeBored", which does not exist'))
  })

  it('a renderer key the module does not provide', () => {
    const issues = validateModuleConfig(broken((c) => (c.scene.objects[1].renderer = 'turbine')))
    expect(issues).toContainEqual(expect.stringContaining('renderer "turbine"'))
  })

  it('a point hung on a missing object', () => {
    const issues = validateModuleConfig(broken((c) => (c.points[0].objectId = 'ghost')))
    expect(issues).toContainEqual(expect.stringContaining('names object "ghost"'))
  })

  it('an onEnter rule that is missing or has the wrong trigger', () => {
    const issues = validateModuleConfig(
      broken((c) => {
        c.procedure.steps[6].onEnterRuleIds = ['no-such-rule', 'live-work']
      }),
    )
    expect(issues).toContainEqual(expect.stringContaining('rule "no-such-rule", which does not exist'))
    expect(issues).toContainEqual(expect.stringContaining('rule "live-work", whose trigger is "action"'))
  })

  it('a duplicate id', () => {
    const issues = validateModuleConfig(broken((c) => (c.points[1].id = c.points[0].id)))
    expect(issues).toContainEqual(expect.stringContaining('duplicate point id'))
  })

  it('a quiz question with two correct options', () => {
    const issues = validateModuleConfig(
      broken((c) => {
        const wrong = c.quiz[0].options.find((o) => !o.correct)
        if (wrong) wrong.correct = true
      }),
    )
    expect(issues).toContainEqual(`quiz ${lotoModule.quiz[0].id} has 2 correct options; it needs exactly 1`)
  })

  it('a locale key en does not define', () => {
    const issues = validateModuleConfig(broken((c) => (c.procedure.steps[0].hintKey = 'mod.loto.nope')))
    expect(issues).toContainEqual(expect.stringContaining('"mod.loto.nope"'))
  })

  it('a malformed data field, by path', () => {
    const issues = validateModuleConfig(
      broken((c) => {
        ;(c.points[0] as { kind: string }).kind = 'knob'
      }),
    )
    expect(issues[0]).toMatch(/^points\.0\.kind: /)
  })

  it('a rule with no condition', () => {
    const issues = validateModuleConfig(
      broken((c) => {
        delete (c.procedure.rules[0] as Partial<ModuleConfig['procedure']['rules'][0]>).when
      }),
    )
    expect(issues[0]).toMatch(/^procedure\.rules\.0\.when: /)
  })
})
