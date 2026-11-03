/**
 * Repair — the only changes a language model may make to a module that failed
 * validation.
 *
 * The model is NOT asked to rewrite the spec. A 1,100-line JSON spec handed
 * back whole could change anything, quietly, including things that were right;
 * and every id, effect and rule in a module must come from the room (the
 * Phase 2 rule: never invented). So the model picks from five operations, and
 * this file carries each one out — or refuses it, saying why:
 *
 *   restore_point    put back a point the module lacks, copied from the room.
 *   restore_action   put back one of the room's actions into a step, at its
 *                    place in the room's order. Only an action of the move that
 *                    step was compiled from (review.json says which), so a step
 *                    cannot gain clicks that belong to a different job. Its point
 *                    comes with it if missing.
 *   remove_rule_ref  take a rule id out of a step's onEnterRuleIds.
 *   remove_rule      ask to delete a rule. NEVER carried out: a rule is a safety
 *                    consequence the room enforces, and a model that cannot fix
 *                    an issue must not fix it by removing the thing that reports
 *                    it. The request is refused and the module ends 'needs_human'
 *                    (retry.ts), so a person decides.
 *   flag_step        give up on one step: take it out of the module and list it
 *                    in review.json for a human, exactly as Compile flags the
 *                    steps it cannot place. The module keeps at least one step.
 *                    It is carried out so a person can see what was lost, but ANY
 *                    repair that removes a compiled step ends 'needs_human'
 *                    (retry.ts): a module that quietly stopped teaching a step
 *                    must never read as repaired.
 *
 * Order is not an operation at all. A module whose steps are out of the SOP's
 * order is fixed by CODE (`reorderToSopOrder`, called by retry.ts before any
 * model call): the right order is a fact in review.json, so there is nothing for
 * a model to decide, and letting it choose let it "fix" a wrong order by
 * deleting the step (Phase 4 live run).
 *
 * Everything an operation adds is the room's: ids, effects, conditions, and
 * the room's own en/te/hi text for any label it brings. A refused operation
 * changes nothing and its reason is fed back to the model on the next try.
 *
 * Every applied operation is written into review.json (validation.repairs), so
 * the person who signs the module off can see what the model changed and why.
 *
 * Pure: no I/O, no model. Returns a new module; the input is not mutated.
 */

import { z } from 'zod'
import type { LocaleCode } from '@engine/types/module'
import enRoom from '../../src/modules/loto/locales/en.json'
import teRoom from '../../src/modules/loto/locales/te.json'
import hiRoom from '../../src/modules/loto/locales/hi.json'
import type { ModuleSpec } from '../../src/spec/schema'
import { ROOM, ROOM_MODULE, moveById } from '../compile/moves'
import type { MoveId } from '../compile/moves'
import { namespace, stepKeys } from '../compile/spec'
import type { GeneratedModule } from './checks'

export const REPAIR_OPS = ['restore_point', 'restore_action', 'remove_rule_ref', 'remove_rule', 'flag_step'] as const

/**
 * One operation, flat: every field is always present, unused ones are "". A
 * flat object is the shape structured output handles most reliably; which
 * fields an op needs is checked here, in code.
 */
export const RepairOpSchema = z.object({
  op: z.enum(REPAIR_OPS),
  step_id: z.string(),
  action_id: z.string(),
  point_id: z.string(),
  rule_id: z.string(),
  reason: z.string(),
})
export type RepairOp = z.infer<typeof RepairOpSchema>

export interface RepairOutcome {
  module: GeneratedModule
  applied: RepairOp[]
  rejected: { op: RepairOp; why: string }[]
  /** Operations that mean "a person must decide": a refused rule deletion, or a step removal that was carried out. */
  needsPerson: { op: RepairOp; why: string }[]
}

const ROOM_LOCALES: Record<LocaleCode, Record<string, string>> = { en: enRoom, te: teRoom, hi: hiRoom }
const roomPoints = new Map(ROOM.points.map((p) => [p.id, p]))
const roomActions = new Map(ROOM.procedure.steps.flatMap((s) => s.actions.map((a) => [a.id, a] as const)))

class Refused extends Error {}
/** A refusal that also ends the repair: the model asked for something only a person may decide. */
class NeedsPerson extends Refused {}

export function applyRepair(module: GeneratedModule, ops: RepairOp[]): RepairOutcome {
  let current = structuredClone(module)
  const applied: RepairOp[] = []
  const rejected: RepairOutcome['rejected'] = []
  const needsPerson: RepairOutcome['needsPerson'] = []
  for (const op of ops) {
    // Each op works on its own copy, so a refusal half-way leaves nothing behind.
    const draft = structuredClone(current)
    try {
      applyOne(draft, op)
      current = draft
      applied.push(op)
      // The step is gone from the module (and listed in review.json), but the module no longer teaches it.
      if (op.op === 'flag_step') {
        needsPerson.push({ op, why: `step "${op.step_id.trim()}" was removed from the module; a repair that removes a compiled step always goes to a person` })
      }
    } catch (e) {
      if (!(e instanceof Refused)) throw e
      rejected.push({ op, why: e.message })
      if (e instanceof NeedsPerson) needsPerson.push({ op, why: e.message })
    }
  }
  return { module: current, applied, rejected, needsPerson }
}

