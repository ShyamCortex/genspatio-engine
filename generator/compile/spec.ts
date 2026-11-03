/**
 * Plan -> ModuleSpec, in plain code.
 *
 * The room is LOTO's, so almost all of a spec is copied from `loto.spec.json`:
 * the camera, all sixteen scene objects, the five standpoints and their graph,
 * the bounds and colliders, the starting world (every LOTO key, because the
 * renderers read those exact keys — the 0c catalog finding) and the inventory.
 * What the SOP decides is only:
 *
 *   steps   one per compiled IR step, in SOP order, holding the actions of the
 *           move it was placed on (copied from the room, ids and effects intact)
 *   points  only the ones those actions click
 *   rules   the room's own wrong-click rules that still make sense. A rule
 *           travels with the room when at least one point it watches is in the
 *           module: its `pointIn` list is cut down to the points that are, and
 *           a rule left watching nothing is dropped. `out-of-order` watches no
 *           point (it asks the engine) so it always stays. The two step-entry
 *           rules belong to LOTO's "do the work" step, which an SOP does not
 *           contain, so they go.
 *   scoring a hundred marks shared equally between the steps (the SOP does not
 *           weight its steps, so neither does the module), no quiz
 *
 * Text is not written here. Reused keys keep the room's own wording (and its
 * Telugu and Hindi) under the new module's namespace; new keys are the module
 * title lines and three per step, written by `text.ts`.
 *
 * Pure: no I/O, no model.
 */

import type { Cond, ModuleSpec } from '../../src/spec/schema'
import { ROOM, ROOM_MODULE, moveById, roomAction } from './moves'
import type { MoveId } from './moves'
import type { CompiledStep } from './plan'

export const SCORE_TOTAL = 100

export interface ReusedKey {
  /** The key as the new module uses it. */
  key: string
  /** The LOTO key its text (all three languages) is copied from. */
  from: string
}

export interface BuiltSpec {
  spec: ModuleSpec
  reused: ReusedKey[]
  /** The room's rules that did not make it into this module, with the reason. */
  droppedRules: { id: string; reason: string }[]
}

export const namespace = (moduleId: string) => `mod.${moduleId}`

/** Locale keys the text writer must fill for a step. */
export const stepKeys = (moduleId: string, stepId: string) => ({
  title: `${namespace(moduleId)}.step.${stepId}.title`,
  instruction: `${namespace(moduleId)}.step.${stepId}.instruction`,
  hint: `${namespace(moduleId)}.step.${stepId}.hint`,
})

export const titleKeys = (moduleId: string) => ({
  title: `${namespace(moduleId)}.title`,
  subtitle: `${namespace(moduleId)}.subtitle`,
  institute: `${namespace(moduleId)}.institute`,
})

/** Cuts every `pointIn` list down to `has`; null if a condition can then never hold. */
function pruneCond(cond: Cond, has: (pointId: string) => boolean): Cond | null {
  if ('pointIn' in cond) {
    const kept = cond.pointIn.filter(has)
    return kept.length > 0 ? { pointIn: kept } : null
  }
  if ('not' in cond) {
    const inner = pruneCond(cond.not, has)
    return inner && { not: inner }
  }
  if ('all' in cond) {
    const parts = cond.all.map((c) => pruneCond(c, has))
    return parts.some((p) => p === null) ? null : { all: parts as Cond[] }
  }
  if ('any' in cond) {
    const parts = cond.any.map((c) => pruneCond(c, has))
    return parts.some((p) => p === null) ? null : { any: parts as Cond[] }
  }
  return cond
}

/** Point ids a rule watches, anywhere in its condition. */
function watchedPoints(cond: Cond): string[] {
  if ('pointIn' in cond) return cond.pointIn
  if ('not' in cond) return watchedPoints(cond.not)
  if ('all' in cond) return cond.all.flatMap(watchedPoints)
  if ('any' in cond) return cond.any.flatMap(watchedPoints)
  return []
}

