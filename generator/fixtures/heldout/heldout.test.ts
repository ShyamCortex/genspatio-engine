/**
 * Guards on the three held-out SOPs. They check that the files are what the PR
 * says they are, and that nothing has run a model on them. They do NOT say the
 * golds are right: the golds are empty on purpose, until the owner writes them.
 *
 * Once a gold is filled in and marked REVIEWED, the "empty" test for that file
 * is the one to delete (the owner's edit), and the SOP can be added to
 * generator/eval/cases.ts as a `held-out` case.
 */
import { describe, expect, it } from 'vitest'
import { stripFixtureHeader } from '../../extract/extract'
import { CASES } from '../../eval/cases'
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

  it('has an EMPTY gold file, same shape as the OSHA gold, still DRAFT', () => {
    expect(Object.keys(gold)).toEqual(Object.keys(osha))
    expect(gold.gold_status).toBe('DRAFT')
    expect(gold.gold_note).toMatch(/NOT yet reviewed/)
    expect(gold).toMatchObject({ title: '', hazards: [], ppe: [], tools: [], checks: [], steps: [] })
  })
})

describe('no model has been run on the held-out SOPs', () => {
  it('the eval list holds only the dev SOP, and nothing in it points at the heldout folder', () => {
    expect(CASES.map((c) => c.id)).toEqual(['osha-appa'])
    expect(JSON.stringify(CASES)).not.toContain('heldout')
  })

  it('GOLD-RULES.md exists and names all three golds', () => {
    for (const f of ['osha-1910-333-b2', 'osha-1910-269-d6-d8i', 'osha-1910-146-d-entry']) expect(rules).toContain(`gold/${f}.ir.json`)
  })
})
