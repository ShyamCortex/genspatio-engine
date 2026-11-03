import { describe, expect, it } from 'vitest'
import type { IRStep, ProcedureIR } from '../extract/ir'
import { compareIR, compareSteps, jaccard, quoteWords } from './compareIR'

const step = (id: string, quote: string): IRStep => ({
  id,
  order: 1,
  section: '',
  verb: 'x',
  action: 'x',
  source_quote: quote,
  hazard_ids: [],
  ppe_ids: [],
  tool_ids: [],
  check_ids: [],
})

const A = 'Notify all affected employees that servicing is required.'
const B = 'Shut the machine down by the normal stopping procedure.'
const C = 'Lock out the energy isolating device with an individual lock.'
const D = 'Verify that the controls are in neutral.'

describe('quote similarity', () => {
  it('ignores case, punctuation and curly quotes', () => {
    expect(quoteWords('Return to “off” position.')).toEqual(new Set(['return', 'to', 'off', 'position']))
  })
  it('is 1 for identical sets, 0 for disjoint, and 0 (not NaN) for two empty', () => {
    expect(jaccard(quoteWords(A), quoteWords(A))).toBe(1)
    expect(jaccard(quoteWords(A), quoteWords(B))).toBeLessThan(0.2)
    expect(jaccard(new Set(), new Set())).toBe(0)
  })
})

describe('compareSteps', () => {
  it('scores a perfect match as 1 / 1 / 1 with order kept', () => {
    const gold = [step('g1', A), step('g2', B), step('g3', C)]
    const pred = [step('p1', A), step('p2', B), step('p3', C)]
    expect(compareSteps(pred, gold)).toMatchObject({ matched: 3, recall: 1, precision: 1, f1: 1, orderAgreement: 1, missed: [], extra: [] })
  })

  it('matches by quote, not by id or position, so a reworded id and reordering are tolerated but reported', () => {
    const gold = [step('g1', A), step('g2', B), step('g3', C)]
    const pred = [step('x', C), step('y', A), step('z', B)]
    const r = compareSteps(pred, gold)
    expect(r.matched).toBe(3)
    expect(r.recall).toBe(1)
    expect(r.orderAgreement).toBeCloseTo(2 / 3)
    expect(r.matches.map((m) => `${m.predictedId}->${m.goldId}`)).toEqual(['x->g3', 'y->g1', 'z->g2'])
  })

  it('counts a missed gold step against recall and an invented one against precision', () => {
    const gold = [step('g1', A), step('g2', B), step('g3', C), step('g4', D)]
    const pred = [step('p1', A), step('p2', B), step('p3', 'Wear a full face shield at all times.')]
    const r = compareSteps(pred, gold)
    expect(r.matched).toBe(2)
    expect(r.recall).toBeCloseTo(2 / 4)
    expect(r.precision).toBeCloseTo(2 / 3)
    expect(r.missed).toEqual(['g3', 'g4'])
    expect(r.extra).toEqual(['p3'])
  })

  it('is one-to-one: a gold step split into two predicted steps matches only one of them', () => {
    const gold = [step('g1', `${A} ${B}`)]
    const pred = [step('p1', A), step('p2', B)]
    const r = compareSteps(pred, gold, 0.4)
    expect(r.matched).toBe(1)
    expect(r.extra).toHaveLength(1)
    expect(r.precision).toBeCloseTo(1 / 2)
  })

  it('never matches below the threshold', () => {
    const r = compareSteps([step('p1', 'Notify employees now.')], [step('g1', A)], 0.9)
    expect(r.matched).toBe(0)
    expect(r.recall).toBe(0)
    expect(r.f1).toBe(0)
  })

  it('handles empty inputs without dividing by zero', () => {
    expect(compareSteps([], [step('g1', A)])).toMatchObject({ recall: 0, precision: 0, f1: 0, orderAgreement: 0 })
    expect(compareSteps([], [])).toMatchObject({ recall: 0, precision: 0 })
  })
})

describe('compareIR', () => {
  it('adds side-by-side counts for the lists that are not scored', () => {
    const base: ProcedureIR = { title: 't', hazards: [], ppe: [], tools: [], checks: [], steps: [step('s1', A)] }
    const pred: ProcedureIR = {
      ...base,
      hazards: [{ id: 'h1', description: 'd', source_quote: 'q' }],
    }
    const r = compareIR(pred, base)
    expect(r.counts.hazards).toEqual({ gold: 0, predicted: 1 })
    expect(r.counts.tools).toEqual({ gold: 0, predicted: 0 })
  })
})
