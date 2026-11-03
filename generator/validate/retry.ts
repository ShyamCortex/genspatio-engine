/**
 * Validate, and if that fails, let the model repair it — at most twice.
 *
 *   validate --ok--> 'valid'
 *      |
 *      fail: issues (plain sentences, by check) + what the module holds
 *      v
 *   model picks repair operations (repair.ts) --> applied or refused
 *      |
 *   validate again --ok--> 'repaired'
 *      |
 *      still failing after `maxRetries` model calls --> 'needs_human'
 *
 * Two things are decided by CODE, never by the model (owner's policy, Phase 4):
 *
 *  - ORDER. A module that fails the `order` check is re-sorted into the IR's SOP
 *    order before any model call (`reorderToSopOrder`). The model is never shown
 *    an order issue and has no operation for it. It ends 'repaired' with 0 model
 *    calls, and the fix is written to review.json as a code repair.
 *  - LOSING WORK. A reply that asks to DELETE A RULE, or whose repair REMOVES A
 *    COMPILED STEP (flag_step), ends the loop at once as 'needs_human', even if
 *    the module would then validate (see repair.ts). A module that quietly
 *    stopped teaching something must never read as repaired. The prompt's "do
 *    not remove a safety rule" and "use flag_step only when ..." are only the
 *    first line; this is enforced here.
 *
 * Why a cap, and why 2. Each retry costs a model call, and a model that could
 * not fix a problem with the issue list in front of it twice is unlikely to on
 * a third: by then the problem is usually that the room cannot do what the SOP
 * asks, which is a person's decision. 'needs_human' is not a crash. The module
 * and its remaining issues are kept so someone can read them; the CLI writes it
 * outside src/modules/, where it cannot break the build or the other modules.
 *
 * What is fed back on a retry: the issues still open, any operations that were
 * refused and why, or why the last reply could not be used at all. A schema
 * failure is not retried: repair operations act on a well-formed spec, and a
 * malformed one means the Compile code is wrong, which a model cannot fix.
 *
 * Steps Compile already flagged for a human (review.json) are not issues: they
 * are not in the module, so nothing here sees them or tries to put them back.
 *
 * Pure apart from the `LlmFn` it is handed; every call is returned, so a run
 * can be saved and replayed offline like Extract and Compile.
 */

import { z } from 'zod'
import type { LlmFn } from '../llm'
import { CompileError, ask } from '../compile/text'
import type { CallRecord } from '../compile/text'
import { validateModule } from './checks'
import type { CheckName, GeneratedModule, Issue, PerfectRunSummary, ValidationReport } from './checks'
import { REPAIR_OPS, RepairOpSchema, applyRepair, reorderToSopOrder, repairContext } from './repair'
import type { RepairOp } from './repair'

export const REPAIR_PROMPT_VERSION = 'repair-v1'
export const MAX_RETRIES = 2

export type ValidationStatus = 'valid' | 'repaired' | 'needs_human'

/** Written into review.json, so whoever signs the module off sees how it got here. 'repaired' = fixed by the model or by code. */
export interface ValidationRecord {
  status: ValidationStatus
  /** Model calls made to repair it: 0 means it passed first time. */
  retries: number
  checks: Record<CheckName, 'pass' | 'fail' | 'skipped'>
  perfectRun?: PerfectRunSummary
  /** Why a person must decide although the loop could have gone on (a rule deletion was requested, or a compiled step was removed). */
  needsHumanBecause?: string[]
  /** Fixes made by plain code, no model: today only a re-sort into the SOP's order. Absent when none. */
  codeRepairs?: { kind: 'reorder_steps'; detail: string }[]
  /** Every operation the model asked for, applied or refused, in order. */
  repairs: { retry: number; op: RepairOp['op']; target: string; reason: string; applied: boolean; refusedBecause?: string }[]
  remainingIssues: Issue[]
}

export interface RetryResult {
  status: ValidationStatus
  module: GeneratedModule
  report: ValidationReport
  record: ValidationRecord
  calls: CallRecord[]
}