function applyOne(m: GeneratedModule, op: RepairOp) {
  const need = (field: 'step_id' | 'action_id' | 'point_id' | 'rule_id') => {
    const v = op[field].trim()
    if (!v) throw new Refused(`${op.op} needs ${field}`)
    return v
  }
  if (op.op === 'restore_point') return restorePoint(m, need('point_id'))
  if (op.op === 'restore_action') return restoreAction(m, need('step_id'), need('action_id'))
  if (op.op === 'remove_rule_ref') return removeRuleRef(m, need('step_id'), need('rule_id'))
  if (op.op === 'remove_rule') return removeRule(m, need('rule_id'))
  return flagStep(m, need('step_id'), op.reason.trim() || 'no reason given')
}

/** The room's key `mod.loto.x` as this module names it, with the room's text copied in. */
function borrowKey(m: GeneratedModule, roomKey: string): string {
  const prefix = `mod.${ROOM_MODULE}.`
  if (!roomKey.startsWith(prefix)) return roomKey
  const key = `${namespace(m.spec.id)}.${roomKey.slice(prefix.length)}`
  for (const locale of ['en', 'te', 'hi'] as const) {
    if (key in m.locales[locale]) continue
    const text = ROOM_LOCALES[locale][roomKey]
    if (text === undefined) throw new Refused(`the room has no ${locale} text for "${roomKey}"`)
    m.locales[locale][key] = text
  }
  return key
}

function restorePoint(m: GeneratedModule, pointId: string) {
  const roomPoint = roomPoints.get(pointId)
  if (!roomPoint) throw new Refused(`point "${pointId}" is not in the room, so it cannot be restored`)
  if (m.spec.points.some((p) => p.id === pointId)) throw new Refused(`point "${pointId}" is already in the module`)
  const point = { ...structuredClone(roomPoint), labelKey: borrowKey(m, roomPoint.labelKey) }
  // Keep the room's order, so a restored module reads like a compiled one.
  const order = (id: string) => ROOM.points.findIndex((p) => p.id === id)
  m.spec.points.push(point)
  m.spec.points.sort((a, b) => order(a.id) - order(b.id))
}

function stepOf(m: GeneratedModule, stepId: string) {
  const step = m.spec.procedure.steps.find((s) => s.id === stepId)
  if (!step) throw new Refused(`step "${stepId}" is not in the module`)
  return step
}

function restoreAction(m: GeneratedModule, stepId: string, actionId: string) {
  const step = stepOf(m, stepId)
  const moveId = m.review?.steps.find((s) => s.irStepId === stepId)?.move?.id as MoveId | undefined
  if (!moveId) throw new Refused(`review.json does not say which move step "${stepId}" was compiled from`)
  const move = moveById(moveId)
  if (!move.actionIds.includes(actionId)) {
    throw new Refused(`action "${actionId}" is not part of move "${moveId}" (${move.actionIds.join(', ')}), so it cannot go in step "${stepId}"`)
  }
  if (step.actions.some((a) => a.id === actionId)) throw new Refused(`step "${stepId}" already has action "${actionId}"`)
  const roomAction = roomActions.get(actionId)!
  const action = { ...structuredClone(roomAction), labelKey: borrowKey(m, roomAction.labelKey) }
  const order = (id: string) => move.actionIds.indexOf(id)
  step.actions.push(action)
  step.actions.sort((a, b) => order(a.id) - order(b.id))
  for (const id of [action.pointId, ...(action.altPointIds ?? [])]) {
    if (!m.spec.points.some((p) => p.id === id)) restorePoint(m, id)
  }
}

function removeRuleRef(m: GeneratedModule, stepId: string, ruleId: string) {
  const step = stepOf(m, stepId)
  if (!step.onEnterRuleIds?.includes(ruleId)) throw new Refused(`step "${stepId}" does not name rule "${ruleId}"`)
  step.onEnterRuleIds = step.onEnterRuleIds.filter((id) => id !== ruleId)
  if (step.onEnterRuleIds.length === 0) delete step.onEnterRuleIds
}

function removeRule(m: GeneratedModule, ruleId: string): never {
  if (!m.spec.procedure.rules.some((r) => r.id === ruleId)) throw new Refused(`rule "${ruleId}" is not in the module`)
  throw new NeedsPerson(`rule "${ruleId}" is a safety rule and is never deleted by a repair; a person must decide`)
}

