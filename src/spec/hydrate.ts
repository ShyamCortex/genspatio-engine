/**
 * hydrateSpec — a JSON ModuleSpec in, an ordinary ModuleConfig out.
 *
 * The engine core is not changed by any of this. It still receives closures
 * and React components, exactly as it does from LOTO's hand-written config;
 * this file is the only place a `Cond` is turned into one. So everything the
 * engine already guarantees (pure machine, replayable attempts) holds for a
 * generated module for free, and the equivalence test can prove a hydrated
 * spec behaves identically to the config it was transcribed from.
 *
 * Two kinds of input arrive beside the spec, and neither is the spec's to
 * choose:
 *
 *   renderers     — the 3D parts, by key. The spec names keys; it cannot add
 *                   one. A key with no renderer is a load-time error
 *                   (validateModuleConfig), never an invisible object.
 *   assets        — locales (en/te/hi JSON) and the PRESENTATION: lighting,
 *                   dressing, ambient life, audio and tour. Those are either
 *                   asset URLs or closures, and for the thin slice they are
 *                   borrowed whole from the room the spec stands in.
 *
 * Failure policy. A spec that does not parse, or whose conditions read world
 * keys the module never seeds, cannot be compiled faithfully — so this THROWS
 * a SpecError listing every issue, and main.tsx shows them instead of a blank
 * page. Everything else (a point id that names nothing, a rule a step cannot
 * find) compiles fine and is caught by validateModuleConfig at load, the same
 * check every hand-written module passes through.
 */

import type {
  ExpectedAction,
  InteractionPoint,
  LocaleBundle,
  LocaleCode,
  ModuleConfig,
  ObjectRenderer,
  ProcedureStep,
  ViolationContext,
  ViolationRule,
} from '@engine/types/module'
import type { World } from '@engine/types/world'
import { z } from 'zod'
import { ModuleSpecSchema } from './schema'
import type { Cond, Effect, ModuleSpec } from './schema'

/** Everything about a module that is how it looks and sounds, not what it is. */
export interface Presentation {
  scene?: Omit<ModuleConfig['scene'], 'camera' | 'objects' | 'renderers'>
  environment?: ModuleConfig['environment']
  ambient?: ModuleConfig['ambient']
  audio?: ModuleConfig['audio']
  tour?: ModuleConfig['tour']
}

export interface SpecAssets {
  locales: Record<LocaleCode, LocaleBundle>
  presentation?: Presentation
}

/** A spec that cannot be hydrated. `issues` is one plain sentence per problem. */
export class SpecError extends Error {
  constructor(
    readonly moduleId: string,
    readonly issues: string[],
  ) {
    super(`Module spec "${moduleId}" is invalid:\n- ${issues.join('\n- ')}`)
    this.name = 'SpecError'
  }
}

// ---------------------------------------------------------------------------
// Compiling the condition language
// ---------------------------------------------------------------------------

/**
 * What a condition can see. Outside an action rule there is no click, so
 * `pointIn` and `matchesOtherStep` are simply false there — specIssues()
 * reports that use as a mistake rather than letting it sit silently false.
 */
export interface CondEnv {
  world: World
  action?: { pointId: string }
  matchesOtherStep?: boolean
}

export function compileCond(cond: Cond): (env: CondEnv) => boolean {
  if ('flag' in cond) {
    const k = cond.flag
    return (env) => env.world[k] === true
  }
  if ('not' in cond) {
    const inner = compileCond(cond.not)
    return (env) => !inner(env)
  }
  if ('all' in cond) {
    const parts = cond.all.map(compileCond)
    return (env) => parts.every((p) => p(env))
  }
  if ('any' in cond) {
    const parts = cond.any.map(compileCond)
    return (env) => parts.some((p) => p(env))
  }
  if ('eq' in cond) {
    const [k, v] = cond.eq
    return (env) => env.world[k] === v
  }
  if ('cmp' in cond) {
    const [k, op, n] = cond.cmp
    return (env) => {
      const value = env.world[k]
      if (typeof value !== 'number') return false
      if (op === '<') return value < n
      if (op === '<=') return value <= n
      if (op === '>') return value > n
      return value >= n
    }
  }
  if ('pointIn' in cond) {
    const ids = new Set(cond.pointIn)
    return (env) => env.action !== undefined && ids.has(env.action.pointId)
  }
  return (env) => env.matchesOtherStep === true
}

/** Fresh object per call, so no caller can mutate the spec through a patch. */
const compileEffect = (effect: Effect) => (): Partial<World> => ({ ...effect })

/** Adapts a compiled condition to the engine's world-only predicates. */
const worldPredicate = (cond: Cond) => {
  const test = compileCond(cond)
  return (world: World) => test({ world })
}

// ---------------------------------------------------------------------------
// Spec-only checks: references hidden inside conditions and effects
// ---------------------------------------------------------------------------

interface CondRefs {
  worldKeys: string[]
  pointIds: string[]
  usesClick: boolean
}

function collectRefs(cond: Cond, refs: CondRefs): CondRefs {
  if ('flag' in cond) refs.worldKeys.push(cond.flag)
  else if ('not' in cond) collectRefs(cond.not, refs)
  else if ('all' in cond) cond.all.forEach((c) => collectRefs(c, refs))
  else if ('any' in cond) cond.any.forEach((c) => collectRefs(c, refs))
  else if ('eq' in cond) refs.worldKeys.push(cond.eq[0])
  else if ('cmp' in cond) refs.worldKeys.push(cond.cmp[0])
  else if ('pointIn' in cond) {
    refs.pointIds.push(...cond.pointIn)
    refs.usesClick = true
  } else refs.usesClick = true
  return refs
}

