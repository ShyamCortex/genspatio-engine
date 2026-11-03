/**
 * Generator command line. Run with vite-node so the repo's aliases resolve:
 *
 *   npx vite-node generator/cli.ts extract <sop.txt>
 *   npx vite-node generator/cli.ts compare <ir-or-run.json> <gold.json>
 *   npx vite-node generator/cli.ts compile <ir-or-run.json> <module-id> [sop.txt]
 *   npx vite-node generator/cli.ts validate <module-id> <sop.txt> [--plant <kind>]
 *
 * `extract` makes ONE live model call (needs OPENROUTER_API_KEY in .env), prints
 * a summary, and saves the full run under generator/runs/ (git-ignored).
 * `compare` is offline.
 * `compile` makes up to four live calls (search_assets only if a step is left
 * over, write_text, translate te, translate hi), then validates the module and,
 * if it fails, lets the model repair it (at most two more calls). Only a module
 * that passes is written to src/modules/<module-id>/; one that still fails goes
 * to generator/runs/ for a human, where it cannot break the build or the other
 * modules. The SOP text (for the quote check) is the third argument, or the file
 * the run record names. The calls are saved under generator/runs/.
 * `validate` checks a module folder that already exists, and needs no key unless
 * it has to repair. With --plant it first breaks a copy on purpose
 * (generator/validate/plant.ts) to show the repair loop live, and writes no
 * module file at all.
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
import type { LlmFn } from './llm'
import { formatIssue } from './validate/checks'
import type { GeneratedModule } from './validate/checks'
import { REPAIR_PROMPT_VERSION, validateWithRetry } from './validate/retry'
import type { RetryResult } from './validate/retry'
import { PLANTS, plant } from './validate/plant'
import type { PlantKind } from './validate/plant'

const RUNS_DIR = 'generator/runs'

function usage(): never {
  console.log(
    'usage:\n' +
      '  npx vite-node generator/cli.ts extract <sop.txt>\n' +
      '  npx vite-node generator/cli.ts compare <ir-or-run.json> <gold.json>\n' +
      '  npx vite-node generator/cli.ts compile <ir-or-run.json> <module-id> [sop.txt]\n' +
      `  npx vite-node generator/cli.ts validate <module-id> <sop.txt> [--plant ${PLANTS.join('|')}]`,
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

const stamp = (at: string) => at.replace(/[:.]/g, '-')

function saveRun(name: string, record: Record<string, unknown>) {
  if (!existsSync(RUNS_DIR)) mkdirSync(RUNS_DIR, { recursive: true })
  const path = join(RUNS_DIR, `${stamp(record.at as string)}-${name}.json`)
  writeFileSync(path, JSON.stringify(record, null, 2) + '\n', 'utf8')
  return path
}

function saveCompileRun(
  moduleId: string,
  irPath: string,
  at: string,
  calls: CallRecord[],
  ok: boolean,
  validation?: { status: string; calls: CallRecord[] },
) {
  return saveRun(`compile-${moduleId}`, {
    kind: 'compile-run',
    at,
    ok,
    moduleId,
    irFile: irPath,
    promptVersion: COMPILE_PROMPT_VERSION,
    calls,
    ...(validation && { validation: { ...validation, promptVersion: REPAIR_PROMPT_VERSION } }),
  })
}

/** The model, created on first use: a module that passes first time needs no key. */
function lazyLlm(): LlmFn {
  let llm: LlmFn | undefined
  return (req) => (llm ??= llmFromEnv())(req)
}

/** The SOP the IR came from: given on the command line, or named in the extract run record. */
function loadSopText(irPath: string, given?: string): string {
  const named = (JSON.parse(readFileSync(irPath, 'utf8')) as { sop?: { file?: string } }).sop?.file
  const path = given ?? named
  if (!path) throw new Error(`${irPath} does not name its SOP; pass the SOP file as the third argument (the quote check needs it)`)
  return stripFixtureHeader(readFileSync(path, 'utf8'))
}

function printValidation(v: RetryResult) {
  const r = v.record
  console.log(`validation ${v.status}, after ${r.retries} repair call(s)`)
  for (const [check, state] of Object.entries(r.checks)) console.log(`  ${check.padEnd(13)} ${state}`)
  if (r.perfectRun) {
    const p = r.perfectRun
    console.log(
      `  perfect trainee: ${p.status}, ${p.violations.length} violation(s), ${p.procedureEarned}/${p.procedureMax} marks` +
        (p.stuck ? `, stuck at ${p.stuck}` : ''),
    )
  }
  for (const x of r.repairs) {
    const how = x.applied ? 'applied' : `REFUSED: ${x.refusedBecause}`
    console.log(`  repair ${x.retry}: ${x.op} (${x.target}) ${how}. Model's reason: ${x.reason}`)
  }
  for (const i of r.remainingIssues) console.log(`  ISSUE ${formatIssue(i)}`)
  if (v.calls.length > 0) {
    const cost = v.calls.map((c) => c.reply.usage.costUsd)
    console.log(`  repair cost ${cost.every((c) => c !== null) ? `$${cost.reduce((a, b) => a! + b!, 0)!.toFixed(6)}` : 'not fully reported'}`)
  }
}

