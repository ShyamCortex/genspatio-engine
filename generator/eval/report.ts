/**
 * Report — the eval results as one markdown page. Pure: results in, text out.
 *
 * Every number on the page comes from `EvalResults`; the only prose that is not
 * computed is the "how to read this" list, which states limits of the method
 * (one sample, a draft gold) and not results.
 *
 * The OSHA Appendix A numbers carry the label "dev, not held out": the SOP and
 * its gold were looked at while the extractor, the move table and the checks
 * were being built, so they say the pipeline works on that SOP, not that it
 * generalises. A held-out SOP is one whose gold was written before its first
 * model run.
 */

import { PLANT_DESCRIPTIONS } from '../validate/plant'
import type { CaseResult, PlantedResult, Spend } from './harness'
import type { EvalResults } from './evaluate'

const pct = (x: number | null) => (x === null ? 'n/a' : `${(x * 100).toFixed(0)}%`)
const usd = (x: number | null) => (x === null ? 'not reported' : `$${x.toFixed(4)}`)
const secs = (ms: number) => `${(ms / 1000).toFixed(1)} s`
const tokens = (s: Spend) =>
  s.promptTokens === null || s.completionTokens === null ? 'not reported' : `${s.promptTokens.toLocaleString('en-US')} in / ${s.completionTokens.toLocaleString('en-US')} out`
const cell = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ')
const split = (c: CaseResult) => (c.split === 'dev' ? 'dev, not held out' : 'held out')

