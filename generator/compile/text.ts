/**
 * Everything in Compile that talks to the language model, and the words that
 * come back. The model is asked for exactly three things; everything else in
 * the module is code.
 *
 *   search_assets   Which catalog assets could a step be done on? Asked only for
 *                   the steps the move table could not place. The answer is a
 *                   list of catalog ids from a closed set (a JSON-schema enum),
 *                   and plan.ts still decides what, if anything, it may claim.
 *   write_text      A short title, instruction and hint for each compiled step,
 *                   and a short module title. It is shown the SOP's own words
 *                   for the step and the clicks the room will actually ask for,
 *                   and told to add nothing else.
 *   translate_xx    Telugu and Hindi for the words written above. The room's
 *                   own labels and rule explanations are NOT sent: they already
 *                   have Telugu and Hindi in LOTO's locale files, and those are
 *                   copied (spec.ts lists which).
 *
 * Every reply is validated with Zod and then against the request (every step
 * answered once, every key translated once, every asset id in the catalog). A
 * reply that fails is an error naming the problem; there is no retry yet, that
 * is Phase 3. All provider detail stays in `llm.ts`: this file only builds a
 * request and reads JSON text.
 *
 * Pure apart from the `LlmFn` it is handed.
 */

import { z } from 'zod'
import type { IRStep, ProcedureIR } from '../extract/ir'
import type { LlmFn, LlmReply } from '../llm'
import assetsCatalog from '../../src/spec/catalog/assets.json'
import lotoEn from '../../src/modules/loto/locales/en.json'
import { ROOM_MODULE, roomAction } from './moves'
import type { AssetSuggestion, CompiledStep } from './plan'
import { stepKeys, titleKeys } from './spec'

export const COMPILE_PROMPT_VERSION = 'compile-v1'

export class CompileError extends Error {
  /** The model calls made before the failure, so a failed run can still be saved. */
  calls: CallRecord[] = []
  constructor(message: string) {
    super(message)
    this.name = 'CompileError'
  }
}

/** One model call, kept whole so a run can be saved and replayed offline. */
export interface CallRecord {
  schemaName: string
  request: { system: string; user: string }
  reply: LlmReply
}

/** Runs one call through `llm`, records it, and validates the reply. Also used by validate/retry.ts. */
export async function ask<S extends z.ZodType>(
  llm: LlmFn,
  calls: CallRecord[],
  schemaName: string,
  system: string,
  user: string,
  schema: S,
): Promise<z.infer<S>> {
  const reply = await llm({ system, user, schemaName, schema })
  calls.push({ schemaName, request: { system, user }, reply })
  let json: unknown
  try {
    json = JSON.parse(reply.text)
  } catch {
    throw new CompileError(`${schemaName}: the reply is not JSON (finish reason ${reply.finishReason ?? 'unknown'})`)
  }
  const parsed = schema.safeParse(json)
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `${i.path.map(String).join('.') || '(root)'}: ${i.message}`)
    throw new CompileError(`${schemaName}: the reply does not match its schema:\n  ${lines.join('\n  ')}`)
  }
  return parsed.data
}

// ---------------------------------------------------------------------------
// search_assets
// ---------------------------------------------------------------------------

interface CatalogEntry {
  id: string
  module: string
  name: string
  tags: string[]
  affordances: string[]
}

/** The room's assets, by catalog id. */
export const ROOM_ASSETS: CatalogEntry[] = (assetsCatalog.entries as CatalogEntry[]).filter(
  (e) => e.module === ROOM_MODULE,
)

export const ROOM_ASSET_IDS = new Set(ROOM_ASSETS.map((a) => a.id))

const SEARCH_SYSTEM =
  'You match steps of a written safety procedure to the 3D equipment of a fixed training room. ' +
  'For each step, list the catalog assets a trainee would have to touch to carry the step out in this room. ' +
  'Use only ids from the allowed set. Do not stretch a step to fit an asset: if the step is about reading, ' +
  'understanding, inspecting or checking something the room has no equipment for, the right answer is an empty list. ' +
  'Answer every step exactly once, and give a one-sentence reason.'

