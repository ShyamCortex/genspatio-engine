/**
 * Replays the one live Validate + retry run (3 Nov 2026) with NO network access.
 *
 * `fixtures/replies/osha-appA.sonnet-5.5.repair.json` is the saved record of
 * `npx vite-node generator/cli.ts validate gen-osha-appa <sop> --plant
 * unreachable-step`: the committed module with "pick up the hasp" removed from
 * the lock step, so nothing from that step on can be reached. One real call to
 * anthropic/claude-sonnet-5.5 through OpenRouter answered with one operation.
 *
 * As with Compile's replay, the REQUEST is held fixed (a changed prompt, check
 * message or module means the recorded answer no longer answers it: re-record),
 * and the RESULT must be what the live run printed: repaired on the first retry,
 * back to exactly the committed spec.
 */

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import spec from '../../src/modules/gen-osha-appa/spec.json'
import en from '../../src/modules/gen-osha-appa/locales/en.json'
import te from '../../src/modules/gen-osha-appa/locales/te.json'
import hi from '../../src/modules/gen-osha-appa/locales/hi.json'
import review from '../../src/modules/gen-osha-appa/review.json'
import { ModuleSpecSchema } from '../../src/spec/schema'
import record from '../fixtures/replies/osha-appA.sonnet-5.5.repair.json'
import { stripFixtureHeader } from '../extract/extract'
import type { Review } from '../compile/compile'
import type { LlmFn } from '../llm'
import type { GeneratedModule } from './checks'
import { plant } from './plant'
import { REPAIR_PROMPT_VERSION, validateWithRetry } from './retry'

const sopText = stripFixtureHeader(
  readFileSync(fileURLToPath(new URL('../fixtures/osha-1910-147-appA.txt', import.meta.url)), 'utf8'),
)
const committed: GeneratedModule = {
  spec: ModuleSpecSchema.parse(spec),
  locales: { en, te, hi },
  review: review as unknown as Review,
}

let calls = 0
const replay: LlmFn = async (req) => {
  const call = record.calls[calls++]
  if (!call) throw new Error('more repair calls than were recorded')
  expect(call.schemaName).toBe(req.schemaName)
  expect(
    { system: req.system, user: req.user },
    'the repair request changed since it was recorded: re-run the live demo and re-save the record',
  ).toEqual(call.request)
  return call.reply
}

describe('saved live run: a planted unreachable step, repaired by claude-sonnet-5.5 via OpenRouter', () => {
  it('records the model, the cost and the plant', () => {
    expect(record).toMatchObject({ plant: 'unreachable-step', status: 'repaired', promptVersion: REPAIR_PROMPT_VERSION })
    expect(record.calls).toHaveLength(1)
    const reply = record.calls[0].reply
    expect(reply.requestedModel).toBe('anthropic/claude-sonnet-5.5')
    expect(reply.finishReason).toBe('stop')
    expect(reply.usage.costUsd).toBeGreaterThan(0)
  })

  it('replays to a repair on the first retry that restores exactly the committed spec', async () => {
    calls = 0
    const out = await validateWithRetry(plant(committed, 'unreachable-step'), { llm: replay, sopText })
    expect(out.status).toBe('repaired')
    expect(calls).toBe(1)
    expect(out.record.repairs).toEqual([
      expect.objectContaining({ retry: 1, op: 'restore_action', target: 'step s5, action a-hasp-pick', applied: true }),
    ])
    expect(out.module.spec).toEqual(committed.spec)
    expect(out.module.locales).toEqual(committed.locales)
  })
})
