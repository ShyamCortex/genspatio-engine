/**
 * validateModuleConfig — the load-time check every module passes through.
 *
 * Before this, nothing checked a module outside the test suite: a renderer key
 * with no renderer drew nothing, a rule id a step could not find was skipped,
 * a missing translation showed its raw key. Each of those is a scene that is
 * quietly WRONG rather than visibly broken, and a trainee cannot tell the
 * difference. A generated module makes them likely, so main.tsx now runs this
 * before the first render and shows the list instead of the scene.
 *
 * Three layers, each a list of plain sentences (empty = valid):
 *   1. Zod over the data fields (ModuleConfigSchema). If the shape is wrong,
 *      stop here — reference checks over a malformed config only add noise.
 *   2. Every id reference resolves: objects, points, steps, rules, stations,
 *      tools, sounds, and every locale key the procedure names.
 *   3. The engine's own validateFeatures() and validateNavigation().
 *
 * It reads the config and nothing else, so it runs on hand-written LOTO and
 * Fire exactly as on a hydrated spec. What it cannot see is inside closures;
 * for a spec, hydrate.ts's specIssues() covers that half.
 */

import type { ModuleConfig } from '@engine/types/module'
import { validateFeatures } from '@engine/types/module'
import { validateNavigation } from '@engine/nav/graph'
import { ModuleConfigSchema } from './schema'
import { formatZodIssues } from './hydrate'

function duplicates(ids: string[]): string[] {
  const seen = new Set<string>()
  const dupes = new Set<string>()
  for (const id of ids) (seen.has(id) ? dupes : seen).add(id)
  return [...dupes]
}