export async function searchAssets(
  steps: IRStep[],
  llm: LlmFn,
  calls: CallRecord[],
): Promise<AssetSuggestion[]> {
  if (steps.length === 0) return []
  const ids = ROOM_ASSETS.map((a) => a.id) as [string, ...string[]]
  const schema = z.object({
    suggestions: z.array(
      z.object({
        step_id: z.string(),
        asset_ids: z.array(z.enum(ids)),
        reason: z.string(),
      }),
    ),
  })
  const user = JSON.stringify(
    {
      steps: steps.map((s) => ({ id: s.id, verb: s.verb, action: s.action, source_quote: s.source_quote })),
      catalog: ROOM_ASSETS.map((a) => ({ id: a.id, name: a.name, tags: a.tags, affordances: a.affordances })),
    },
    null,
    2,
  )
  const out = await ask(llm, calls, 'search_assets', SEARCH_SYSTEM, user, schema)

  const wanted = new Set(steps.map((s) => s.id))
  const seen = new Set<string>()
  for (const s of out.suggestions) {
    if (!wanted.has(s.step_id)) throw new CompileError(`search_assets: answered for unknown step "${s.step_id}"`)
    if (seen.has(s.step_id)) throw new CompileError(`search_assets: answered step "${s.step_id}" twice`)
    seen.add(s.step_id)
  }
  const missing = [...wanted].filter((id) => !seen.has(id))
  if (missing.length > 0) throw new CompileError(`search_assets: no answer for step(s) ${missing.join(', ')}`)
  return out.suggestions.map((s) => ({ stepId: s.step_id, assetIds: s.asset_ids }))
}

// ---------------------------------------------------------------------------
// write_text
// ---------------------------------------------------------------------------

export interface StepText {
  title: string
  instruction: string
  hint: string
}

export interface WrittenText {
  moduleTitle: string
  moduleSubtitle: string
  steps: Record<string, StepText>
}

const WRITE_SYSTEM =
  'You write the on-screen text of a step in a 3D safety-training simulator for trainees at an Industrial ' +
  'Training Institute. Use plain English and short sentences. For each step you get the written procedure\'s own ' +
  'words and the clicks the simulator will ask the trainee to make. Rules: say only what the procedure\'s words ' +
  'support; add no equipment, no requirement, no number and no warning that is not in them. "title" is two to four ' +
  'words, an imperative, with no step number. "instruction" is one sentence saying what to do, true to the procedure\'s ' +
  'words. "hint" is one sentence saying what to click in the simulator, using the listed clicks. Also write a short ' +
  'module "title" (two to five words) and a "subtitle" (under ten words) from the procedure title.'

/** The room's English labels for the clicks of a compiled step, in order. */
function clickLabels(spec: { procedure: { steps: { id: string; actions: { id: string }[] }[] } }, stepId: string) {
  const step = spec.procedure.steps.find((s) => s.id === stepId)
  return (step?.actions ?? []).map((a) => (lotoEn as Record<string, string>)[roomAction(a.id).labelKey])
}

