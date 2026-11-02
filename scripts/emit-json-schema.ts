/**
 * Writes the ModuleSpec JSON Schema to docs/generator/module-spec.schema.json.
 *
 *   npx vite-node scripts/emit-json-schema.ts
 *
 * Run it after any change to src/spec/schema.ts; src/spec/schema.test.ts
 * fails until the committed file matches.
 */

import { writeFileSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'
import { moduleSpecJsonSchemaText } from '../src/spec/schema'

const out = fileURLToPath(new URL('../docs/generator/module-spec.schema.json', import.meta.url))
writeFileSync(out, moduleSpecJsonSchemaText())
console.log(`wrote ${out}`)