export function renderMarkdown(r: EvalResults): string {
  const out: string[] = []
  const line = (s = '') => out.push(s)
  const row = (cells: string[]) => line(`| ${cells.map(cell).join(' | ')} |`)

  line(`# Generator evals — ${r.date}`)
  line()
  line(
    `Mode: **${r.mode}**. The model calls were made on ${r.recordedAt}` +
      (r.mode === 'replay' ? ' and are replayed from a recording, so cost and time below are the recorded ones.' : '.') +
      ` Model: ${r.models.requested.join(', ')} (served by ${r.models.served.join(', ')}). ` +
      `Prompts: extract \`${r.promptVersions.extract}\`, compile \`${r.promptVersions.compile}\`, repair \`${r.promptVersions.repair}\`.`,
  )
  line()
  const devCases = r.cases.filter((c) => c.split === 'dev')
  if (devCases.length > 0) {
    line(
      `> **${devCases.map((c) => c.title).join('; ')}: dev, not held out.** ` +
        'It was read and run while the extractor, the move table and the checks were being built, so every number for it shows the pipeline works on that SOP, not that it works on others. ' +
        (devCases.every((c) => c.goldStatus === 'DRAFT')
          ? 'Its gold IR is a DRAFT: written from the SOP text before any model run, and not yet reviewed by the owner.'
          : `Gold status: ${[...new Set(devCases.map((c) => c.goldStatus))].join(', ')}.`),
    )
    line()
  }

  // ---- per SOP -------------------------------------------------------------
  line('## Per SOP')
  line()
  row(['', ...r.cases.map((c) => c.title)])
  row(['---', ...r.cases.map(() => '---')])
  const rows: [string, (c: CaseResult) => string][] = [
    ['Split', split],
    ['Extraction valid (schema + every quote found)', (c) => (c.extraction.ok ? 'yes' : `NO: ${c.extraction.issues.join('; ') || `${c.extraction.quoteErrors} quote error(s)`}`)],
    ['Steps extracted / in gold', (c) => `${c.extraction.steps} / ${c.extraction.goldSteps ?? 'n/a'}`],
    ['Step recall (matched / gold)', (c) => `${pct(c.extraction.recall)} (${c.extraction.matched ?? 'n/a'} / ${c.extraction.goldSteps ?? 'n/a'})`],
    ['Step precision (matched / extracted)', (c) => `${pct(c.extraction.precision)} (${c.extraction.matched ?? 'n/a'} / ${c.extraction.steps})`],
    ['Matched steps in gold order', (c) => pct(c.extraction.orderAgreement)],
    ['Gold steps missed', (c) => c.extraction.missed.join(', ') || 'none'],
    ['Extracted steps matching nothing', (c) => c.extraction.extra.join(', ') || 'none'],
    ['Quote errors (empty or not in the SOP)', (c) => `${c.extraction.quoteErrors} of ${c.extraction.quotesChecked}`],
    ['Steps compiled / flagged for a human / in IR', (c) => (c.compile?.ok ? `${c.compile.compiled} / ${c.compile.flagged} / ${c.compile.irSteps}` : 'no module')],
    ['Compiled by rule / by model suggestion', (c) => (c.compile?.ok ? `${c.compile.placedByRule} / ${c.compile.placedBySearch}` : 'n/a')],
    ['Validator result', (c) => c.validation?.status ?? c.outcome],
    ['Repair calls (retries)', (c) => (c.validation ? String(c.validation.retries) : 'n/a')],
    ['Fixed by code (no model)', (c) => (c.validation ? c.validation.codeRepairs.join('; ') || 'none' : 'n/a')],
    ['Checks still failing', (c) => (c.validation ? Object.entries(c.validation.checks).filter(([, s]) => s === 'fail').map(([k]) => k).join(', ') || 'none' : 'n/a')],
    ['Model calls', (c) => String(c.total.calls)],
    ['Tokens', (c) => tokens(c.total)],
    ['Cost', (c) => usd(c.total.costUsd)],
    ['Time in model calls', (c) => secs(c.total.latencyMs)],
  ]
  for (const [label, f] of rows) row([label, ...r.cases.map(f)])
  line()
  line('Cost and time by stage:')
  line()
  row(['SOP', 'Extract', 'Compile', 'Validate + repair'])
  row(['---', '---', '---', '---'])
  const stage = (s: Spend | undefined) => (s ? `${s.calls} call(s), ${usd(s.costUsd)}, ${secs(s.latencyMs)}` : 'not run')
  for (const c of r.cases) row([c.title, stage(c.extraction.spend), stage(c.compile?.spend), stage(c.validation?.spend)])
  line()

  // ---- planted defects ------------------------------------------------------
  line('## Planted defects')
  line()
  line(
    `Each defect is put into a copy of the good module (${r.plantBase}) and the validator is run on it. ` +
      '**Caught** means the validator\'s first look failed; **ended as** is where the repair loop (at most 2 model calls) finished. ' +
      'A wrong step order is fixed by code, never by the model; a repair that deletes a rule or removes a compiled step always ends as needs_human. ' +
      `Control: the unplanted module is \`${r.control.status}\` with ${r.control.calls} model call(s).`,
  )
  line()
  row(['Defect', 'What was planted', 'Caught', 'Caught by check', 'Ended as', 'Fixed by code', 'Repair calls', 'What the model asked for', 'Cost'])
  row(['---', '---', '---', '---', '---', '---', '---', '---', '---'])
  const ops = (p: PlantedResult) =>
    p.retries === 0 ? 'no model call' : p.ops.length === 0 ? '(nothing usable)' : p.ops.map((o) => `${o.op} ${o.target}${o.applied ? '' : ' (refused)'}`).join('; ')
  for (const p of r.planted) {
    row([
      p.kind,
      PLANT_DESCRIPTIONS[p.kind],
      p.caught ? 'yes' : '**NO**',
      p.caughtBy.join(', ') || 'none',
      p.status,
      p.codeRepairs.join('; ') || 'no',
      String(p.retries),
      ops(p),
      usd(p.spend.costUsd),
    ])
  }
  line()
  const stopped = r.planted.filter((p) => p.needsHumanBecause.length > 0)
  for (const p of stopped) line(`- \`${p.kind}\` was sent to a person by the repair block: ${p.needsHumanBecause.join('; ')}`)
  if (stopped.length > 0) line()

  // ---- totals ---------------------------------------------------------------
  const s = r.summary
  line('## Totals')
  line()
  line(`- SOPs run: ${s.sops} (${devCases.length} dev, ${s.sops - devCases.length} held out).`)
  line(
    `- Outcomes: ${s.outcomes.valid} valid on the first look, ${s.outcomes.repaired} repaired (by code or the model), ` +
      `${s.outcomes.needs_human} needing a person, ${s.outcomes.no_module} with no module.`,
  )
  line(`- Planted defects caught: **${s.plantedCaught} of ${s.plantedTotal}**; ${s.plantedEndedNeedsHuman} of them ended as needs_human.`)
  line(`- Model calls: ${s.total.calls}. Tokens: ${tokens(s.total)}. Cost: ${usd(s.total.costUsd)} as reported by the provider. Time in model calls: ${secs(s.total.latencyMs)}.`)
  line()

  // ---- reading -------------------------------------------------------------
  line('## How to read this')
  line()
  line('- One run per SOP is one sample. The model\'s replies vary between runs, so a second run could score differently.')
  line('- Recall and precision match steps by the words of their source quote (overlap of at least 0.5), not by wording or id. Hazards, tools and checks are not scored.')
  line('- "Compiled" means the step was placed on something the LOTO room can do; "flagged" means it was handed to a person with its quote. Flagging is the designed answer to a step the room cannot do, so a lower compiled count is not a failure by itself.')
  line('- The order check holds the module to the order of the IR. It does not judge the IR: an SOP that is itself in a physically unsafe order would pass it.')
  line('- Order is repaired by code (re-sorting the steps into the IR\'s order), never by the model. Any repair that removes a compiled step, or deletes a rule, ends as needs_human, so "repaired" never means a step was dropped.')
  line('- "Valid" and "repaired" mean the module plays and a perfect trainee scores full marks. They do not mean the Telugu and Hindi are correct (machine drafts) or that an expert has signed it off.')
  line('- Time is the sum of the model calls\' own latency, measured live; the pipeline\'s own computing is not included.')
  line()
  return out.join('\n')
}