export function buildSpec(moduleId: string, compiled: CompiledStep[]): BuiltSpec {
  const T = namespace(moduleId)
  const reused = new Map<string, string>()
  const rename = (k: string): string => {
    if (!k.startsWith(`mod.${ROOM_MODULE}.`)) return k
    const key = `${T}${k.slice(`mod.${ROOM_MODULE}`.length)}`
    reused.set(key, k)
    return key
  }
  const clone = <V>(v: V): V => structuredClone(v)

  const moves = new Set<MoveId>(compiled.map((c) => c.move))

  // Steps and their actions -------------------------------------------------
  const marks = compiled.length > 0 ? Math.floor(SCORE_TOTAL / compiled.length) : 0
  const extra = compiled.length > 0 ? SCORE_TOTAL % compiled.length : 0

  const steps = compiled.map(({ step, move }, i): ModuleSpec['procedure']['steps'][number] => {
    const def = moveById(move)
    // Taking the tag off only makes sense if the module put one on.
    const actionIds = def.actionIds.filter((id) => id !== 'a-tag-remove' || moves.has('tag'))
    const actions = actionIds.map((id) => {
      const a = clone(roomAction(id))
      return { ...a, labelKey: rename(a.labelKey) }
    })
    const used = new Set(actions.flatMap((a) => [a.pointId, ...(a.altPointIds ?? [])]))
    const roomStep = ROOM.procedure.steps.find((s) => s.id === def.roomStepId)
    const focus = (roomStep?.focusPointIds ?? []).filter((p) => used.has(p))
    const keys = stepKeys(moduleId, step.id)
    return {
      id: step.id,
      titleKey: keys.title,
      instructionKey: keys.instruction,
      hintKey: keys.hint,
      ...(focus.length > 0 && { focusPointIds: focus }),
      points: marks + (i < extra ? 1 : 0),
      actions,
    }
  })

  // Points: exactly the ones an action clicks -------------------------------
  const pointIds = new Set(steps.flatMap((s) => s.actions.flatMap((a) => [a.pointId, ...(a.altPointIds ?? [])])))
  const points = ROOM.points
    .filter((p) => pointIds.has(p.id))
    .map((p) => ({ ...clone(p), labelKey: rename(p.labelKey) }))

  // Rules: the room's, cut to the points that are here ---------------------
  const droppedRules: BuiltSpec['droppedRules'] = []
  const rules: ModuleSpec['procedure']['rules'] = []
  for (const rule of ROOM.procedure.rules) {
    if (rule.trigger === 'stepEnter') {
      droppedRules.push({ id: rule.id, reason: 'belongs to the room\'s "do the work" step, which this SOP does not have' })
      continue
    }
    const pruned = pruneCond(rule.when, (id) => pointIds.has(id))
    if (pruned === null) {
      const watched = [...new Set(watchedPoints(rule.when))].join(', ')
      droppedRules.push({ id: rule.id, reason: `watches ${watched}, none of which is in this module` })
      continue
    }
    rules.push({ ...clone(rule), when: pruned, titleKey: rename(rule.titleKey), explanationKey: rename(rule.explanationKey) })
  }

  const keys = titleKeys(moduleId)
  const spec: ModuleSpec = {
    schemaVersion: 1,
    id: moduleId,
    titleKey: keys.title,
    subtitleKey: keys.subtitle,
    instituteLineKey: keys.institute,
    features: { quiz: false },
    scene: {
      camera: clone(ROOM.scene.camera),
      objects: ROOM.scene.objects.map((o) => ({
        ...clone(o),
        ...(o.labelKey && { labelKey: rename(o.labelKey) }),
      })),
    },
    points,
    procedure: { initialWorld: { ...ROOM.procedure.initialWorld }, steps, rules },
    quiz: [],
    scoring: { ...ROOM.scoring, total: SCORE_TOTAL, procedureWeight: SCORE_TOTAL, quizWeight: 0 },
    ...(ROOM.inventory && { inventory: clone(ROOM.inventory) }),
    ...(ROOM.stations && {
      stations: ROOM.stations.map((s) => ({ ...clone(s), labelKey: rename(s.labelKey) })),
    }),
    ...(ROOM.navGraph && { navGraph: clone(ROOM.navGraph) }),
    ...(ROOM.sceneBounds && { sceneBounds: clone(ROOM.sceneBounds) }),
    ...(ROOM.colliders && { colliders: clone(ROOM.colliders) }),
  }

  return {
    spec,
    reused: [...reused].map(([key, from]) => ({ key, from })),
    droppedRules,
  }
}
