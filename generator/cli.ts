/**
 * Generator command line. Run with vite-node so the repo's aliases resolve:
 *
 *   npx vite-node generator/cli.ts extract <sop.txt>
 *   npx vite-node generator/cli.ts compare <ir-or-run.json> <gold.json>
 *   npx vite-node generator/cli.ts compile <ir-or-run.json> <module-id>
 *
 * `extract` makes ONE live model call (needs OPENROUTER_API_KEY in .env), prints
 * a summary, and saves the full run under generator/runs/ (git-ignored).
 * `compare` is offline.
 * `compile` makes up to four live calls (search_assets only if a step is left
 * over, write_text, translate te, translate hi), writes the module folder
 * src/modules/<module-id>/, and saves the calls under generator/runs/.
 *
 * This is the only impure entry point: it reads the clock, the files and the
 * environment, and hands plain values to the pure modules.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { buildRunRecord, extract, PROMPT_VERSION, stripFixtureHeader } from './extract/extract'
import { formatIssues, ProcedureIRSchema, type ProcedureIR } from './extract/ir'
import { formatQuoteError } from './extract/quotes'
import { compareIR } from './eval/compareIR'
import { LlmError, llmFromEnv } from './llm'
import { CompileError, compileSop, COMPILE_PROMPT_VERSION } from './compile/compile'
import type { CallRecord } from './compile/compile'
import { renderModuleFiles, writeModuleFiles } from './compile/emit'

const RUNS_DIR = 'generator/runs'

function usage(): never {
  console.log(
    'usage:\n' +
      '  npx vite-node generator/cli.ts extract <sop.txt>\n' +
      '  npx vite-node generator/cli.ts compare <ir-or-run.json> <gold.json>\n' +
      '  npx vite-node generator/cli.ts compile <ir-or-run.json> <module-id>',
  )
  process.exitCode = 2
  throw new Error('bad usage')
}

async function runExtract(sopPath: string) {
  const sopText = stripFixtureHeader(readFileSync(sopPath, 'utf8'))
  const result = await extract(sopText, llmFromEnv())

  const at = new Date().toISOString()
  const record = buildRunRecord(result, { at, sopFile: sopPath, sopChars: sopText.length })
  if (!existsSync(RUNS_DIR)) mkdirSync(RUNS_DIR, { recursive: true })
  const outPath = join(RUNS_DIR, `${at.replace(/[:.]/g, '-')}-extract-${basename(sopPath, '.txt')}.json`)
  writeFileSync(outPath, JSON.stringify(record, null, 2) + '\n', 'utf8')

  const u = result.reply.usage
  console.log(`model      ${result.reply.requestedModel} (served by ${result.reply.model})`)
  console.log(`prompt     ${PROMPT_VERSION}`)
  console.log(`tokens     in ${u.promptTokens ?? 'unknown'}, out ${u.completionTokens ?? 'unknown'}`)
  console.log(`cost       ${u.costUsd === null ? 'not reported' : `$${u.costUsd}`}`)
  console.log(`finish     ${result.reply.finishReason ?? 'unknown'}`)
  if (result.ir) {
    const ir = result.ir
    console.log(
      `extracted  ${ir.steps.length} steps, ${ir.hazards.length} hazards, ${ir.ppe.length} ppe, ` +
        `${ir.tools.length} tools, ${ir.checks.length} checks`,
    )
  }
  for (const line of result.issues) console.log(`ISSUE      ${line}`)
  for (const e of result.quoteErrors) console.log(`QUOTE      ${formatQuoteError(e)}`)
  console.log(`quotes     ${result.ir ? (result.quoteErrors.length === 0 ? 'all found in the SOP' : `${result.quoteErrors.length} problem(s)`) : 'not checked'}`)
  console.log(`result     ${result.ok ? 'OK' : 'NOT OK'}`)
  console.log(`saved      ${outPath}`)
  if (!result.ok) process.exitCode = 1
}

function loadIR(path: string): ProcedureIR {
  const json = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>
  // A run record keeps the IR under `ir`; a gold file is the IR itself.
  const parsed = ProcedureIRSchema.safeParse('ir' in json && json.ir ? json.ir : json)
  if (!parsed.success) {
    throw new Error(`${path} is not a valid ProcedureIR:\n  ${formatIssues(parsed.error.issues).join('\n  ')}`)
  }
  return parsed.data
}

function runCompare(predictedPath: string, goldPath: string) {
  const goldRaw = JSON.parse(readFileSync(goldPath, 'utf8')) as { gold_status?: string }
  const c = compareIR(loadIR(predictedPath), loadIR(goldPath))
  const pct = (x: number) => `${(x * 100).toFixed(0)}%`
  if (goldRaw.gold_status !== 'REVIEWED') {
    console.log(`WARNING    gold is ${goldRaw.gold_status ?? 'unmarked'}, not REVIEWED: these numbers are provisional`)
  }
  console.log(`steps      predicted ${c.predictedSteps}, gold ${c.goldSteps}, matched ${c.matched} (quote overlap >= ${c.threshold})`)
  console.log(`recall     ${pct(c.recall)}`)
  console.log(`precision  ${pct(c.precision)}`)
  console.log(`f1         ${pct(c.f1)}`)
  console.log(`order      ${pct(c.orderAgreement)} of matched steps keep the gold order`)
  console.log(`missed     ${c.missed.join(', ') || 'none'}   (gold steps nothing matched)`)
  console.log(`extra      ${c.extra.join(', ') || 'none'}   (predicted steps that matched nothing)`)
  for (const [k, v] of Object.entries(c.counts)) console.log(`${k.padEnd(10)} predicted ${v.predicted}, gold ${v.gold}`)
}

function saveCompileRun(moduleId: string, irPath: string, at: string, calls: CallRecord[], ok: boolean) {
  if (!existsSync(RUNS_DIR)) mkdirSync(RUNS_DIR, { recursive: true })
  const path = join(RUNS_DIR, `${at.replace(/[:.]/g, '-')}-compile-${moduleId}.json`)
  const record = { kind: 'compile-run', at, ok, moduleId, irFile: irPath, promptVersion: COMPILE_PROMPT_VERSION, calls }
  writeFileSync(path, JSON.stringify(record, null, 2) + '\n', 'utf8')
  return path
}

async function runCompile(irPath: string, moduleId: string) {
  const ir = loadIR(irPath)
  const at = new Date().toISOString()
  let result
  try {
    result = await compileSop(ir, { moduleId, llm: llmFromEnv(), sopName: ir.title })
  } catch (e) {
    if (e instanceof CompileError && e.calls.length > 0) {
      console.log(`saved      ${saveCompileRun(moduleId, irPath, at, e.calls, false)} (failed run, for debugging)`)
    }
    throw e
  }
  const dir = join('src/modules', moduleId)
  const written = writeModuleFiles(dir, renderModuleFiles(result, ir.title))
  const runPath = saveCompileRun(moduleId, irPath, at, result.calls, true)

  const r = result.review
  const cost = result.calls.map((c) => c.reply.usage.costUsd)
  console.log(`module     ${moduleId}`)
  console.log(`steps      ${r.summary.compiled} of ${r.summary.irSteps} compiled, ${r.summary.flagged} flagged for manual authoring`)
  for (const s of r.steps) {
    const what = s.status === 'compiled' ? `-> ${s.move?.id} (${s.move?.placedBy})` : `FLAGGED: ${s.flag?.reason}`
    console.log(`  ${String(s.order).padStart(2)} ${s.verb.padEnd(12)} ${what}`)
  }
  console.log(`rules      ${result.spec.procedure.rules.map((x) => x.id).join(', ') || 'none'}`)
  console.log(`dropped    ${r.rulesDropped.map((x) => x.id).join(', ') || 'none'}`)
  console.log(`calls      ${result.calls.map((c) => c.schemaName).join(', ')}`)
  console.log(`cost       ${cost.every((c) => c !== null) ? `$${cost.reduce((a, b) => a! + b!, 0)!.toFixed(6)}` : 'not fully reported'}`)
  console.log(`wrote      ${written.length} files in ${dir}`)
  console.log(`saved      ${runPath}`)
}

async function main() {
  // vite-node puts the script path at argv[1]; the arguments follow it.
  const args = process.argv.slice(2).filter((a) => a !== '--')
  const [cmd, a, b] = args
  if (cmd === 'extract' && a) return runExtract(a)
  if (cmd === 'compare' && a && b) return runCompare(a, b)
  if (cmd === 'compile' && a && b) return runCompile(a, b)
  usage()
}

main().catch((e) => {
  if (process.exitCode === undefined || process.exitCode === 0) process.exitCode = 1
  if (e instanceof LlmError) console.error(`LLM error: ${e.message}`)
  else if (e instanceof CompileError) console.error(`Compile error: ${e.message}`)
  else if (!(e instanceof Error && e.message === 'bad usage')) console.error(e instanceof Error ? e.message : e)
})
