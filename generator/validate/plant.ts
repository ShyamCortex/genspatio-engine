/**
 * Planted errors — known breakages put into a good module on purpose, to prove
 * the validator catches each one and to see what the repair loop does with it.
 *
 * Each plant is one realistic way a compiled module goes wrong, and each is
 * made on a copy: the module passed in is never changed. They name
 * gen-osha-appa's steps (s5 lock, s7 verify), so they are for that module;
 * on another module a plant throws rather than silently planting nothing.
 *
 *   missing-point     the isolator handle is gone. Two actions and a rule still
 *                     name it. Fix: restore_point.
 *   unreachable-step  the lock step lost "pick up the hasp", so the hasp target
 *                     can never be used and nothing from the lock step on can be
 *                     reached. Fix: restore_action.
 *   dangling-rule     the verify step names the step-entry rule "no-lock-work",
 *                     which this module dropped. Fix: remove_rule_ref.
 *   silent-mistake    the "out-of-order" rule is gone, so starting a later step
 *                     early skips steps with no consequence. No repair operation
 *                     can bring a rule back, so this one must end 'needs_human'.
 *   wrong-order       "test for dead" (s7) sits ahead of "isolate" (s4). Every
 *                     runtime check passes (3 findings); only the order check
 *                     catches it. Fixed by CODE (re-sorted into the SOP's order, no
 *                     model call), so it ends 'repaired' with 0 retries.
 *
 * Used by the tests and by `generator/cli.ts validate --plant <kind>` (the live
 * demo). A planted module is never written to src/modules/.
 */

import type { GeneratedModule } from './checks'

export const PLANTS = ['missing-point', 'unreachable-step', 'dangling-rule', 'silent-mistake', 'wrong-order'] as const
export type PlantKind = (typeof PLANTS)[number]

/** One line each, for the eval table: what was broken. */
export const PLANT_DESCRIPTIONS: Record<PlantKind, string> = {
  'missing-point': 'the isolator handle point is deleted; two actions and a rule still name it',
  'unreachable-step': 'the lock step loses "pick up the hasp", so it and everything after it can never be reached',
  'dangling-rule': 'the verify step names a step-entry rule the module does not have',
  'silent-mistake': 'the "out-of-order" rule is deleted, so skipping ahead has no consequence',
  'wrong-order': '"test for dead" (verify) is moved ahead of "isolate"; the room allows it, the SOP does not',
}

export function plant(module: GeneratedModule, kind: PlantKind): GeneratedModule {
  const m = structuredClone(module)
  const { procedure } = m.spec
  const step = (id: string) => {
    const s = procedure.steps.find((x) => x.id === id)
    if (!s) throw new Error(`plant ${kind}: the module has no step ${id}`)
    return s
  }
  if (kind === 'missing-point') {
    m.spec.points = m.spec.points.filter((p) => p.id !== 'isolatorHandle')
  } else if (kind === 'unreachable-step') {
    const lock = step('s5')
    lock.actions = lock.actions.filter((a) => a.id !== 'a-hasp-pick')
  } else if (kind === 'dangling-rule') {
    step('s7').onEnterRuleIds = ['no-lock-work']
  } else if (kind === 'silent-mistake') {
    procedure.rules = procedure.rules.filter((r) => r.id !== 'out-of-order')
  } else {
    // "Test for dead" (s7) ahead of "isolate" (s4): the room allows it, the SOP does not.
    const verify = step('s7')
    const rest = procedure.steps.filter((s) => s !== verify)
    rest.splice(rest.indexOf(step('s4')), 0, verify)
    procedure.steps = rest
  }
  return m
}