export function validateModuleConfig(config: ModuleConfig): string[] {
  const parsed = ModuleConfigSchema.safeParse(config)
  if (!parsed.success) return formatZodIssues(parsed.error)

  const issues: string[] = []
  const { steps, rules, initialWorld } = config.procedure

  const objectIds = new Set(config.scene.objects.map((o) => o.id))
  const pointIds = new Set(config.points.map((p) => p.id))
  const rulesById = new Map(rules.map((r) => [r.id, r]))

  const unique = (what: string, ids: string[]) => {
    for (const id of duplicates(ids)) issues.push(`duplicate ${what} id "${id}"`)
  }
  unique('object', config.scene.objects.map((o) => o.id))
  unique('point', config.points.map((p) => p.id))
  unique('step', steps.map((s) => s.id))
  unique('action', steps.flatMap((s) => s.actions.map((a) => a.id)))
  unique('rule', rules.map((r) => r.id))
  unique('quiz question', config.quiz.map((q) => q.id))
  for (const q of config.quiz) {
    const correct = q.options.filter((o) => o.correct).length
    if (correct !== 1) issues.push(`quiz ${q.id} has ${correct} correct options; it needs exactly 1`)
  }

  const point = (id: string, where: string) => {
    if (!pointIds.has(id)) issues.push(`${where} names point "${id}", which does not exist`)
  }
  const object = (id: string, where: string) => {
    if (!objectIds.has(id)) issues.push(`${where} names object "${id}", which does not exist`)
  }

  // --- Scene --------------------------------------------------------------
  for (const o of config.scene.objects) {
    if (!(o.renderer in config.scene.renderers)) {
      issues.push(`object ${o.id} uses renderer "${o.renderer}", which this module does not provide`)
    }
  }
  for (const p of config.points) object(p.objectId, `point ${p.id}`)

  // --- Procedure ----------------------------------------------------------
  for (const step of steps) {
    for (const id of step.focusPointIds ?? []) point(id, `step ${step.id} focusPointIds`)
    if (step.inspect) object(step.inspect.objectId, `step ${step.id} inspect`)
    for (const ruleId of step.onEnterRuleIds ?? []) {
      const rule = rulesById.get(ruleId)
      if (!rule) issues.push(`step ${step.id} onEnterRuleIds names rule "${ruleId}", which does not exist`)
      else if (rule.trigger !== 'stepEnter') {
        issues.push(`step ${step.id} onEnterRuleIds names rule "${ruleId}", whose trigger is "${rule.trigger}", not "stepEnter"`)
      }
    }
    for (const a of step.actions) {
      point(a.pointId, `action ${a.id}`)
      for (const id of a.altPointIds ?? []) point(id, `action ${a.id} altPointIds`)
      if (a.continuous?.targetPointId) point(a.continuous.targetPointId, `action ${a.id} continuous.targetPointId`)
    }
  }

  for (const hazard of config.hazards ?? []) {
    if (!(hazard.key in initialWorld)) {
      issues.push(`hazard ${hazard.id} key "${hazard.key}" is not seeded in initialWorld`)
    }
    for (const t of hazard.thresholds ?? []) {
      if (!t.ruleId) continue
      const rule = rulesById.get(t.ruleId)
      if (!rule) issues.push(`hazard ${hazard.id} threshold ${t.id} names rule "${t.ruleId}", which does not exist`)
      else if (rule.trigger !== 'hazard') {
        issues.push(`hazard ${hazard.id} threshold ${t.id} names rule "${t.ruleId}", whose trigger is "${rule.trigger}", not "hazard"`)
      }
    }
  }

  // --- Inventory and sounds ----------------------------------------------
  if (config.inventory) {
    if (!(config.inventory.equippedKey in initialWorld)) {
      issues.push(`inventory.equippedKey "${config.inventory.equippedKey}" is not seeded in initialWorld`)
    }
    unique('tool', config.inventory.tools.map((t) => t.id))
    for (const t of config.inventory.tools) if (t.attachTo) object(t.attachTo, `tool ${t.id} attachTo`)
  }
  const events = config.audio?.events
  for (const [id, sound] of Object.entries(events?.onPoint ?? {})) {
    point(id, 'audio.events.onPoint')
    if (sound.atPointId) point(sound.atPointId, `audio.events.onPoint.${id} atPointId`)
  }
  for (const [id, sound] of Object.entries(events?.onRule ?? {})) {
    if (!rulesById.has(id)) issues.push(`audio.events.onRule names rule "${id}", which does not exist`)
    if (sound.atPointId) point(sound.atPointId, `audio.events.onRule.${id} atPointId`)
  }

  // --- Locale keys the procedure names (a missing one shows its raw key) ---
  const en = config.locales.en
  const keys: [string | undefined, string][] = [
    [config.titleKey, 'titleKey'],
    [config.subtitleKey, 'subtitleKey'],
    [config.instituteLineKey, 'instituteLineKey'],
  ]
  for (const o of config.scene.objects) keys.push([o.labelKey, `object ${o.id}`])
  for (const p of config.points) keys.push([p.labelKey, `point ${p.id}`])
  for (const s of steps) {
    keys.push([s.titleKey, `step ${s.id}`], [s.instructionKey, `step ${s.id}`], [s.hintKey, `step ${s.id}`])
    for (const a of s.actions) keys.push([a.labelKey, `action ${a.id}`])
  }
  for (const r of rules) keys.push([r.titleKey, `rule ${r.id}`], [r.explanationKey, `rule ${r.id}`])
  for (const q of config.quiz) {
    keys.push([q.promptKey, `quiz ${q.id}`])
    for (const o of q.options) keys.push([o.labelKey, `quiz ${q.id}`], [o.feedbackKey, `quiz ${q.id}`])
  }
  for (const s of config.stations ?? []) keys.push([s.labelKey, `station ${s.id}`])
  for (const [k, where] of keys) {
    if (k && !(k in en)) issues.push(`${where} uses locale key "${k}", which en does not define`)
  }

  // --- The engine's own checks ---------------------------------------------
  issues.push(...validateFeatures(config), ...validateNavigation(config))
  return issues
}