async function runCompile(irPath: string, moduleId: string, sopPath?: string) {
  const ir = loadIR(irPath)
  const sopText = loadSopText(irPath, sopPath)
  const at = new Date().toISOString()
  const llm = llmFromEnv()
  let result
  try {
    result = await compileSop(ir, { moduleId, llm, sopName: ir.title })
  } catch (e) {
    if (e instanceof CompileError && e.calls.length > 0) {
      console.log(`saved      ${saveCompileRun(moduleId, irPath, at, e.calls, false)} (failed run, for debugging)`)
    }
    throw e
  }
  const checked = await validateWithRetry(result, { llm, sopText })
  result = { ...result, ...checked.module }
  const ok = checked.status !== 'needs_human'
  // A module that still fails never reaches src/modules/: there it would break the build and the other modules.
  const dir = ok ? join('src/modules', moduleId) : join(RUNS_DIR, `${stamp(at)}-needs-human-${moduleId}`)
  const written = writeModuleFiles(dir, renderModuleFiles(result, ir.title))
  const runPath = saveCompileRun(moduleId, irPath, at, result.calls, ok, { status: checked.status, calls: checked.calls })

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
  printValidation(checked)
  console.log(`wrote      ${written.length} files in ${dir}${ok ? '' : '  (NEEDS A HUMAN: not written to src/modules)'}`)
  console.log(`saved      ${runPath}`)
  if (!ok) process.exitCode = 1
}

function readModuleFolder(moduleId: string): GeneratedModule {
  const dir = join('src/modules', moduleId)
  const read = (relative: string) => JSON.parse(readFileSync(join(dir, relative), 'utf8'))
  return {
    spec: read('spec.json'),
    locales: { en: read('locales/en.json'), te: read('locales/te.json'), hi: read('locales/hi.json') },
    review: read('review.json'),
  }
}

async function runValidate(moduleId: string, sopPath: string, plantKind?: string) {
  if (plantKind !== undefined && !(PLANTS as readonly string[]).includes(plantKind)) {
    throw new Error(`--plant must be one of: ${PLANTS.join(', ')}`)
  }
  const at = new Date().toISOString()
  const sopText = stripFixtureHeader(readFileSync(sopPath, 'utf8'))
  const original = readModuleFolder(moduleId)
  const input = plantKind ? plant(original, plantKind as PlantKind) : original
  if (plantKind) console.log(`planted    ${plantKind} (in memory only; no module file is written)`)

  const checked = await validateWithRetry(input, { llm: lazyLlm(), sopText })
  printValidation(checked)
  const sameAsCommitted = JSON.stringify(checked.module.spec) === JSON.stringify(original.spec)

  if (checked.calls.length > 0) {
    const path = saveRun(`validate-${moduleId}${plantKind ? `-${plantKind}` : ''}`, {
      kind: 'validate-run',
      at,
      moduleId,
      sopFile: sopPath,
      plant: plantKind ?? null,
      status: checked.status,
      promptVersion: REPAIR_PROMPT_VERSION,
      ...(plantKind && { repairedSpecEqualsCommitted: sameAsCommitted }),
      repairs: checked.record.repairs,
      calls: checked.calls,
    })
    console.log(`saved      ${path}`)
  }
  if (plantKind) {
    console.log(`result     the repaired spec ${sameAsCommitted ? 'IS' : 'is NOT'} identical to the committed one`)
  } else if (checked.status === 'repaired') {
    const review = checked.module.review!
    writeModuleFiles(
      join('src/modules', moduleId),
      renderModuleFiles({ moduleId, spec: checked.module.spec, locales: checked.module.locales, review, calls: [] }, review.generatedFromSop),
    )
    console.log(`wrote      the repaired module back to src/modules/${moduleId}`)
  }
  if (checked.status === 'needs_human') process.exitCode = 1
}

async function main() {
  // vite-node puts the script path at argv[1]; the arguments follow it.
  const args = process.argv.slice(2).filter((a) => a !== '--')
  const plantAt = args.indexOf('--plant')
  const plantKind = plantAt >= 0 ? (args[plantAt + 1] ?? '') : undefined
  const [cmd, a, b, c] = plantAt >= 0 ? args.slice(0, plantAt) : args
  if (cmd === 'extract' && a) return runExtract(a)
  if (cmd === 'compare' && a && b) return runCompare(a, b)
  if (cmd === 'compile' && a && b) return runCompile(a, b, c)
  if (cmd === 'validate' && a && b) return runValidate(a, b, plantKind)
  usage()
}

main().catch((e) => {
  if (process.exitCode === undefined || process.exitCode === 0) process.exitCode = 1
  if (e instanceof LlmError) console.error(`LLM error: ${e.message}`)
  else if (e instanceof CompileError) console.error(`Compile error: ${e.message}`)
  else if (!(e instanceof Error && e.message === 'bad usage')) console.error(e instanceof Error ? e.message : e)
})
