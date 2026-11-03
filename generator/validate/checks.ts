/**
 * Validate — does a generated module actually work, before anyone sees it?
 *
 * Compile (Phase 2) builds a module from parts of a room that are known to
 * work, but "built from good parts" is not "works". A step can end up needing a
 * point the module dropped, a rule can name a step-entry rule that is gone, a
 * gate can wait for a world value no action ever sets. Each of those plays as a
 * scene that is quietly WRONG — and the 0a finding is worse: a spec that fails
 * Zod or reads an unseeded world key throws at import, and in dev that error
 * screen replaces EVERY module. So nothing reaches src/modules/ until it passes
 * this file.
 *
 * Eight checks, each a list of plain sentences (empty = pass):
 *
 *   schema        the spec parses as a ModuleSpec (Zod). If not, stop: the other
 *                 checks would only describe the same broken shape again.
 *   references    every id a spec names resolves (specIssues, then hydration in
 *                 LOTO's room and validateModuleConfig, the load-time check);
 *                 en/te/hi have the same keys, none empty (the contract tests
 *                 demand it); no step-entry rule that no step names (it could
 *                 never fire, so it is dangling).
 *   catalog       every renderer and every asset review.json names is in
 *                 assets.json, every point kind in interactions.json.
 *   quotes        every step in review.json carries a quote that is in the SOP,
 *                 and every step in the module is in review.json.
 *   order         the module's steps run in the SOP's order. review.json keeps
 *                 each step's position in the SOP (the IR's `order`); a step
 *                 that comes before one the SOP puts earlier is an error. The
 *                 other checks cannot see this: the room does not stop a trainee
 *                 testing for dead before the isolator is open, so a module with
 *                 "verify" ahead of "isolate" plays and scores 100. This check
 *                 holds the module to the IR; it does not judge the IR itself.
 *   reachability  a static pass: can each action's point EVER be usable, given
 *                 the world values this module's actions can produce? Catches a
 *                 gate that nothing can open, and names the key.
 *   perfect-run   the 0b perfect trainee (src/spec/perfectRun.ts) plays it: it
 *                 must pass with no violation and every step's marks. This is
 *                 the one that matters most. It honours `enabledWhen` the way
 *                 the hotspot layer does; the machine's applyAction does not, so
 *                 a plain click list could "pass" a module no trainee can finish.
 *   wrong-clicks  at every moment of that run, every OTHER point a trainee could
 *                 click is tried on a copy of the state. Each must either have a
 *                 consequence (a rule fires) or be inert (nothing changes). A
 *                 click that changes the world or moves the procedure with no
 *                 consequence teaches the trainee that a mistake is fine.
 *
 * The runtime checks (reachability, perfect-run, wrong-clicks) run only if
 * schema and references pass: they need a config that hydrates.
 *
 * Pure: no I/O, no model, no clock. The SOP text is handed in.
 */

import type { LocaleCode, ModuleConfig } from '@engine/types/module'
import { ENFORCE_POLICY, applyAction } from '@engine/machine/procedure'
import type { ProcedureState } from '@engine/machine/procedure'
import type { World } from '@engine/types/world'
import { ModuleSpecSchema } from '../../src/spec/schema'
import type { Cond, ModuleSpec } from '../../src/spec/schema'
import { SpecError, formatZodIssues, specIssues } from '../../src/spec/hydrate'
import { hydrateOnLotoRoom } from '../../src/spec/lotoRoom'
import { validateModuleConfig } from '../../src/spec/validate'
import { perfectRun } from '../../src/spec/perfectRun'
import assetsCatalog from '../../src/spec/catalog/assets.json'
import interactionsCatalog from '../../src/spec/catalog/interactions.json'
import { normalizeForQuote } from '../extract/quotes'
import type { Review } from '../compile/compile'
import { ROOM_MODULE } from '../compile/moves'

/** What Compile hands over, and what a module folder holds. */
export interface GeneratedModule {
  spec: ModuleSpec
  locales: Record<LocaleCode, Record<string, string>>
  /** Absent for a module that was not generated (LOTO itself): quotes are then skipped. */
  review?: Review
}

