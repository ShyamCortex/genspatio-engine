/**
 * Compile: a ProcedureIR in, a playable module's files out.
 *
 *   IR --planByRules--> placed / unplaced steps
 *      --searchAssets (model, only if something is unplaced)--> suggestions
 *      --applySuggestions--> the plan: compiled steps + flagged steps
 *      --buildSpec--> ModuleSpec (code)
 *      --writeText (model)--> English step text
 *      --translate (model, te and hi)--> draft Telugu and Hindi
 *      --> spec.json, locales/{en,te,hi}.json, review.json
 *
 * `compileSop` does no I/O: it is handed an `LlmFn` and returns plain data,
 * including every model call it made, so a run can be saved and replayed
 * without the network (see replay.test.ts). Writing the files is emit.ts.
 *
 * What review.json is for. The module plays, but the SOP did not fit the room
 * perfectly, and the person responsible for the training must be told where
 * and why before anyone is trained on it. It lists every IR step, compiled or
 * flagged, with the SOP's own quote; the room decisions the Generator made;
 * the rules dropped; and which translations are machine drafts.
 */

import type { LocaleCode } from '@engine/types/module'
import type { ProcedureIR } from '../extract/ir'
import enRoom from '../../src/modules/loto/locales/en.json'
import teRoom from '../../src/modules/loto/locales/te.json'
import hiRoom from '../../src/modules/loto/locales/hi.json'
import type { LlmFn } from '../llm'
import type { ModuleSpec } from '../../src/spec/schema'
import { ModuleIdSchema } from '../../src/spec/schema'
import { ROOM_ASSET_IDS, COMPILE_PROMPT_VERSION, CompileError, englishBundle, searchAssets, translate, writeText } from './text'
import type { CallRecord, DraftLocale } from './text'
import { MOVES, moveAssetIds, moveById } from './moves'
import { applySuggestions, planByRules } from './plan'
import type { FlaggedStep } from './plan'
import { buildSpec } from './spec'
import type { ValidationRecord } from '../validate/retry'

export { CompileError, COMPILE_PROMPT_VERSION }
export type { CallRecord }

const ROOM_LOCALES: Record<LocaleCode, Record<string, string>> = { en: enRoom, te: teRoom, hi: hiRoom }

export interface ReviewStep {
  irStepId: string
  order: number
  verb: string
  action: string
  sourceQuote: string
  status: 'compiled' | 'flagged'
  /** For compiled steps: the room move it was placed on and how. */
  move?: { id: string; summary: string; assets: string[]; placedBy: 'rule' | 'search-assets' }
  /** For flagged steps: why, and what to do. */
  flag?: { reason: string; suggestedAssets: string[] }
}

export interface Review {
  moduleId: string
  generatedFromSop: string
  promptVersion: string
  summary: { irSteps: number; compiled: number; flagged: number }
  steps: ReviewStep[]
  flagForManualAuthoring: FlaggedStep[]
  roomDecisions: string[]
  rulesDropped: { id: string; reason: string }[]
  translations: Record<DraftLocale, { status: 'draft'; generatedKeys: string[]; note: string }>
  notGenerated: string[]
  model: { requested: string; calls: { name: string; promptTokens: number | null; completionTokens: number | null; costUsd: number | null }[] }
  /** Set by Validate (validate/retry.ts): how the module passed, and what a model repaired. */
  validation?: ValidationRecord
}

export interface CompileResult {
  moduleId: string
  spec: ModuleSpec
  locales: Record<LocaleCode, Record<string, string>>
  review: Review
  calls: CallRecord[]
}

/** The decisions that hold for every module cut from LOTO's room. */
const ROOM_DECISIONS = [
  'The room is LOTO\'s, unchanged: all 16 scene objects, 5 standpoints, colliders, renderers, lighting and ambient life. A step can only be placed on something the room already lets a trainee do.',
  'The starting world is LOTO\'s full set of 14 keys, because the renderers read those exact keys; unused ones just stay at their starting value.',
  'Locking uses the hasp and then the padlock, as the room does. The SOP names only the lock; the hasp is how the room fits it.',
  'Verifying isolation uses the room\'s voltage-tester sequence (prove, test, prove). The SOP also allows trying the start control; the room treats pressing START while locked as a mistake, so that route is not used.',
  'Marks: 100 shared equally across compiled steps, because the SOP does not weight its steps. No quiz was generated.',
  'Point kinds and tool use modes are labels only in the engine; behaviour comes from each action\'s effect and the procedure.',
]

export async function compileSop(
  ir: ProcedureIR,
  opts: { moduleId: string; llm: LlmFn; sopName?: string },
): Promise<CompileResult> {
  const calls: CallRecord[] = []
  try {
    return await compileWith(ir, opts, calls)
  } catch (e) {
    if (e instanceof CompileError) e.calls = calls
    throw e
  }
}

