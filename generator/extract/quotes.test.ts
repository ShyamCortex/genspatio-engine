import { describe, expect, it } from 'vitest'
import type { ProcedureIR } from './ir'
import { checkQuotes, collectQuotes, formatQuoteError, normalizeForQuote } from './quotes'

const SOP = 'Return operating control(s) to neutral or “off” position — then\n  verify  the isolation.\nLock out the device(s).'

function irWith(stepQuote: string, extra: Partial<ProcedureIR> = {}): ProcedureIR {
  return {
    title: 't',
    hazards: [],
    ppe: [],
    tools: [],
    checks: [],
    steps: [
      {
        id: 's1',
        order: 1,
        section: '',
        verb: 'x',
        action: 'x',
        source_quote: stepQuote,
        hazard_ids: [],
        ppe_ids: [],
        tool_ids: [],
        check_ids: [],
      },
    ],
    ...extra,
  }
}

describe('normalizeForQuote', () => {
  it('folds curly quotes, dashes and whitespace, but not case or wording', () => {
    expect(normalizeForQuote('“off” position —\n\n  then')).toBe('"off" position - then')
    expect(normalizeForQuote('Lock OUT')).toBe('Lock OUT')
  })
})

describe('checkQuotes', () => {
  it('finds a quote despite straight/curly quotes and line breaks', () => {
    expect(checkQuotes(irWith('to neutral or "off" position - then verify the isolation.'), SOP)).toEqual([])
  })

  it('reports a quote that is not in the SOP', () => {
    const errors = checkQuotes(irWith('Wear safety glasses.'), SOP)
    expect(errors).toHaveLength(1)
    expect(errors[0]).toMatchObject({ list: 'steps', id: 's1', reason: 'not-in-sop' })
    expect(formatQuoteError(errors[0])).toContain('Wear safety glasses.')
  })

  it('treats a paraphrase, a changed case, and an ellipsis as errors', () => {
    expect(checkQuotes(irWith('Lock-out the devices'), SOP)).toHaveLength(1)
    expect(checkQuotes(irWith('lock out the device(s).'), SOP)).toHaveLength(1)
    expect(checkQuotes(irWith('Return operating control(s) ... verify'), SOP)).toHaveLength(1)
  })

  it('reports an empty quote separately', () => {
    expect(checkQuotes(irWith('   '), SOP)[0].reason).toBe('empty')
  })

  it('checks hazards, ppe, tools and checks as well as steps', () => {
    const ir = irWith('Lock out the device(s).', {
      hazards: [{ id: 'h1', description: 'd', source_quote: 'not in the sop' }],
      checks: [{ id: 'c1', description: 'd', source_quote: 'verify  the isolation' }],
    })
    expect(collectQuotes(ir).map((q) => q.list)).toEqual(['steps', 'hazards', 'checks'])
    const errors = checkQuotes(ir, SOP)
    expect(errors.map((e) => `${e.list}:${e.id}`)).toEqual(['hazards:h1'])
  })
})