export const CHECKS = [
  'schema',
  'references',
  'catalog',
  'quotes',
  'order',
  'reachability',
  'perfect-run',
  'wrong-clicks',
] as const
export type CheckName = (typeof CHECKS)[number]

export interface Issue {
  check: CheckName
  message: string
}

export interface PerfectRunSummary {
  status: ProcedureState['status']
  violations: string[]
  procedureEarned: number
  procedureMax: number
  /** Steps the perfect trainee never completed, in order. */
  stepsNotCompleted: string[]
  stuck?: string
}

export interface ValidationReport {
  ok: boolean
  issues: Issue[]
  checks: Record<CheckName, 'pass' | 'fail' | 'skipped'>
  perfectRun?: PerfectRunSummary
}

const ASSET_IDS = new Set((assetsCatalog.entries as { id: string }[]).map((e) => e.id))
const POINT_KINDS = new Set(interactionsCatalog.pointKinds.used.map((k) => k.id))

export function validateModule(module: GeneratedModule, opts: { sopText?: string } = {}): ValidationReport {
  const issues: Issue[] = []
  const ran = new Set<CheckName>()
  const run = (check: CheckName, found: string[]) => {
    ran.add(check)
    for (const message of found) issues.push({ check, message })
    return found.length === 0
  }

  const parsed = ModuleSpecSchema.safeParse(module.spec)
  let config: ModuleConfig | null = null
  let summary: PerfectRunSummary | undefined

  if (run('schema', parsed.success ? [] : formatZodIssues(parsed.error))) {
    const spec = parsed.data!
    const refs = referenceIssues(spec, module.locales)
    if (refs.config) config = refs.config
    run('references', refs.issues)
    run('catalog', catalogIssues(spec, module.review))
    if (module.review && opts.sopText !== undefined) run('quotes', quoteIssues(spec, module.review, opts.sopText))
    if (module.review) run('order', orderIssues(spec, module.review))

    if (config && refs.issues.length === 0) {
      run('reachability', reachabilityIssues(spec))
      const played = playIssues(config)
      summary = played.summary
      run('perfect-run', played.perfect)
      run('wrong-clicks', played.wrong)
    }
  }

  const checks = Object.fromEntries(
    CHECKS.map((c) => [c, !ran.has(c) ? 'skipped' : issues.some((i) => i.check === c) ? 'fail' : 'pass']),
  ) as ValidationReport['checks']
  return { ok: issues.length === 0, issues, checks, perfectRun: summary }
}

// ---------------------------------------------------------------------------
// references
// ---------------------------------------------------------------------------

function referenceIssues(
  spec: ModuleSpec,
  locales: GeneratedModule['locales'],
): { issues: string[]; config: ModuleConfig | null } {
  // What hydration would throw on: checked first, so the throw never happens.
  // If those fail there is no config to check, so the actions' own points are
  // listed here too: otherwise a missing point would show up only as "a rule
  // names it", and the obvious fix would look like deleting the rule.
  const hidden = specIssues(spec)
  if (hidden.length > 0) {
    const pointIds = new Set(spec.points.map((p) => p.id))
    for (const a of spec.procedure.steps.flatMap((s) => s.actions)) {
      for (const id of [a.pointId, ...(a.altPointIds ?? [])]) {
        if (!pointIds.has(id)) hidden.push(`action ${a.id} names point "${id}", which does not exist`)
      }
    }
    return { issues: hidden, config: null }
  }

  let config: ModuleConfig
  try {
    config = hydrateOnLotoRoom(spec, locales)
  } catch (e) {
    if (e instanceof SpecError) return { issues: e.issues, config: null }
    throw e
  }
  const issues = validateModuleConfig(config)

  const en = Object.keys(locales.en)
  for (const locale of ['te', 'hi'] as const) {
    const other = locales[locale]
    for (const k of en) if (!(k in other)) issues.push(`locale ${locale} is missing key "${k}"`)
    for (const k of Object.keys(other)) if (!(k in locales.en)) issues.push(`locale ${locale} has key "${k}", which en does not`)
  }
  for (const locale of ['en', 'te', 'hi'] as const) {
    for (const [k, text] of Object.entries(locales[locale])) {
      if (!text.trim()) issues.push(`locale ${locale} key "${k}" is empty`)
    }
  }

  const named = new Set(spec.procedure.steps.flatMap((s) => s.onEnterRuleIds ?? []))
  for (const r of spec.procedure.rules) {
    if (r.trigger === 'stepEnter' && !named.has(r.id)) {
      issues.push(`rule ${r.id} is a step-entry rule that no step names, so it can never fire`)
    }
  }
  return { issues, config }
}

