import { describe, expect, it } from 'vitest'
import { jsonSchemaFor } from '../llm'
import {
  formatIssues,
  irIssues,
  ProcedureIRSchema,
  ProcedureIRWireSchema,
  type ProcedureIR,
} from './ir'

function validIR(): ProcedureIR {
  return {
    title: 'Test procedure',
    hazards: [{ id: 'h1', description: 'Stored energy', source_quote: 'stored energy' }],
    ppe: [],
    tools: [{ id: 't1', name: 'Lock', purpose: 'locks the switch', source_quote: 'a lock' }],
    checks: [{ id: 'c1', description: 'Verify dead', source_quote: 'verify it is dead' }],
    steps: [
      {
        id: 's1',
        order: 1,
        section: 'Lockout',
        verb: 'lock out',
        action: 'Lock the switch.',
        source_quote: 'Lock the switch with a lock.',
        hazard_ids: ['h1'],
        ppe_ids: [],
        tool_ids: ['t1'],
        check_ids: [],
      },
      {
        id: 's2',
        order: 2,
        section: 'Lockout',
        verb: 'verify',
        action: 'Verify it is dead.',
        source_quote: 'Then verify it is dead.',
        hazard_ids: [],
        ppe_ids: [],
        tool_ids: [],
        check_ids: ['c1'],
      },
    ],
  }
}

describe('ProcedureIRSchema', () => {
  it('accepts a well-formed record', () => {
    expect(ProcedureIRSchema.safeParse(validIR()).success).toBe(true)
    expect(irIssues(validIR())).toEqual([])
  })

  it('rejects a reference to an id that does not exist', () => {
    const ir = validIR()
    ir.steps[0].tool_ids = ['t9']
    const r = ProcedureIRSchema.safeParse(ir)
    expect(r.success).toBe(false)
    expect(formatIssues(r.error!.issues).join('\n')).toContain('tools id "t9", which does not exist')
  })

  it('rejects duplicate ids within a list', () => {
    const ir = validIR()
    ir.steps[1].id = 's1'
    expect(irIssues(ir).map((i) => i.message)).toContain('duplicate id "s1" in steps')
  })

  it('rejects ids that are not lower-case kebab', () => {
    const ir = validIR()
    ir.hazards[0].id = 'H_1'
    ir.steps[0].hazard_ids = ['H_1']
    expect(irIssues(ir).some((i) => i.message.includes('must match'))).toBe(true)
  })

  it('requires steps numbered 1..n in array order', () => {
    const ir = validIR()
    ir.steps[1].order = 5
    expect(irIssues(ir).some((i) => i.message.includes('expected 2'))).toBe(true)
  })

  it('rejects a record with no steps, an empty quote, or an empty verb', () => {
    expect(irIssues({ ...validIR(), steps: [] }).map((i) => i.message)).toContain('no steps')
    const ir = validIR()
    ir.steps[0].source_quote = '  '
    ir.steps[1].verb = ''
    const msgs = irIssues(ir).map((i) => i.message)
    expect(msgs).toContain('source_quote is empty')
    expect(msgs).toContain('verb is empty')
  })

  it('rejects the wrong shape (a missing list)', () => {
    const { hazards: _drop, ...rest } = validIR()
    expect(ProcedureIRSchema.safeParse(rest).success).toBe(false)
  })
})

describe('the schema sent to the model', () => {
  const schema = jsonSchemaFor(ProcedureIRWireSchema)
  const text = JSON.stringify(schema)

  it('is flat: no references, definitions or recursion', () => {
    for (const key of ['$ref', '$defs', 'definitions', '$schema']) expect(text).not.toContain(`"${key}"`)
  })

  it('carries no min/max/length/pattern/format constraints (those are enforced in code)', () => {
    for (const key of ['minimum', 'maximum', 'minLength', 'maxLength', 'minItems', 'maxItems', 'pattern', 'format']) {
      expect(text).not.toContain(`"${key}"`)
    }
  })

  it('forbids extra properties on the top-level object', () => {
    expect(schema.additionalProperties).toBe(false)
  })

  it('requires every field (nothing optional), so empty lists are the way to say "none"', () => {
    const steps = (schema.properties as any).steps.items
    expect(steps.required.sort()).toEqual(Object.keys(steps.properties).sort())
  })
})
