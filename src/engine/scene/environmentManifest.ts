/**
 * Environment manifest checks — PURE.
 *
 * Dressing is loaded apart from interactive objects precisely so it can never
 * break the procedure; the flip side is that a broken manifest entry fails
 * silently at runtime (the prop is skipped). These checks make the mistakes
 * loud in tests instead.
 */

import type { EnvironmentProp, ModuleConfig } from '../types/module'

export function validateEnvironment(props: EnvironmentProp[] | undefined): string[] {
  const problems: string[] = []
  if (!props) return problems

  const seen = new Set<string>()
  for (const prop of props) {
    if (seen.has(prop.id)) problems.push(`duplicate environment id: ${prop.id}`)
    seen.add(prop.id)

    if (!prop.url && !prop.primitive) {
      problems.push(`environment ${prop.id} has neither url nor primitive`)
    }
    if (prop.url && /^https?:/i.test(prop.url)) {
      // The build must run from file:// with the network cable out.
      problems.push(`environment ${prop.id} url is remote: ${prop.url}`)
    }
    if (prop.wear !== undefined && (prop.wear < 0 || prop.wear > 1)) {
      problems.push(`environment ${prop.id} wear must be within 0..1`)
    }
    if (prop.primitive?.kind === 'catenary') {
      // size is [radius, sag, span] for a slung cable; a zero span is a point
      // and a zero radius is invisible, both of which fail silently at runtime.
      const [radius, sag, span] = prop.primitive.size
      if (radius <= 0) problems.push(`environment ${prop.id} catenary radius must be positive`)
      if (span <= 0) problems.push(`environment ${prop.id} catenary span must be positive`)
      if (sag < 0) problems.push(`environment ${prop.id} catenary sag must not be negative`)
    }
    for (const [i, instance] of (prop.instances ?? []).entries()) {
      if (instance.scale !== undefined && instance.scale <= 0) {
        problems.push(`environment ${prop.id} instance ${i} has non-positive scale`)
      }
    }
  }
  return problems
}

/**
 * Draw calls the manifest will cost. Primitives render as one InstancedMesh
 * per prop (the authored transform is instance zero), so a prop is one draw
 * call however many copies it has. A glb costs at least one per mesh inside
 * it — this floor is what the perf budget test can hold a module to.
 */
export function environmentDrawCallEstimate(config: ModuleConfig): number {
  return (config.environment ?? []).length
}
