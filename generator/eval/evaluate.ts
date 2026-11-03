/**
 * Evaluate — run the harness over every case and every planted defect, live or
 * from a recording, and return the numbers plus the recording they came from.
 *
 * A recording is `{ recordedAt, runs }`, where `runs` maps a run key
 * (`sop:<case id>`, `planted:<kind>`, `control`) to the model calls that run
 * made, in order. Live: each run gets a fresh list, filled by `recordingLlm`.
 * Replay: each run is answered from its own list and nothing else.
 *
 * Pure apart from the `LlmFn` and clock it is handed; no files, no env.
 */

import type { LlmFn } from '../llm'
import { PROMPT_VERSION, stripFixtureHeader } from '../extract/extract'
import { COMPILE_PROMPT_VERSION } from '../compile/text'
import { REPAIR_PROMPT_VERSION, validateWithRetry } from '../validate/retry'
import { PLANTS } from '../validate/plant'
import type { GeneratedModule } from '../validate/checks'
import { recordingLlm, replayLlm, runCase, runPlanted, spend } from './harness'
import type { CaseResult, Entry, EvalCase, PlantedResult, Spend } from './harness'

export interface Recording {
  recordedAt: string
  runs: Record<string, Entry[]>
}

export interface CaseInput {
  case: EvalCase
  sopRaw: string
  goldRaw: unknown
}

export interface EvalResults {
  schemaVersion: 1
  date: string
  mode: 'live' | 'replay'
  /** When the model calls in the recording were actually made. */
  recordedAt: string
  models: { requested: string[]; served: string[] }
  promptVersions: { extract: string; compile: string; repair: string }
  cases: CaseResult[]
  /** The good module, validated with no planted error: it must pass with no model call. */
  control: { status: string; calls: number }
  plantBase: string
  planted: PlantedResult[]
  summary: {
    sops: number
    outcomes: Record<CaseResult['outcome'], number>
    plantedCaught: number
    plantedTotal: number
    plantedEndedNeedsHuman: number
    total: Spend
  }
}

export async function evaluate(opts: {
  date: string
  cases: CaseInput[]
  plantBase: { module: GeneratedModule; sopRaw: string; label: string }
  /** Live: the real model and a clock. Replay: the recording to answer from. */
  source: { kind: 'live'; llm: LlmFn; clock: () => number; recordedAt: string } | { kind: 'replay'; recording: Recording }
}): Promise<{ results: EvalResults; recording: Recording }> {
  const runs: Record<string, Entry[]> = {}
  const { source } = opts

  /** A fresh LlmFn and the list of calls it will have made, for one run key. */
  const llmFor = (key: string): { llm: LlmFn; entries: Entry[] } => {
    if (source.kind === 'live') {
      const entries: Entry[] = []
      runs[key] = entries
      return { llm: recordingLlm(source.llm, entries, source.clock), entries }
    }
    const recorded = source.recording.runs[key]
    if (!recorded) throw new Error(`the recording has no run "${key}"; re-record with --live`)
    runs[key] = recorded
    const { llm, used } = replayLlm(recorded, key)
    return { llm, entries: used }
  }
  /** After a run, a replay must have used every recorded call: leftovers mean the pipeline now asks less than it did. */
  const finish = (key: string, used: Entry[]) => {
    if (used.length !== runs[key].length) {
      throw new Error(`${key}: the pipeline made ${used.length} model calls but ${runs[key].length} were recorded; re-record with --live`)
    }
  }

  const cases: CaseResult[] = []
  for (const input of opts.cases) {
    const key = `sop:${input.case.id}`
    const { llm, entries } = llmFor(key)
    cases.push(await runCase(input.case, { sopRaw: input.sopRaw, goldRaw: input.goldRaw, llm, entries }))
    finish(key, entries)
  }

  const sopText = stripFixtureHeader(opts.plantBase.sopRaw)
  const planted: PlantedResult[] = []
  for (const kind of PLANTS) {
    const key = `planted:${kind}`
    const { llm, entries } = llmFor(key)
    planted.push(await runPlanted(opts.plantBase.module, kind, { sopText, llm, entries }))
    finish(key, entries)
  }

  const controlKey = 'control'
  const control = llmFor(controlKey)
  const controlOut = await validateWithRetry(opts.plantBase.module, { llm: control.llm, sopText })
  finish(controlKey, control.entries)

  const all = Object.values(runs).flat()
  const outcomes = { valid: 0, repaired: 0, needs_human: 0, no_module: 0 }
  for (const c of cases) outcomes[c.outcome]++
  const recordedAt = source.kind === 'live' ? source.recordedAt : source.recording.recordedAt
  return {
    results: {
      schemaVersion: 1,
      date: opts.date,
      mode: source.kind,
      recordedAt,
      models: {
        requested: [...new Set(all.map((e) => e.reply.requestedModel))].sort(),
        served: [...new Set(all.map((e) => e.reply.model))].sort(),
      },
      promptVersions: { extract: PROMPT_VERSION, compile: COMPILE_PROMPT_VERSION, repair: REPAIR_PROMPT_VERSION },
      cases,
      control: { status: controlOut.status, calls: controlOut.calls.length },
      plantBase: opts.plantBase.label,
      planted,
      summary: {
        sops: cases.length,
        outcomes,
        plantedCaught: planted.filter((p) => p.caught).length,
        plantedTotal: planted.length,
        plantedEndedNeedsHuman: planted.filter((p) => p.status === 'needs_human').length,
        total: spend(all),
      },
    },
    recording: { recordedAt, runs },
  }
}