async function compileWith(
  ir: ProcedureIR,
  opts: { moduleId: string; llm: LlmFn; sopName?: string },
  calls: CallRecord[],
): Promise<CompileResult> {
  const { moduleId, llm } = opts
  const idCheck = ModuleIdSchema.safeParse(moduleId)
  if (!idCheck.success) throw new CompileError(`module id "${moduleId}" must match ^[a-z0-9-]+$`)

  // 1. Place steps: by rule, then (only for what is left) by suggestion.
  const byRules = planByRules(ir)
  const suggestions = await searchAssets(byRules.unplaced, llm, calls)
  const plan = applySuggestions(byRules, suggestions, ROOM_ASSET_IDS)
  if (plan.compiled.length === 0) {
    throw new CompileError('no step of this SOP could be placed in the room, so there is no module to build')
  }

  // 2. Structure: plain code.
  const built = buildSpec(moduleId, plan.compiled)

  // 3. Words: English from the model, Telugu and Hindi drafted from it.
  const written = await writeText(ir, plan.compiled, built.spec, llm, calls)
  const generated = englishBundle(moduleId, ir, plan.compiled, written)
  const te = await translate(generated, 'te', llm, calls)
  const hi = await translate(generated, 'hi', llm, calls)

  // 4. Locale files: the room's own text for reused keys, ours for the rest.
  const locales = {} as Record<LocaleCode, Record<string, string>>
  const generatedByLocale: Record<LocaleCode, Record<string, string>> = { en: generated, te, hi }
  for (const locale of ['en', 'te', 'hi'] as const) {
    const bundle: Record<string, string> = {}
    for (const { key, from } of built.reused) {
      const text = ROOM_LOCALES[locale][from]
      if (text === undefined) throw new CompileError(`the room has no ${locale} text for "${from}"`)
      bundle[key] = text
    }
    Object.assign(bundle, generatedByLocale[locale])
    locales[locale] = Object.fromEntries(Object.entries(bundle).sort(([a], [b]) => (a < b ? -1 : 1)))
  }

  return {
    moduleId,
    spec: built.spec,
    locales,
    review: buildReview(moduleId, ir, plan, built, calls, opts.sopName ?? ir.title, Object.keys(generated)),
    calls,
  }
}

function buildReview(
  moduleId: string,
  ir: ProcedureIR,
  plan: ReturnType<typeof applySuggestions>,
  built: ReturnType<typeof buildSpec>,
  calls: CallRecord[],
  sopName: string,
  generatedKeys: string[],
): Review {
  const compiledById = new Map(plan.compiled.map((c) => [c.step.id, c]))
  const flaggedById = new Map(plan.flagged.map((f) => [f.irStepId, f]))
  const steps: ReviewStep[] = ir.steps.map((step) => {
    const base = { irStepId: step.id, order: step.order, verb: step.verb, action: step.action, sourceQuote: step.source_quote }
    const c = compiledById.get(step.id)
    if (c) {
      const move = moveById(c.move)
      return { ...base, status: 'compiled', move: { id: move.id, summary: move.summary, assets: moveAssetIds(move), placedBy: c.how } }
    }
    const f = flaggedById.get(step.id)
    if (!f) throw new CompileError(`step ${step.id} is neither compiled nor flagged: the plan lost it`)
    return { ...base, status: 'flagged', flag: { reason: f.reason, suggestedAssets: f.suggestedAssets } }
  })
  const draft = (locale: string) => ({
    status: 'draft' as const,
    generatedKeys,
    note: `Machine-translated into ${locale === 'te' ? 'Telugu' : 'Hindi'} by the language model; not reviewed by a speaker. Every other key in this locale is copied from LOTO's own ${locale} file.`,
  })
  const first = calls[0]?.reply
  return {
    moduleId,
    generatedFromSop: sopName,
    promptVersion: COMPILE_PROMPT_VERSION,
    summary: { irSteps: ir.steps.length, compiled: plan.compiled.length, flagged: plan.flagged.length },
    steps,
    flagForManualAuthoring: plan.flagged,
    roomDecisions: [...ROOM_DECISIONS, `Moves available in this room: ${MOVES.map((m) => m.id).join(', ')}.`],
    rulesDropped: built.droppedRules,
    translations: { te: draft('te'), hi: draft('hi') },
    notGenerated: ['quiz (no questions; features.quiz is off)', 'hazards (not expressible in a spec; none in this room)'],
    model: {
      requested: first?.requestedModel ?? 'UNKNOWN',
      calls: calls.map((c) => ({
        name: c.schemaName,
        promptTokens: c.reply.usage.promptTokens,
        completionTokens: c.reply.usage.completionTokens,
        costUsd: c.reply.usage.costUsd,
      })),
    },
  }
}