export async function writeText(
  ir: ProcedureIR,
  compiled: CompiledStep[],
  spec: { procedure: { steps: { id: string; actions: { id: string }[] }[] } },
  llm: LlmFn,
  calls: CallRecord[],
): Promise<WrittenText> {
  const schema = z.object({
    module: z.object({ title: z.string(), subtitle: z.string() }),
    steps: z.array(
      z.object({ step_id: z.string(), title: z.string(), instruction: z.string(), hint: z.string() }),
    ),
  })
  const user = JSON.stringify(
    {
      procedure_title: ir.title,
      steps: compiled.map(({ step }) => ({
        id: step.id,
        verb: step.verb,
        action: step.action,
        source_quote: step.source_quote,
        simulator_clicks: clickLabels(spec, step.id),
      })),
    },
    null,
    2,
  )
  const out = await ask(llm, calls, 'write_text', WRITE_SYSTEM, user, schema)

  const wanted = new Set(compiled.map((c) => c.step.id))
  const steps: Record<string, StepText> = {}
  for (const s of out.steps) {
    if (!wanted.has(s.step_id)) throw new CompileError(`write_text: wrote for unknown step "${s.step_id}"`)
    if (steps[s.step_id]) throw new CompileError(`write_text: wrote step "${s.step_id}" twice`)
    for (const field of ['title', 'instruction', 'hint'] as const) {
      if (!s[field].trim()) throw new CompileError(`write_text: step "${s.step_id}" has an empty ${field}`)
    }
    steps[s.step_id] = {
      // The module numbers its steps itself; a number the model added would clash.
      title: s.title.trim().replace(/^\d+\s*[.)]\s*/, ''),
      instruction: s.instruction.trim(),
      hint: s.hint.trim(),
    }
  }
  const missing = [...wanted].filter((id) => !steps[id])
  if (missing.length > 0) throw new CompileError(`write_text: nothing written for step(s) ${missing.join(', ')}`)
  if (!out.module.title.trim() || !out.module.subtitle.trim()) {
    throw new CompileError('write_text: the module title or subtitle is empty')
  }
  return { moduleTitle: out.module.title.trim(), moduleSubtitle: out.module.subtitle.trim(), steps }
}

/** The English text this run generated, by locale key. Everything else is the room's. */
export function englishBundle(
  moduleId: string,
  ir: ProcedureIR,
  compiled: CompiledStep[],
  written: WrittenText,
): Record<string, string> {
  const keys = titleKeys(moduleId)
  const bundle: Record<string, string> = {
    [keys.title]: written.moduleTitle,
    [keys.subtitle]: written.moduleSubtitle,
    [keys.institute]: 'Generated from a written SOP — draft, awaiting expert review',
    'brief.title': ir.title,
    'tutor.outro': 'That is the full procedure from the SOP. Now switch to Practice and try it yourself.',
  }
  compiled.forEach(({ step }, i) => {
    const k = stepKeys(moduleId, step.id)
    const t = written.steps[step.id]
    bundle[k.title] = `${i + 1}. ${t.title}`
    bundle[k.instruction] = t.instruction
    bundle[k.hint] = t.hint
  })
  return bundle
}

// ---------------------------------------------------------------------------
// translate
// ---------------------------------------------------------------------------

export type DraftLocale = 'te' | 'hi'
const LANGUAGE: Record<DraftLocale, string> = { te: 'Telugu', hi: 'Hindi' }

export async function translate(
  english: Record<string, string>,
  locale: DraftLocale,
  llm: LlmFn,
  calls: CallRecord[],
): Promise<Record<string, string>> {
  const language = LANGUAGE[locale]
  const system =
    `You translate short on-screen text of a safety-training simulator from English into ${language}, for trainees ` +
    'at Indian Industrial Training Institutes. Keep it plain, short and natural for the trade. Trade words the ' +
    'trainees already use in English (isolator, padlock, hasp, SOP) may be written in the target script as people ' +
    'say them. Keep any leading step number such as "3. " as it is. Return every key exactly once, with the key ' +
    'unchanged.'
  const schema = z.object({ entries: z.array(z.object({ key: z.string(), text: z.string() })) })
  const user = JSON.stringify(
    { entries: Object.entries(english).map(([key, text]) => ({ key, text })) },
    null,
    2,
  )
  const out = await ask(llm, calls, `translate_${locale}`, system, user, schema)

  const result: Record<string, string> = {}
  for (const { key, text } of out.entries) {
    if (!(key in english)) throw new CompileError(`translate_${locale}: returned unknown key "${key}"`)
    if (key in result) throw new CompileError(`translate_${locale}: returned key "${key}" twice`)
    if (!text.trim()) throw new CompileError(`translate_${locale}: empty text for "${key}"`)
    result[key] = text.trim()
  }
  const missing = Object.keys(english).filter((k) => !(k in result))
  if (missing.length > 0) throw new CompileError(`translate_${locale}: missing key(s) ${missing.join(', ')}`)
  return result
}
