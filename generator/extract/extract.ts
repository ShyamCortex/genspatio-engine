/**
 * Extract — SOP text in, `ProcedureIR` out.
 *
 * One model call, no tools, no retries (retries come in Phase 3). The model is
 * handed in as an `LlmFn`, so this file works the same against the live
 * provider, a saved reply in a test, or any other backend.
 *
 * The reply is never trusted. It is parsed as JSON, validated against the full
 * `ProcedureIRSchema` (shape + references), and every `source_quote` is looked
 * up in the SOP. `ok` is true only when all three pass. When they do not, the
 * result still carries the raw reply and every problem found, so a person (or
 * the Phase 3 retry loop) can see exactly what went wrong.
 *
 * The prompt asks the model to be an extractor, not an author: it may not add
 * hazards, tools or steps from general knowledge. "Return an empty list" is the
 * stated right answer when the SOP is silent.
 *
 * Pure apart from the model call: no clock, no files. `buildRunRecord` takes
 * the time from its caller.
 */
import type { LlmFn, LlmReply } from '../llm'
import {
  formatIssues,
  ProcedureIRSchema,
  ProcedureIRWireSchema,
  type ProcedureIR,
} from './ir'
import { checkQuotes, type QuoteError } from './quotes'

/** Bump when the prompt or schema descriptions change, so saved runs stay comparable. */
export const PROMPT_VERSION = 'extract-v1'

export const EXTRACT_SYSTEM = `You turn a written standard operating procedure (SOP) into a structured record for a training simulator. You are an extractor, not an author: record only what the SOP says.

Steps
- A step is an action the SOP tells a worker to perform. List steps in the order the SOP gives them, numbered 1..n across the whole document. If the SOP has more than one sequence (for example one to start work and one to finish), list them one after another and put the SOP's own heading in "section".
- Headings, purpose or scope statements, definitions, and blank template fields that ask the company to fill in details are not steps. A statement of a resulting state (for example "The machine is now locked out.") is not a step. A caution or note is a step only if it tells the worker to do something.
- Keep the SOP's own granularity: do not merge separately numbered instructions, and do not split one instruction into several steps.
- "verb" is the step's main action verb in lower-case base form. "action" is one short imperative sentence in your own words.

Quotes
- Every item needs "source_quote": words copied exactly from the SOP, one contiguous passage, same spelling, punctuation and case. No ellipses, no brackets, no paraphrase. For a step, use the sentence or clause that gives the instruction.

Hazards, protective equipment, tools, checks
- Include an item only if the SOP names or clearly describes it. If the SOP names none, return an empty list. Never add typical items from general knowledge.
- A check is an inspection or verification the worker performs ("verify", "make sure", "check that"). Put the check in "checks" and list its id in the "check_ids" of the step that performs it.
- Link each step to the hazards, protective equipment, tools and checks it involves through their ids. Use only ids you defined.

Ids
- Lower-case letters, digits and hyphens only, unique within each list. Use s1, s2... for steps, h1... for hazards, p1... for protective equipment, t1... for tools, c1... for checks.

Reply with the record only.`

export function buildUserMessage(sopText: string): string {
  return `SOP text:\n\n<sop>\n${sopText}\n</sop>`
}

/**
 * Fixture files start with `# ` lines giving the source and fetch date. Those
 * describe the file, not the SOP, so they are dropped before extraction and
 * before quotes are checked.
 */
export function stripFixtureHeader(raw: string): string {
  const lines = raw.split(/\r?\n/)
  let i = 0
  while (i < lines.length && lines[i].startsWith('# ')) i++
  return lines.slice(i).join('\n').trim()
}

export interface ExtractResult {
  /** Null when the reply was not valid JSON or failed the full schema. */
  ir: ProcedureIR | null
  /** Parse and schema problems, one line each. Empty when `ir` is set. */
  issues: string[]
  /** Quotes that are empty or not in the SOP. Empty when `ir` is null. */
  quoteErrors: QuoteError[]
  reply: LlmReply
  /** True only when the reply parsed, passed the schema, and every quote was found. */
  ok: boolean
}

export async function extract(sopText: string, llm: LlmFn): Promise<ExtractResult> {
  const reply = await llm({
    system: EXTRACT_SYSTEM,
    user: buildUserMessage(sopText),
    schemaName: 'procedure_ir',
    schema: ProcedureIRWireSchema,
  })
  return interpretReply(sopText, reply)
}

/** The part of `extract` that needs no model: reply text -> checked result. Also used to replay saved replies. */
export function interpretReply(sopText: string, reply: LlmReply): ExtractResult {
  let json: unknown
  try {
    json = JSON.parse(reply.text)
  } catch {
    const cut = reply.finishReason === 'length' ? ' (the reply was cut off at the token limit)' : ''
    return { ir: null, issues: [`reply is not valid JSON${cut}`], quoteErrors: [], reply, ok: false }
  }
  const parsed = ProcedureIRSchema.safeParse(json)
  if (!parsed.success) {
    return { ir: null, issues: formatIssues(parsed.error.issues), quoteErrors: [], reply, ok: false }
  }
  const quoteErrors = checkQuotes(parsed.data, sopText)
  return { ir: parsed.data, issues: [], quoteErrors, reply, ok: quoteErrors.length === 0 }
}

export interface RunRecord {
  kind: 'extract'
  at: string
  promptVersion: string
  sop: { file: string; chars: number }
  model: { requested: string; served: string }
  finishReason: string | null
  usage: LlmReply['usage']
  ok: boolean
  issues: string[]
  quoteErrors: QuoteError[]
  ir: ProcedureIR | null
  /** The model's reply exactly as received, kept so a run can be replayed without the API. */
  replyText: string
}

export function buildRunRecord(
  result: ExtractResult,
  meta: { at: string; sopFile: string; sopChars: number },
): RunRecord {
  return {
    kind: 'extract',
    at: meta.at,
    promptVersion: PROMPT_VERSION,
    sop: { file: meta.sopFile, chars: meta.sopChars },
    model: { requested: result.reply.requestedModel, served: result.reply.model },
    finishReason: result.reply.finishReason,
    usage: result.reply.usage,
    ok: result.ok,
    issues: result.issues,
    quoteErrors: result.quoteErrors,
    ir: result.ir,
    replyText: result.reply.text,
  }
}