/**
 * What validateModuleConfig cannot see, because after hydration it is inside
 * a closure: which world keys a condition or effect touches, and which points
 * a `pointIn` names. Every key must be seeded in initialWorld (a typo would
 * otherwise read as `false` forever), and click-only conditions may only
 * appear where there is a click.
 */
export function specIssues(spec: ModuleSpec): string[] {
  const issues: string[] = []
  const seeded = new Set(Object.keys(spec.procedure.initialWorld))
  const pointIds = new Set(spec.points.map((p) => p.id))

  const checkCond = (cond: Cond | undefined, where: string, clickAllowed: boolean) => {
    if (!cond) return
    const refs = collectRefs(cond, { worldKeys: [], pointIds: [], usesClick: false })
    for (const k of refs.worldKeys) {
      if (!seeded.has(k)) issues.push(`${where} reads world key "${k}", which initialWorld does not seed`)
    }
    for (const p of refs.pointIds) {
      if (!pointIds.has(p)) issues.push(`${where} names point "${p}", which does not exist`)
    }
    if (refs.usesClick && !clickAllowed) {
      issues.push(`${where} uses pointIn/matchesOtherStep, which is always false outside an action rule`)
    }
  }
  const checkEffect = (effect: Effect | undefined, where: string) => {
    for (const k of Object.keys(effect ?? {})) {
      if (!seeded.has(k)) issues.push(`${where} writes world key "${k}", which initialWorld does not seed`)
    }
  }

  for (const p of spec.points) {
    checkEffect(p.effect, `point ${p.id} effect`)
    checkCond(p.visibleWhen, `point ${p.id} visibleWhen`, false)
    checkCond(p.enabledWhen, `point ${p.id} enabledWhen`, false)
  }
  for (const step of spec.procedure.steps) {
    for (const a of step.actions) {
      checkEffect(a.effect, `action ${a.id} effect`)
      checkCond(a.skipWhen, `action ${a.id} skipWhen`, false)
    }
  }
  for (const r of spec.procedure.rules) {
    checkEffect(r.effect, `rule ${r.id} effect`)
    checkCond(r.when, `rule ${r.id} when`, r.trigger === 'action')
  }
  if (spec.inventory && !seeded.has(spec.inventory.equippedKey)) {
    issues.push(`inventory.equippedKey "${spec.inventory.equippedKey}" is not seeded in initialWorld`)
  }
  return issues
}

/** Zod's issues as one line each: "procedure.steps.2.actions.0.pointId: expected string". */
export function formatZodIssues(error: z.ZodError): string[] {
  return error.issues.map((i) => `${i.path.length ? i.path.join('.') : '(root)'}: ${i.message}`)
}

// ---------------------------------------------------------------------------
// Hydration
// ---------------------------------------------------------------------------

export function hydrateSpec(
  input: unknown,
  renderers: Record<string, ObjectRenderer>,
  assets: SpecAssets,
): ModuleConfig {
  const parsed = ModuleSpecSchema.safeParse(input)
  if (!parsed.success) {
    const rawId = (input as { id?: unknown } | null)?.id
    throw new SpecError(typeof rawId === 'string' ? rawId : '(unknown)', formatZodIssues(parsed.error))
  }
  const spec = parsed.data
  const issues = specIssues(spec)
  if (issues.length > 0) throw new SpecError(spec.id, issues)

  const points: InteractionPoint[] = spec.points.map(({ effect, visibleWhen, enabledWhen, ...data }) => ({
    ...data,
    ...(effect && { effect: compileEffect(effect) }),
    ...(visibleWhen && { visibleWhen: worldPredicate(visibleWhen) }),
    ...(enabledWhen && { enabledWhen: worldPredicate(enabledWhen) }),
  }))

  const steps: ProcedureStep[] = spec.procedure.steps.map((step) => ({
    ...step,
    actions: step.actions.map(({ effect, skipWhen, ...data }): ExpectedAction => ({
      ...data,
      ...(effect && { effect: compileEffect(effect) }),
      ...(skipWhen && { skipWhen: worldPredicate(skipWhen) }),
    })),
  }))

  const rules: ViolationRule[] = spec.procedure.rules.map(({ when, effect, ...data }) => {
    const test = compileCond(when)
    return {
      ...data,
      when: (ctx: ViolationContext) =>
        test({ world: ctx.world, action: ctx.action, matchesOtherStep: ctx.matchesOtherStep }),
      ...(effect && { effect: compileEffect(effect) }),
    }
  })

  const { presentation = {} } = assets
  const { schemaVersion: _version, scene, procedure, ...rest } = spec

  return {
    ...rest,
    locales: assets.locales,
    scene: { ...presentation.scene, ...scene, renderers },
    points,
    procedure: { initialWorld: { ...procedure.initialWorld }, steps, rules },
    ...(presentation.environment && { environment: presentation.environment }),
    ...(presentation.ambient && { ambient: presentation.ambient }),
    ...(presentation.audio && { audio: presentation.audio }),
    ...(presentation.tour && { tour: presentation.tour }),
  }
}