// ---------------------------------------------------------------------------
// catalog
// ---------------------------------------------------------------------------

function catalogIssues(spec: ModuleSpec, review: Review | undefined): string[] {
  const issues: string[] = []
  for (const o of spec.scene.objects) {
    const id = `${ROOM_MODULE}/${o.renderer}`
    if (!ASSET_IDS.has(id)) issues.push(`object ${o.id} uses renderer "${o.renderer}", which is not in the asset catalog (${id})`)
  }
  for (const p of spec.points) {
    if (!POINT_KINDS.has(p.kind)) issues.push(`point ${p.id} has kind "${p.kind}", which is not in the interactions catalog`)
  }
  for (const s of review?.steps ?? []) {
    for (const a of [...(s.move?.assets ?? []), ...(s.flag?.suggestedAssets ?? [])]) {
      if (!ASSET_IDS.has(a)) issues.push(`review step ${s.irStepId} names asset "${a}", which is not in the asset catalog`)
    }
  }
  return issues
}

// ---------------------------------------------------------------------------
// quotes
// ---------------------------------------------------------------------------

function quoteIssues(spec: ModuleSpec, review: Review, sopText: string): string[] {
  const issues: string[] = []
  const haystack = normalizeForQuote(sopText)
  for (const s of review.steps) {
    const needle = normalizeForQuote(s.sourceQuote)
    if (!needle) issues.push(`review step ${s.irStepId} has an empty source quote`)
    else if (!haystack.includes(needle)) issues.push(`review step ${s.irStepId}: quote not found in the SOP: ${JSON.stringify(s.sourceQuote)}`)
  }
  const compiled = new Set(review.steps.filter((s) => s.status === 'compiled').map((s) => s.irStepId))
  for (const step of spec.procedure.steps) {
    if (!compiled.has(step.id)) issues.push(`step ${step.id} is in the module but not listed as compiled in review.json, so it has no SOP quote`)
  }
  return issues
}

// ---------------------------------------------------------------------------
// order
// ---------------------------------------------------------------------------

function orderIssues(spec: ModuleSpec, review: Review): string[] {
  const sopPosition = new Map(review.steps.map((s) => [s.irStepId, s.order]))
  const issues: string[] = []
  // Steps with no entry in review.json are the quotes check's business, not this one's.
  const known = spec.procedure.steps.filter((s) => sopPosition.has(s.id))
  for (let i = 1; i < known.length; i++) {
    const before = known[i - 1]
    const after = known[i]
    if (sopPosition.get(before.id)! > sopPosition.get(after.id)!) {
      issues.push(
        `step ${before.id} (SOP step ${sopPosition.get(before.id)}) comes before step ${after.id} (SOP step ${sopPosition.get(after.id)}) ` +
          `in the module, but the SOP puts step ${sopPosition.get(after.id)} first`,
      )
    }
  }
  return issues
}

// ---------------------------------------------------------------------------
// reachability (static)
// ---------------------------------------------------------------------------

type Value = boolean | number | string
type Values = Map<string, Set<Value>>

/**
 * Could `cond` be true (t) and could it be false (f), if each world key may
 * hold any of `values` independently? An over-approximation: it ignores which
 * values occur TOGETHER, so "never true" here is a proof, "maybe" is not.
 * Click-only conditions are "maybe" both ways.
 */
