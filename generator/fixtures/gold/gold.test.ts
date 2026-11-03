/**
 * Integrity checks on the gold file. These do NOT say the gold is right; they
 * say it is well-formed and quotes the SOP honestly, so a typo in a hand edit is
 * caught. Whether it is the right answer is the owner's call, recorded in
 * `gold_status`. Nothing here scores a model against it; that waits until the
 * owner has marked it REVIEWED and agreed a threshold (see PLAN.md, Phase 1).
 */
import { describe, expect, it } from 'vitest'
import { compareIR } from '../../eval/compareIR'
import { stripFixtureHeader } from '../../extract/extract'
import { ProcedureIRSchema } from '../../extract/ir'
import { checkQuotes } from '../../extract/quotes'
import gold from './osha-appA.ir.json'
import sopRaw from '../osha-1910-147-appA.txt?raw'

const sop = stripFixtureHeader(sopRaw)

describe('OSHA Appendix A fixture and gold IR', () => {
  it('the SOP fixture is the appendix, with its provenance header', () => {
    expect(sopRaw.startsWith('# OSHA 29 CFR 1910.147 Appendix A')).toBe(true)
    expect(sopRaw).toContain('https://www.ecfr.gov/')
    expect(sopRaw).toContain('Fetched: 2026-11-03')
    expect(sop).toContain('Sequence of Lockout')
    expect(sop.startsWith('#')).toBe(false)
  })

  it('is marked DRAFT or REVIEWED, and a DRAFT says it is not yet the right answer', () => {
    expect(['DRAFT', 'REVIEWED']).toContain(gold.gold_status)
    if (gold.gold_status === 'DRAFT') expect(gold.gold_note).toMatch(/NOT yet reviewed/)
  })

  it('is a valid ProcedureIR', () => {
    const r = ProcedureIRSchema.safeParse(gold)
    expect(r.success, r.error?.message).toBe(true)
  })

  it('every quote in it appears in the SOP', () => {
    const ir = ProcedureIRSchema.parse(gold)
    expect(checkQuotes(ir, sop)).toEqual([])
  })

  it('covers the SOP numbering: 8 lockout steps then 5 restore steps', () => {
    const ir = ProcedureIRSchema.parse(gold)
    expect(ir.steps.filter((s) => s.section === 'Sequence of Lockout')).toHaveLength(8)
    expect(ir.steps.filter((s) => s.section === 'Restoring Equipment to Service')).toHaveLength(5)
  })

  it('scores itself perfectly (checks the scorer wiring, not the gold)', () => {
    const ir = ProcedureIRSchema.parse(gold)
    expect(compareIR(ir, ir)).toMatchObject({ recall: 1, precision: 1, f1: 1, orderAgreement: 1 })
  })
})