const REPAIR_SYSTEM =
  'You repair a generated module for a 3D safety-training simulator. The module failed automatic validation; you ' +
  'get the list of issues and what the module holds. You cannot edit the module directly. You may only choose ' +
  'operations from this list, and each operation can only bring back things the training room already has:\n' +
  '- restore_point (point_id): put back a point from room_points_not_in_module.\n' +
  '- restore_action (step_id, action_id): put back one of the step\'s room_actions_of_its_move that has ' +
  'in_this_step false. Its point comes with it.\n' +
  '- remove_rule_ref (step_id, rule_id): take a rule id out of that step\'s on_enter_rule_ids.\n' +
  '- remove_rule (rule_id): delete a rule from the module.\n' +
  '- flag_step (step_id): remove a step the room cannot support and hand it to a human. Use it only when no other ' +
  'operation can fix that step.\n' +
  'Fill only the fields the operation needs and set every other field to "". Give a one-sentence reason for each ' +
  'operation. Use the fewest operations that fix every issue. Do not remove a safety rule to silence an issue it did ' +
  'not cause.'

const replySchema = z.object({ ops: z.array(RepairOpSchema) })

const target = (op: RepairOp) =>
  [op.step_id && `step ${op.step_id}`, op.action_id && `action ${op.action_id}`, op.point_id && `point ${op.point_id}`, op.rule_id && `rule ${op.rule_id}`]
    .filter(Boolean)
    .join(', ')

export async function validateWithRetry(
  module: GeneratedModule,
  opts: { llm: LlmFn; sopText?: string; maxRetries?: number },
): Promise<RetryResult> {
  const maxRetries = opts.maxRetries ?? MAX_RETRIES
  const calls: CallRecord[] = []
  const repairs: ValidationRecord['repairs'] = []
  let current = module
  let report = validateModule(current, { sopText: opts.sopText })
  let feedback: string[] = []
  let retries = 0
  const needsHumanBecause: string[] = []
  const codeRepairs: NonNullable<ValidationRecord['codeRepairs']> = []

  /** Order is code's job: re-sort, say so, and look again. A failed schema is not touched (nothing else can be trusted). */
  const fixOrderByCode = () => {
    if (report.checks.order !== 'fail' || report.checks.schema === 'fail') return
    const out = reorderToSopOrder(current)
    if (!out.moved) return
    current = out.module
    codeRepairs.push({ kind: 'reorder_steps', detail: `${out.from.join(', ')} -> ${out.to.join(', ')}` })
    report = validateModule(current, { sopText: opts.sopText })
  }
  fixOrderByCode()

  while (!report.ok && retries < maxRetries && report.checks.schema !== 'fail' && needsHumanBecause.length === 0) {
    retries++
    const user = JSON.stringify(
      {
        issues: report.issues,
        ...(feedback.length > 0 && { about_your_last_reply: feedback }),
        operations: REPAIR_OPS,
        module: repairContext(current),
      },
      null,
      2,
    )
    let ops: RepairOp[]
    try {
      ops = (await ask(opts.llm, calls, 'repair_module', REPAIR_SYSTEM, user, replySchema)).ops
    } catch (e) {
      if (!(e instanceof CompileError)) throw e
      feedback = [`it could not be used: ${e.message}`]
      continue
    }
    const outcome = applyRepair(current, ops)
    for (const op of ops) {
      const refused = outcome.rejected.find((r) => r.op === op)
      repairs.push({
        retry: retries,
        op: op.op,
        target: target(op),
        reason: op.reason,
        applied: !refused,
        ...(refused && { refusedBecause: refused.why }),
      })
    }
    feedback = [
      ...(ops.length === 0 ? ['it contained no operations'] : []),
      ...outcome.rejected.map((r) => `${r.op.op} (${target(r.op)}) was refused: ${r.why}`),
    ]
    current = outcome.module
    report = validateModule(current, { sopText: opts.sopText })
    fixOrderByCode()
    needsHumanBecause.push(...outcome.needsPerson.map((r) => `${r.op.op} (${target(r.op)}): ${r.why}`))
  }

  const status: ValidationStatus =
    needsHumanBecause.length > 0
      ? 'needs_human'
      : report.ok
        ? retries === 0 && codeRepairs.length === 0
          ? 'valid'
          : 'repaired'
        : 'needs_human'
  const record: ValidationRecord = {
    status,
    retries,
    checks: report.checks,
    ...(report.perfectRun && { perfectRun: report.perfectRun }),
    ...(needsHumanBecause.length > 0 && { needsHumanBecause }),
    ...(codeRepairs.length > 0 && { codeRepairs }),
    repairs,
    remainingIssues: report.issues,
  }
  if (current.review) current = { ...current, review: { ...current.review, validation: record } }
  return { status, module: current, report, record, calls }
}