function possible(cond: Cond, values: Values): { t: boolean; f: boolean } {
  const vals = (k: string) => [...(values.get(k) ?? [])]
  if ('flag' in cond) {
    const v = vals(cond.flag)
    return { t: v.includes(true), f: v.some((x) => x !== true) }
  }
  if ('not' in cond) {
    const inner = possible(cond.not, values)
    return { t: inner.f, f: inner.t }
  }
  if ('all' in cond) {
    const parts = cond.all.map((c) => possible(c, values))
    return { t: parts.every((p) => p.t), f: parts.some((p) => p.f) }
  }
  if ('any' in cond) {
    const parts = cond.any.map((c) => possible(c, values))
    return { t: parts.some((p) => p.t), f: parts.every((p) => p.f) }
  }
  if ('eq' in cond) {
    const [k, want] = cond.eq
    const v = vals(k)
    return { t: v.includes(want), f: v.some((x) => x !== want) }
  }
  if ('cmp' in cond) {
    const [k, op, n] = cond.cmp
    const test = (x: Value) =>
      typeof x === 'number' && (op === '<' ? x < n : op === '<=' ? x <= n : op === '>' ? x > n : x >= n)
    const v = vals(k)
    return { t: v.some(test), f: v.some((x) => !test(x)) }
  }
  return { t: true, f: true }
}

/** Every world value this module could ever reach by clicks a trainee can make, by fixpoint. */
function reachableValues(spec: ModuleSpec): Values {
  const values: Values = new Map(Object.entries(spec.procedure.initialWorld).map(([k, v]) => [k, new Set([v])]))
  const points = new Map(spec.points.map((p) => [p.id, p]))
  const add = (effect: Record<string, Value> | undefined) => {
    let grew = false
    for (const [k, v] of Object.entries(effect ?? {})) {
      const set = values.get(k) ?? new Set<Value>()
      if (!set.has(v)) {
        set.add(v)
        values.set(k, set)
        grew = true
      }
    }
    return grew
  }
  let grew = true
  while (grew) {
    grew = false
    for (const step of spec.procedure.steps) {
      for (const a of step.actions) {
        for (const id of [a.pointId, ...(a.altPointIds ?? [])]) {
          const p = points.get(id)
          if (!p || !usableMaybe(p, values)) continue
          grew = add(a.effect) || grew
          grew = add(p.effect) || grew
        }
      }
    }
  }
  return values
}

function usableMaybe(p: ModuleSpec['points'][number], values: Values): boolean {
  return (!p.visibleWhen || possible(p.visibleWhen, values).t) && (!p.enabledWhen || possible(p.enabledWhen, values).t)
}

function keysIn(cond: Cond): string[] {
  if ('flag' in cond) return [cond.flag]
  if ('not' in cond) return keysIn(cond.not)
  if ('all' in cond) return cond.all.flatMap(keysIn)
  if ('any' in cond) return cond.any.flatMap(keysIn)
  if ('eq' in cond) return [cond.eq[0]]
  if ('cmp' in cond) return [cond.cmp[0]]
  return []
}

function reachabilityIssues(spec: ModuleSpec): string[] {
  const values = reachableValues(spec)
  const points = new Map(spec.points.map((p) => [p.id, p]))
  const issues: string[] = []
  for (const step of spec.procedure.steps) {
    for (const a of step.actions) {
      if (a.continuous) continue // completed by the tick, not by a click
      if (a.skipWhen && possible(a.skipWhen, values).t) continue
      const ids = [a.pointId, ...(a.altPointIds ?? [])]
      if (ids.some((id) => points.has(id) && usableMaybe(points.get(id)!, values))) continue
      const p = points.get(a.pointId)!
      const gates = [p.visibleWhen, p.enabledWhen].filter((c): c is Cond => c !== undefined)
      const keys = [...new Set(gates.flatMap(keysIn))]
      const seen = keys.map((k) => `${k} can only be ${[...(values.get(k) ?? [])].map((v) => JSON.stringify(v)).join(' or ')}`)
      issues.push(
        `step ${step.id} can never be finished: action ${a.id} needs point ${a.pointId}, which no sequence of clicks makes usable ` +
          `(it requires ${gates.map((g) => JSON.stringify(g)).join(' and ')}; in this module ${seen.join('; ')})`,
      )
    }
  }
  return issues
}

