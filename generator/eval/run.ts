/**
 * Eval runner — the impure edge of the eval harness.
 *
 *   npx vite-node generator/eval/run.ts            replay the committed recording (no network, no key)
 *   npx vite-node generator/eval/run.ts --live     call the model, re-record, and write the table
 *
 * Both write `docs/generator/evals/<date>.md` and `.json` (the date is today's,
 * or `--date YYYY-MM-DD`). `--live` also writes the recording the replay reads
 * (`generator/eval/recordings/eval.json`). A live run costs real money: one run
 * of the pipeline per SOP in `cases.ts` plus the planted defects, a few tenths
 * of a dollar; the report states the actual figure. A replay skips any case
 * that has no recorded run yet and says so.
 *
 * The cases are in `cases.ts`. A case is only run once its SOP and gold files
 * exist, so adding an SOP to the list before its gold is written fails loudly
 * instead of running the model on it.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { ModuleSpecSchema } from '../../src/spec/schema'
import { llmFromEnv } from '../llm'
import type { Review } from '../compile/compile'
import type { GeneratedModule } from '../validate/checks'
import { CASES, PLANT_BASE } from './cases'
import { evaluate } from './evaluate'
import type { Recording } from './evaluate'
import { renderMarkdown } from './report'

const RECORDING = 'generator/eval/recordings/eval.json'
const OUT_DIR = 'docs/generator/evals'

const read = (path: string) => readFileSync(path, 'utf8')
const readJson = (path: string) => JSON.parse(read(path))

function loadModule(moduleId: string): GeneratedModule {
  const dir = join('src/modules', moduleId)
  return {
    spec: ModuleSpecSchema.parse(readJson(join(dir, 'spec.json'))),
    locales: { en: readJson(join(dir, 'locales/en.json')), te: readJson(join(dir, 'locales/te.json')), hi: readJson(join(dir, 'locales/hi.json')) },
    review: readJson(join(dir, 'review.json')) as Review,
  }
}

async function main() {
  const args = process.argv.slice(2).filter((a) => a !== '--')
  const live = args.includes('--live')
  const dateAt = args.indexOf('--date')
  const now = new Date()
  const date = dateAt >= 0 ? args[dateAt + 1] : now.toISOString().slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? '')) throw new Error('--date must look like 2026-11-03')

  for (const c of CASES) {
    for (const f of [c.sopFile, c.goldFile]) if (!existsSync(f)) throw new Error(`case ${c.id}: ${f} does not exist`)
  }
  // Live runs every case, each once. A replay can only run what was recorded: a case added to
  // cases.ts but not yet run live is listed and skipped, never invented.
  const recorded = live ? null : (readJson(RECORDING) as Recording)
  const runnable = recorded ? CASES.filter((c) => recorded.runs[`sop:${c.id}`]) : CASES
  const skipped = CASES.filter((c) => !runnable.includes(c))
  if (skipped.length > 0) console.log(`not yet recorded (skipped in replay): ${skipped.map((c) => c.id).join(', ')}`)
  const cases = runnable.map((c) => ({ case: c, sopRaw: read(c.sopFile), goldRaw: readJson(c.goldFile) }))
  const plantBase = { module: loadModule(PLANT_BASE.moduleId), sopRaw: read(PLANT_BASE.sopFile), label: PLANT_BASE.label }

  const { results, recording } = live
    ? await evaluate({
        date,
        cases,
        plantBase,
        source: { kind: 'live', llm: llmFromEnv(), clock: () => performance.now(), recordedAt: now.toISOString() },
      })
    : await evaluate({ date, cases, plantBase, source: { kind: 'replay', recording: recorded! } })

  if (live) {
    mkdirSync('generator/eval/recordings', { recursive: true })
    writeFileSync(RECORDING, JSON.stringify(recording, null, 2) + '\n', 'utf8')
  }
  mkdirSync(OUT_DIR, { recursive: true })
  writeFileSync(join(OUT_DIR, `${date}.json`), JSON.stringify(results, null, 2) + '\n', 'utf8')
  writeFileSync(join(OUT_DIR, `${date}.md`), renderMarkdown(results), 'utf8')

  const s = results.summary
  console.log(`mode       ${results.mode}${live ? ` (recording written to ${RECORDING})` : ''}`)
  console.log(`sops       ${s.sops}: ${JSON.stringify(s.outcomes)}`)
  console.log(`planted    ${s.plantedCaught} of ${s.plantedTotal} caught, ${s.plantedEndedNeedsHuman} ended as needs_human`)
  console.log(`calls      ${s.total.calls}, cost ${s.total.costUsd === null ? 'not reported' : `$${s.total.costUsd}`}, time ${(s.total.latencyMs / 1000).toFixed(1)} s`)
  console.log(`wrote      ${join(OUT_DIR, `${date}.md`)} and .json`)
}

main().catch((e) => {
  process.exitCode = 1
  console.error(e instanceof Error ? e.message : e)
})
