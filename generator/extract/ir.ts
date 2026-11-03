/**
 * ProcedureIR — the intermediate record between a written SOP and a module.
 *
 * Extract turns prose into this; Compile (Phase 2) turns this into a
 * `ModuleSpec`. Keeping the two apart means the language model only has to
 * *read* here, and every later stage can be plain, testable code.
 *
 * Two schemas, on purpose:
 *
 *  - `ProcedureIRWireSchema` is what is sent to the model as its output format.
 *    It is flat (lists of records that point at each other by id, no nesting
 *    and no recursion) and carries no min/max/length constraints, because
 *    providers accept only a subset of JSON Schema for structured output and
 *    reject the rest.
 *  - `ProcedureIRSchema` is the same shape plus the rules the wire format
 *    cannot hold (unique ids, every reference resolves, steps numbered 1..n).
 *    Every reply is validated against this one, whatever the provider promised.
 *
 * Every record carries a `source_quote`: the SOP's own words. That is what
 * lets a reviewer check a step against the document, and what `quotes.ts`
 * checks mechanically so an invented step cannot pass quietly.
 *
 * Pure: no I/O, no clock, nothing provider-specific.
 */
import { z } from 'zod'

const sourceQuote = z
  .string()
  .describe(
    'Exact words copied from the SOP that support this item: one contiguous passage, ' +
      'same spelling, punctuation and case. No ellipses, no brackets, no paraphrase.',
  )

const id = (example: string) =>
  z
    .string()
    .describe(
      `Short id, lower-case letters, digits and hyphens only, unique among this list. Example: "${example}".`,
    )

const idList = (what: string) =>
  z.array(z.string()).describe(`Ids of ${what} this step involves. Empty list if none.`)

export const HazardSchema = z.object({
  id: id('h1'),
  description: z.string().describe('The hazard, in one short sentence, as the SOP describes it.'),
  source_quote: sourceQuote,
})

export const PpeSchema = z.object({
  id: id('p1'),
  name: z.string().describe('The protective equipment the SOP requires.'),
  source_quote: sourceQuote,
})

export const ToolSchema = z.object({
  id: id('t1'),
  name: z.string().describe('The tool, device or equipment the SOP tells the worker to use.'),
  purpose: z.string().describe('What the SOP uses it for, in a few words.'),
  source_quote: sourceQuote,
})

export const CheckSchema = z.object({
  id: id('c1'),
  description: z
    .string()
    .describe('An inspection or verification the worker must perform, in one short sentence.'),
  source_quote: sourceQuote,
})

export const StepSchema = z.object({
  id: id('s1'),
  order: z.number().describe('Position in the procedure, counting from 1 across the whole SOP.'),
  section: z
    .string()
    .describe('The SOP heading this step sits under, as written. Empty string if none.'),
  verb: z
    .string()
    .describe('Main action verb of the step in lower-case base form, e.g. "notify", "shut down".'),
  action: z.string().describe('One short imperative sentence saying what the worker does.'),
  source_quote: sourceQuote,
  hazard_ids: idList('hazards'),
  ppe_ids: idList('protective equipment'),
  tool_ids: idList('tools'),
  check_ids: idList('checks'),
})

export const ProcedureIRWireSchema = z.object({
  title: z.string().describe('Title of the procedure as the SOP gives it.'),
  hazards: z.array(HazardSchema),
  ppe: z.array(PpeSchema),
  tools: z.array(ToolSchema),
  checks: z.array(CheckSchema),
  steps: z.array(StepSchema),
})

export type ProcedureIR = z.infer<typeof ProcedureIRWireSchema>
export type IRStep = z.infer<typeof StepSchema>

export interface IRIssue {
  path: (string | number)[]
  message: string
}

const ID_PATTERN = /^[a-z0-9-]+$/

/**
 * Everything the wire schema cannot say. Returns the problems instead of
 * throwing so a caller (the CLI now, the retry loop in Phase 3) can show or
 * forward all of them at once.
 */
export function irIssues(ir: ProcedureIR): IRIssue[] {
  const issues: IRIssue[] = []
  const add = (path: (string | number)[], message: string) => issues.push({ path, message })

  if (!ir.title.trim()) add(['title'], 'title is empty')
  if (ir.steps.length === 0) add(['steps'], 'no steps')

  const lists = {
    hazards: ir.hazards,
    ppe: ir.ppe,
    tools: ir.tools,
    checks: ir.checks,
    steps: ir.steps,
  } as const

  const ids: Record<keyof typeof lists, Set<string>> = {
    hazards: new Set(),
    ppe: new Set(),
    tools: new Set(),
    checks: new Set(),
    steps: new Set(),
  }

  for (const key of Object.keys(lists) as (keyof typeof lists)[]) {
    lists[key].forEach((item, i) => {
      if (!ID_PATTERN.test(item.id)) add([key, i, 'id'], `id "${item.id}" must match ^[a-z0-9-]+$`)
      if (ids[key].has(item.id)) add([key, i, 'id'], `duplicate id "${item.id}" in ${key}`)
      ids[key].add(item.id)
      if (!item.source_quote.trim()) add([key, i, 'source_quote'], 'source_quote is empty')
    })
  }

  ir.steps.forEach((step, i) => {
    if (step.order !== i + 1) {
      add(['steps', i, 'order'], `order is ${step.order}, expected ${i + 1} (steps must be numbered 1..n in sequence)`)
    }
    if (!step.verb.trim()) add(['steps', i, 'verb'], 'verb is empty')
    if (!step.action.trim()) add(['steps', i, 'action'], 'action is empty')
    const refs = [
      ['hazard_ids', 'hazards', step.hazard_ids],
      ['ppe_ids', 'ppe', step.ppe_ids],
      ['tool_ids', 'tools', step.tool_ids],
      ['check_ids', 'checks', step.check_ids],
    ] as const
    for (const [field, target, list] of refs) {
      list.forEach((ref, j) => {
        if (!ids[target].has(ref)) {
          add(['steps', i, field, j], `step "${step.id}" refers to ${target} id "${ref}", which does not exist`)
        }
      })
    }
  })

  return issues
}

/** The wire shape plus every rule in `irIssues`. Validate model replies with this. */
export const ProcedureIRSchema = ProcedureIRWireSchema.superRefine((ir, ctx) => {
  for (const issue of irIssues(ir)) {
    ctx.addIssue({ code: 'custom', message: issue.message, path: issue.path })
  }
})

export function formatIssues(issues: readonly { path: PropertyKey[]; message: string }[]): string[] {
  return issues.map((i) => `${i.path.map(String).join('.') || '(root)'}: ${i.message}`)
}
