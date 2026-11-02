/**
 * The spec schema, checked from the outside: the committed JSON Schema is
 * what the Zod schema says today, and it describes the recursive condition
 * language rather than giving up on it.
 */

import { expect, it } from 'vitest'
import { ModuleSpecSchema, moduleSpecJsonSchemaText } from './schema'
import committed from '../../docs/generator/module-spec.schema.json'
import lotoSpec from './loto.spec.json'

it('the committed JSON Schema matches the Zod schema (run scripts/emit-json-schema.ts)', () => {
  expect(committed).toEqual(JSON.parse(moduleSpecJsonSchemaText()))
})

it('the JSON Schema defines Cond once and refers to it by $ref', () => {
  expect(Object.keys(committed.$defs)).toEqual(['Cond'])
  expect(moduleSpecJsonSchemaText()).toContain('"$ref": "#/$defs/Cond"')
})

it('loto.spec.json parses as a schemaVersion 1 spec', () => {
  const parsed = ModuleSpecSchema.parse(lotoSpec)
  expect(parsed.schemaVersion).toBe(1)
  expect(parsed.procedure.steps).toHaveLength(8)
  expect(parsed.procedure.rules).toHaveLength(8)
})
