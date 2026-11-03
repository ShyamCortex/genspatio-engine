/**
 * Replays the one live Compile run (3 Nov 2026) with NO network access.
 *
 * `fixtures/replies/osha-appA.sonnet-5.5.compile.json` is the saved record of
 * four real calls to anthropic/claude-sonnet-5.5 through OpenRouter:
 * search_assets, write_text, and the Telugu and Hindi drafts. Here each call
 * is answered from the record, and two things are held fixed:
 *
 *   1. The REQUESTS. If the planning code, a prompt or the IR changes, the
 *      request Compile builds no longer equals the recorded one and this fails,
 *      saying to re-record. A recorded answer is only evidence for the question
 *      it was given.
 *   2. The FILES. What Compile produces from those answers, then Validate
 *      (Phase 3, which passes it first time with no model call), must be, byte
 *      for byte, the folder committed at src/modules/gen-osha-appa. So the
 *      module in the repo is provably what the generator makes, not something
 *      that was edited afterwards.
 *
 * Deliberately NOT asserted: that the Telugu or Hindi is any good. It is a
 * machine draft, marked as one in review.json, and no speaker has read it.
 */

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import type { LlmFn } from '../llm'
import { ProcedureIRSchema } from '../extract/ir'
import irRun from '../fixtures/replies/osha-appA.sonnet-5.5.run.json'
import record from '../fixtures/replies/osha-appA.sonnet-5.5.compile.json'
import { compileSop } from './compile'
import { renderModuleFiles } from './emit'
import { stripFixtureHeader } from '../extract/extract'
import { validateWithRetry } from '../validate/retry'

const ir = ProcedureIRSchema.parse(irRun.ir)

const replay: LlmFn = async (req) => {
  const call = record.calls.find((c) => c.schemaName === req.schemaName)
  if (!call) throw new Error(`no recorded call for ${req.schemaName}`)
  expect(
    { system: req.system, user: req.user },
    `the ${req.schemaName} request changed since it was recorded: re-run the live compile and re-save the record`,
  ).toEqual(call.request)
  return call.reply
}

const sopText = stripFixtureHeader(
  readFileSync(fileURLToPath(new URL('../fixtures/osha-1910-147-appA.txt', import.meta.url)), 'utf8'),
)
const noRepair: LlmFn = async () => {
  throw new Error('Validate asked for a repair, but the committed module should pass first time')
}

const moduleDir = fileURLToPath(new URL('../../src/modules/gen-osha-appa/', import.meta.url))
const onDisk = (relative: string) => readFileSync(moduleDir + relative, 'utf8').replace(/\r\n/g, '\n')

describe('saved live run: Compile on OSHA 1910.147 App. A, claude-sonnet-5.5 via OpenRouter', () => {
  it('records which model answered and what it cost', () => {
    expect(record.promptVersion).toBe('compile-v1')
    expect(record.calls.map((c) => c.schemaName)).toEqual(['search_assets', 'write_text', 'translate_te', 'translate_hi'])
    for (const c of record.calls) {
      expect(c.reply.requestedModel).toBe('anthropic/claude-sonnet-5.5')
      expect(c.reply.finishReason).toBe('stop')
      expect(c.reply.usage.costUsd).toBeGreaterThan(0)
    }
  })

  it('compiles and validates, from the recorded answers, to exactly the committed module folder', async () => {
    const compiled = await compileSop(ir, { moduleId: 'gen-osha-appa', llm: replay, sopName: ir.title })
    const checked = await validateWithRetry(compiled, { llm: noRepair, sopText })
    expect(checked.status).toBe('valid')
    const files = renderModuleFiles({ ...compiled, review: checked.module.review! }, ir.title)
    expect(Object.keys(files).sort()).toEqual(
      ['index.ts', 'locales/en.json', 'locales/hi.json', 'locales/te.json', 'review.json', 'spec.json'],
    )
    for (const [relative, text] of Object.entries(files)) {
      expect(onDisk(relative), `${relative} differs from what the generator makes`).toBe(text)
    }
  })

  it('flags the same six steps for a human, and every one carries the SOP\'s own quote', async () => {
    const result = await compileSop(ir, { moduleId: 'gen-osha-appa', llm: replay })
    expect(result.review.summary).toEqual({ irSteps: 13, compiled: 7, flagged: 6 })
    const sopSteps = new Map(ir.steps.map((s) => [s.id, s.source_quote]))
    for (const f of result.review.flagForManualAuthoring) expect(f.sourceQuote).toBe(sopSteps.get(f.irStepId))
  })
})