/** Each step title starts with the module's own step number ("3. ..."): make them match the order the steps are in now. */
function renumberTitles(m: GeneratedModule) {
  for (const locale of ['en', 'te', 'hi'] as const) {
    const bundle = m.locales[locale]
    m.spec.procedure.steps.forEach((s, i) => {
      const k = stepKeys(m.spec.id, s.id).title
      if (bundle[k] !== undefined) bundle[k] = bundle[k].replace(/^\d+\.\s*/, `${i + 1}. `)
    })
  }
}

/**
 * Fix a wrong step order by code: put the module's steps into the SOP's order.
 * review.json keeps each step's place in the SOP (the IR's `order`); the steps
 * that have an entry there are re-sorted among the slots they already occupy
 * (stable, so equal places keep their order), and any step review.json does not
 * list stays where it is. Titles are renumbered in every language. Nothing is
 * added or removed, so no step can be lost by this. No model is involved.
 * Pure: returns a new module; `moved` is false when nothing was out of order.
 */
export function reorderToSopOrder(module: GeneratedModule): { module: GeneratedModule; moved: boolean; from: string[]; to: string[] } {
  const m = structuredClone(module)
  const from = m.spec.procedure.steps.map((s) => s.id)
  if (!m.review) return { module: m, moved: false, from, to: from }
  const place = new Map(m.review.steps.map((s) => [s.irStepId, s.order]))
  const steps = m.spec.procedure.steps
  const slots = steps.flatMap((s, i) => (place.has(s.id) ? [i] : []))
  const sorted = slots.map((i) => steps[i]).sort((a, b) => place.get(a.id)! - place.get(b.id)!)
  slots.forEach((slot, k) => (steps[slot] = sorted[k]))
  const to = steps.map((s) => s.id)
  const moved = to.some((id, i) => id !== from[i])
  if (moved) renumberTitles(m)
  return { module: m, moved, from, to }
}

function flagStep(m: GeneratedModule, stepId: string, reason: string) {
  stepOf(m, stepId)
  const steps = m.spec.procedure.steps
  if (steps.length === 1) throw new Refused(`step "${stepId}" is the module's only step; flagging it leaves no module`)
  m.spec.procedure.steps = steps.filter((s) => s.id !== stepId)

  // Its words go, and the steps after it are renumbered in every language.
  const keys = stepKeys(m.spec.id, stepId)
  for (const locale of ['en', 'te', 'hi'] as const) for (const k of Object.values(keys)) delete m.locales[locale][k]
  renumberTitles(m)

  const review = m.review
  if (!review) return
  const entry = review.steps.find((s) => s.irStepId === stepId)
  if (!entry) return
  const flaggedReason = `Removed after validation: ${reason}`
  entry.status = 'flagged'
  delete entry.move
  entry.flag = { reason: flaggedReason, suggestedAssets: [] }
  review.flagForManualAuthoring.push({
    irStepId: entry.irStepId,
    order: entry.order,
    verb: entry.verb,
    action: entry.action,
    sourceQuote: entry.sourceQuote,
    reason: flaggedReason,
    suggestedAssets: [],
  })
  review.flagForManualAuthoring.sort((a, b) => a.order - b.order)
  review.summary = {
    irSteps: review.summary.irSteps,
    compiled: review.steps.filter((s) => s.status === 'compiled').length,
    flagged: review.steps.filter((s) => s.status === 'flagged').length,
  }
}

/** What the model is shown about the module, so its ops can name real things. */
export function repairContext(m: GeneratedModule) {
  const spec: ModuleSpec = m.spec
  const inModule = new Set(spec.points.map((p) => p.id))
  return {
    steps: spec.procedure.steps.map((s) => {
      const moveId = m.review?.steps.find((r) => r.irStepId === s.id)?.move?.id as MoveId | undefined
      const move = moveId ? moveById(moveId) : undefined
      const has = new Set(s.actions.map((a) => a.id))
      return {
        id: s.id,
        move: move ? { id: move.id, summary: move.summary } : null,
        actions: s.actions.map((a) => ({ id: a.id, point_id: a.pointId })),
        on_enter_rule_ids: s.onEnterRuleIds ?? [],
        room_actions_of_its_move: (move?.actionIds ?? []).map((id) => {
          const a = roomActions.get(id)!
          return { id, point_id: a.pointId, effect: a.effect ?? {}, in_this_step: has.has(id) }
        }),
      }
    }),
    rules: spec.procedure.rules.map((r) => ({ id: r.id, trigger: r.trigger, severity: r.severity })),
    points_in_module: spec.points.map((p) => p.id),
    room_points_not_in_module: ROOM.points
      .filter((p) => !inModule.has(p.id))
      .map((p) => ({ id: p.id, label: (enRoom as Record<string, string>)[p.labelKey] ?? p.labelKey })),
  }
}
