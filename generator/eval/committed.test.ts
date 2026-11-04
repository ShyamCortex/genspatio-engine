/**
 * The committed eval table is not a hand-edited document: it is what the code
 * produces from the committed recording.
 *
 * Replays `generator/eval/recordings/eval.json` (the model calls made by the
 * last `run.ts --live`) through the harness as it is NOW, and requires:
 *
 *   - the numbers equal the committed `docs/generator/evals/<date>.json`
 *     (except `mode`, which is "live" in the file and "replay" here);
 *   - the committed markdown is exactly the rendering of that JSON.
 *
 * So a change to a prompt, a check, the planting code or the report that is not
 * followed by a re-run shows up here, naming what to do. Offline: no network,
 * no key.
 */

import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import spec from '../../src/modules/gen-osha-appa/spec.json'
import en from '../../src/modules/gen-osha-appa/locales/en.json'
import te from '../../src/modules/gen-osha-appa/locales/te.json'
import hi from '../../src/modules/gen-osha-appa/locales/hi.json'
import review from '../../src/modules/gen-osha-appa/review.json'
import { ModuleSpecSchema } from '../../src/spec/schema'
import type { Review } from '../compile/compile'
import type { GeneratedModule } from '../validate/checks'
import sopRaw from '../fixtures/osha-1910-147-appA.txt?raw'
import recording from './recordings/eval.json'
import { CASES } from './cases'
import { evaluate } from './evaluate'
import type { EvalResults, Recording } from './evaluate'
import { renderMarkdown } from './report'

const dir = fileURLToPath(new URL('../../docs/generator/evals/', import.meta.url))
const newest = readdirSync(dir)
  .filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f))
  .sort()
  .at(-1)!
const committed = JSON.parse(readFileSync(dir + newest, 'utf8')) as EvalResults
const committedMd = readFileSync(dir + newest.replace('.json', '.md'), 'utf8').replace(/\r\n/g, '\n')

const good: GeneratedModule = {
  spec: ModuleSpecSchema.parse(spec),
  locales: { en, te, hi },
  review: review as unknown as Review,
}

describe(`the committed eval table (${newest})`, () => {
  it('is what the harness produces from the committed recording', async () => {
    const { results } = await evaluate({
      date: committed.date,
      // Every case in cases.ts that the recording holds a run for (a case added but not yet run live is not in it).
      cases: CASES.filter((c) => (recording.runs as Record<string, unknown>)[`sop:${c.id}`]).map((c) => ({
        case: c,
        sopRaw: readFileSync(c.sopFile, 'utf8'),
        goldRaw: JSON.parse(readFileSync(c.goldFile, 'utf8')),
      })),
      plantBase: { module: good, sopRaw, label: 'the committed gen-osha-appa' },
      source: { kind: 'replay', recording: recording as unknown as Recording },
    })
    expect({ ...results, mode: committed.mode }, 'the code no longer reproduces the table: re-run `npx vite-node generator/eval/run.ts --live`').toEqual(
      committed,
    )
  })

  it('has a markdown page that is exactly the rendering of its JSON', () => {
    expect(committedMd).toBe(renderMarkdown(committed))
  })

  it('labels every OSHA Appendix A number as dev, not held out', () => {
    expect(committed.cases.every((c) => c.id !== 'osha-appa' || c.split === 'dev')).toBe(true)
    expect(committedMd).toContain('dev, not held out')
  })

  it('holds the claims the PR makes: all planted defects caught, the control needs no model', () => {
    expect(committed.summary.plantedCaught).toBe(committed.summary.plantedTotal)
    expect(committed.planted.map((p) => p.kind)).toContain('wrong-order')
    expect(committed.control).toEqual({ status: 'valid', calls: 0 })
  })

  it('has no secret in it', () => {
    expect(JSON.stringify(recording) + JSON.stringify(committed)).not.toMatch(/sk-or|bearer\s|api[_-]?key/i)
  })
})
