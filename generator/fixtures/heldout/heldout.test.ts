/**
 * Guards on the three held-out SOPs. They check that the files are what the PR
 * says they are (where they came from, what part of the regulation they hold),
 * that each gold is a REVIEWED, non-empty IR the pipeline's own schema accepts,
 * and that cases.ts lists the three as `held-out` with those files.
 *
 * They do NOT say the golds are right. They cannot know whether the owner picked
 * the right steps, and a gold quote that is not in the SOP text is a fault the
 * eval report counts per SOP ("Gold quotes not in the SOP"), not one this test
 * fails on.
 */
import { describe, expect, it } from 'vitest'
import { stripFixtureHeader } from '../../extract/extract'
import { ProcedureIRSchema } from '../../extract/ir'
import { CASES } from '../../eval/cases'
import { PASS_BAR } from '../../eval/report'
import osha from '../gold/osha-appA.ir.json'
import goldA from './gold/osha-1910-333-b2.ir.json'
import goldB from './gold/osha-1910-269-d6-d8i.ir.json'
import goldC from './gold/osha-1910-146-d-entry.ir.json'
import rawA from './osha-1910-333-b2.txt?raw'
import rawB from './osha-1910-269-d6-d8i.txt?raw'
import rawC from './osha-1910-146-d-entry.txt?raw'
import rules from './GOLD-RULES.md?raw'

const sops = [
  { name: 'A 1910.333(b)(2)', raw: rawA, gold: goldA, section: '1910.333', starts: '(2) Lockout and tagging.', ends: '(D) There shall be a visual determination that all employees are clear', notIn: ['(c) Working on or near exposed energized parts', 'Overhead lines'] },
  { name: 'B 1910.269(d)(6)-(d)(8)(i)', raw: rawB, gold: goldB, section: '1910.269', starts: '(6) Lockout/tagout application.', ends: '(E) Deenergize all systems and reapply energy control measures', notIn: ['crew, craft, department', 'Notification. Affected employees', 'Enclosed spaces'] },
  { name: 'C 1910.146(d) entry items', raw: rawC, gold: goldC, section: '1910.146', starts: '(d) Permit-required confined space program', ends: 'Note: Atmospheric testing conducted in accordance with appendix B', notIn: ['(4) Provide the following equipment', '(6) Provide at least one attendant', '(9) Develop and implement procedures for summoning rescue'] },
]

describe.each(sops)('held-out SOP $name', ({ raw, gold, section, starts, ends, notIn }) => {
  const body = stripFixtureHeader(raw)

  it('says where it came from and when: an ecfr.gov URL for the right section, and the fetch date', () => {
    const header = raw.split('\n').filter((l) => l.startsWith('# ')).join('\n')
    expect(header).toContain(`https://www.ecfr.gov/api/versioner/v1/full/`)
    expect(header).toContain(`section=${section}`)
    expect(header).toContain('Fetched: 2026-11-03')
    expect(raw.startsWith('# ')).toBe(true)
  })

  it('is only the scoped text: starts and ends where the scope says, and leaves the rest out', () => {
    expect(body.startsWith(starts)).toBe(true)
    expect(body.split('\n').at(-1)!.startsWith(ends)).toBe(true)
    for (const gone of notIn) expect(body).not.toContain(gone)
    expect(body.split('\n').every((l) => l.trim() !== '' && !l.startsWith('# '))).toBe(true)
  })

  it('has a REVIEWED, non-empty gold file with the same shape as the OSHA gold, which the IR schema accepts', () => {
    expect(Object.keys(gold)).toEqual(Object.keys(osha))
    expect(gold.gold_status).toBe('REVIEWED')
    expect(gold.title).not.toBe('')
    const ir = ProcedureIRSchema.parse(gold)
    expect(ir.steps.length).toBeGreaterThan(0)
    expect(ir.hazards.length).toBeGreaterThan(0)
    expect(ir.steps.map((x) => x.id)).toEqual(ir.steps.map((_, i) => `s${i + 1}`))
    // Every link a step makes points at something that exists.
    const known = new Set([...ir.hazards, ...ir.ppe, ...ir.tools, ...ir.checks].map((x) => x.id))
    for (const st of ir.steps) for (const id of [...st.hazard_ids, ...st.ppe_ids, ...st.tool_ids, ...st.check_ids]) expect(known.has(id)).toBe(true)
  })
})

describe('the eval list and the rules', () => {
  it('lists the OSHA dev SOP, then A, B and C as held-out, each pointing at its own SOP and gold in this folder', () => {
    expect(CASES.map((c) => [c.id, c.split])).toEqual([
      ['osha-appa', 'dev'],
      ['osha-333-b2', 'held-out'],
      ['osha-269-d6', 'held-out'],
      ['osha-146-d', 'held-out'],
    ])
    const held = CASES.filter((c) => c.split === 'held-out')
    expect(held.map((c) => c.sopFile)).toEqual(['osha-1910-333-b2', 'osha-1910-269-d6-d8i', 'osha-1910-146-d-entry'].map((f) => `generator/fixtures/heldout/${f}.txt`))
    expect(held.map((c) => c.goldFile)).toEqual(['osha-1910-333-b2', 'osha-1910-269-d6-d8i', 'osha-1910-146-d-entry'].map((f) => `generator/fixtures/heldout/gold/${f}.ir.json`))
    expect(new Set(CASES.map((c) => c.moduleId)).size).toBe(CASES.length)
    for (const c of CASES) expect(c.moduleId).toMatch(/^[a-z0-9-]+$/)
  })

  it('GOLD-RULES.md names all three golds and its pass bar is the one the report marks against', () => {
    for (const f of ['osha-1910-333-b2', 'osha-1910-269-d6-d8i', 'osha-1910-146-d-entry']) expect(rules).toContain(`gold/${f}.ir.json`)
    expect(rules).toMatch(/Step Recall\*\*: \$\\ge 0\.90\$/)
    expect(rules).toMatch(/Step Precision\*\*: \$\\ge 0\.90\$/)
    expect(rules).toMatch(/Quote Errors\*\*: Exactly \$0\$/)
    expect(PASS_BAR).toEqual({ recall: 0.9, precision: 0.9, quoteErrors: 0 })
    expect(rules).not.toContain('TODO')
  })
})