// ---------------------------------------------------------------------------
// perfect-run and wrong-clicks
// ---------------------------------------------------------------------------

const sameWorld = (a: World, b: World) => {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)])
  return [...keys].every((k) => a[k] === b[k])
}

function playIssues(config: ModuleConfig): { perfect: string[]; wrong: string[]; summary: PerfectRunSummary } {
  const steps = config.procedure.steps
  const wrong = new Map<string, string>()

  const probe = (state: ProcedureState, expectedPointId: string, at: number) => {
    const step = steps[state.stepIndex]
    const expected = step.actions[state.actionIndex]
    const right = new Set([expectedPointId, ...(expected.altPointIds ?? [])])
    for (const point of config.points) {
      if (right.has(point.id)) continue
      if (point.visibleWhen && !point.visibleWhen(state.world)) continue
      if (point.enabledWhen && !point.enabledWhen(state.world)) continue
      const next = applyAction(config, state, { pointId: point.id, at }, ENFORCE_POLICY).state
      const consequence = next.violations.length > state.violations.length || next.status === 'failed'
      const inert =
        sameWorld(next.world, state.world) &&
        next.stepIndex === state.stepIndex &&
        next.actionIndex === state.actionIndex &&
        next.status === state.status
      if (consequence || inert) continue
      const key = `${point.id}@${step.id}`
      if (!wrong.has(key)) {
        const skipped = steps
          .filter((_, i) => next.stepResults[i]?.skipped && !state.stepResults[i]?.skipped)
          .map((s) => s.id)
        const what =
          skipped.length > 0
            ? `skips step${skipped.length > 1 ? 's' : ''} ${skipped.join(', ')}`
            : !sameWorld(next.world, state.world)
              ? 'changes the world'
              : 'moves the procedure'
        wrong.set(
          key,
          `in step ${step.id} (expecting ${expected.id}), clicking point ${point.id} ${what} and no rule fires: a mistake with no consequence`,
        )
      }
    }
  }

  const result = perfectRun(config, { onClick: probe })
  const { state, score } = result
  const perfect: string[] = []
  if (state.status !== 'passed') {
    perfect.push(
      state.status === 'failed'
        ? `the perfect trainee FAILED the module (rule ${state.violations.at(-1)?.ruleId ?? 'unknown'} ended it)`
        : `the perfect trainee could not finish: stuck at ${result.stuck}`,
    )
  }
  for (const v of state.violations) {
    perfect.push(`the perfect trainee broke rule ${v.ruleId} in step ${steps[v.stepIndex]?.id ?? v.stepIndex} while doing exactly what was expected`)
  }
  const notCompleted = steps.filter((_, i) => !state.stepResults[i]?.completed).map((s) => s.id)
  if (notCompleted.length > 0) perfect.push(`steps never completed by the perfect trainee: ${notCompleted.join(', ')}`)
  if (score.procedureEarned < score.procedureMax && state.status === 'passed') {
    perfect.push(`the perfect trainee earned ${score.procedureEarned} of ${score.procedureMax} procedure marks`)
  }

  return {
    perfect,
    wrong: [...wrong.values()],
    summary: {
      status: state.status,
      violations: state.violations.map((v) => v.ruleId),
      procedureEarned: score.procedureEarned,
      procedureMax: score.procedureMax,
      stepsNotCompleted: notCompleted,
      ...(result.stuck && { stuck: result.stuck }),
    },
  }
}

/** One line per issue, for a terminal or a prompt. */
export const formatIssue = (i: Issue) => `[${i.check}] ${i.message}`
