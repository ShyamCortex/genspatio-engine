/**
 * THE MODULE SPEC — the module contract as plain JSON.
 *
 * A ModuleConfig (engine/types/module.ts) is TypeScript full of closures:
 * every `when`, `effect`, `skipWhen`, `visibleWhen` and `enabledWhen` is a
 * function, and the scene's renderers are React components. A program that
 * writes modules (the Generator) cannot emit functions, and a program that
 * checks them cannot read one. So a spec says the same things in data:
 *
 *   - conditions are a tiny language, `Cond`, compiled into closures by
 *     hydrateSpec(). It is exactly as big as LOTO needs and no bigger;
 *   - effects are literal world patches, which every LOTO effect already is;
 *   - renderers are named by key and supplied by a library the spec cannot
 *     extend, so a spec can never ask for a 3D part that does not exist.
 *
 * ONE SOURCE, TWO ENTRY POINTS (decision D2). The data fields of every
 * sub-type are written once, as plain Zod shapes. `ModuleSpecSchema` builds
 * them with strict objects plus Cond/Effect fields — the canonical JSON a
 * generated module is. `ModuleConfigSchema` builds the same shapes with loose
 * objects plus function fields — the runtime check validateModuleConfig()
 * runs over any config, hand-written LOTO and Fire included. A field added to
 * a shape is checked in both places, which is the point.
 *
 * Strict for the spec, loose for the config: a spec is machine-written, so an
 * unknown key ("visibleWhn") is a typo worth an error; a config is
 * hand-written TypeScript that the compiler already checks, and carries many
 * presentation fields (ambient, architecture, placement) the spec never holds.
 *
 * What a spec deliberately does NOT hold: hazards (their `rate` is arithmetic
 * over the world, which this language cannot say — Fire stays hand-written),
 * and presentation — HDRI, environment dressing, ambient life, audio, tour.
 * Those arrive beside the spec at hydration, borrowed whole from a room that
 * already exists (see hydrate.ts).
 */

import { z } from 'zod'

export const SCHEMA_VERSION = 1

// ---------------------------------------------------------------------------
// Primitives
// ---------------------------------------------------------------------------

const id = z.string().min(1)
/** Locale keys are flat strings; whether they resolve is a referential check. */
const key = z.string().min(1)

export const Vec3Schema = z.tuple([z.number(), z.number(), z.number()])
export const WorldValueSchema = z.union([z.boolean(), z.number(), z.string()])
export const WorldSchema = z.record(z.string(), WorldValueSchema)
export const AABBSchema = z.strictObject({ min: Vec3Schema, max: Vec3Schema })

// ---------------------------------------------------------------------------
// The condition language and effects
// ---------------------------------------------------------------------------

export type Cond =
  | { flag: string }
  | { not: Cond }
  | { all: Cond[] }
  | { any: Cond[] }
  | { eq: [string, boolean | number | string] }
  | { cmp: [string, '<' | '<=' | '>' | '>=', number] }
  | { pointIn: string[] }
  | { matchesOtherStep: true }

/**
 * A condition over the world (and, inside an action rule, over the click).
 *
 *   {flag: k}               world[k] === true — exactly the engine's flag()
 *   {not: C}                negation
 *   {all: [C…]} {any: […]}  conjunction / disjunction ({all: []} is true)
 *   {eq: [k, v]}            world[k] === v, strictly; a missing key equals nothing
 *   {cmp: [k, op, n]}       world[k] is a number and compares to n; else false
 *   {pointIn: [ids]}        the clicked point is one of these (action rules only)
 *   {matchesOtherStep: true} the engine says another step expects this click
 *                           (action rules only) — the "out of order" catch-all
 *
 * Recursive through getters, the Zod v4 way; toJSONSchema emits it once, as
 * $defs/Cond, and refers to it by $ref everywhere else.
 */
export const CondSchema: z.ZodType<Cond> = z.union([
  z.strictObject({ flag: key }),
  z.strictObject({
    get not(): z.ZodType<Cond> {
      return CondSchema
    },
  }),
  z.strictObject({
    get all(): z.ZodArray<z.ZodType<Cond>> {
      return z.array(CondSchema)
    },
  }),
  z.strictObject({
    get any(): z.ZodArray<z.ZodType<Cond>> {
      return z.array(CondSchema)
    },
  }),
  z.strictObject({ eq: z.tuple([key, WorldValueSchema]) }),
  z.strictObject({ cmp: z.tuple([key, z.enum(['<', '<=', '>', '>=']), z.number()]) }),
  z.strictObject({ pointIn: z.array(id).min(1) }),
  z.strictObject({ matchesOtherStep: z.literal(true) }),
]).meta({ id: 'Cond', description: 'A condition over the world; see src/spec/schema.ts.' })

/** A literal world patch, applied as-is. Every LOTO effect already is one. */
export const EffectSchema = z.record(z.string(), WorldValueSchema)

export type Effect = z.infer<typeof EffectSchema>

/** A closure in a hand-written config. Present or absent is all Zod can say. */
const fn = z.custom<(...args: never[]) => unknown>((v) => typeof v === 'function', {
  error: 'expected a function',
})

// ---------------------------------------------------------------------------
// Data shapes, written once
// ---------------------------------------------------------------------------

const sceneObjectShape = {
  id,
  renderer: key,
  position: Vec3Schema,
  rotationY: z.number().optional(),
  scale: z.number().optional(),
  labelKey: key.optional(),
  contactShadow: z.union([z.number(), z.literal(false)]).optional(),
  cullRadius: z.number().optional(),
}

const cameraShape = { position: Vec3Schema, target: Vec3Schema, fov: z.number() }

const pointShape = {
  id,
  objectId: id,
  offset: Vec3Schema,
  labelKey: key,
  kind: z.enum(['button', 'lever', 'terminal', 'target', 'pickup']),
  carries: z.string().optional(),
  radius: z.number().positive().optional(),
}

const continuousShape = {
  mode: z.enum(['hold', 'sweep']),
  durationMs: z.number().positive().optional(),
  sweeps: z.number().positive().optional(),
  decayPerSecond: z.number().min(0).optional(),
  progressKey: z.string().optional(),
  targetPointId: id.optional(),
  targetRadius: z.number().positive().optional(),
}

const actionShape = {
  id,
  pointId: id,
  altPointIds: z.array(id).optional(),
  labelKey: key,
}

const stepShape = {
  id,
  titleKey: key,
  instructionKey: key,
  hintKey: key,
  focusPointIds: z.array(id).optional(),
  points: z.number().min(0),
  onEnterRuleIds: z.array(id).optional(),
  inspect: z.strictObject({ objectId: id, radius: z.number().positive().optional() }).optional(),
  mandatory: z.boolean().optional(),
  steadyCamera: z.boolean().optional(),
}

const severity = z.enum(['fail', 'deduct', 'warn'])

const ruleShape = {
  id,
  severity,
  penalty: z.number().min(0).optional(),
  consequence: z.enum(['arcFlash', 'alarm', 'warning']).optional(),
  titleKey: key,
  explanationKey: key,
}

export const QuizQuestionSchema = z.strictObject({
  id,
  promptKey: key,
  options: z
    .array(z.strictObject({ id, labelKey: key, correct: z.boolean(), feedbackKey: key }))
    .min(2),
})

export const ScoringSchema = z.strictObject({
  total: z.number().min(0),
  procedureWeight: z.number().min(0),
  quizWeight: z.number().min(0),
  hintPenalty: z.number().min(0),
  penaltyBySeverity: z.strictObject({ fail: z.number(), deduct: z.number(), warn: z.number() }),
  failEndsAttempt: z.boolean(),
  failedAttemptScore: z.enum(['computed', 'zero']),
  passMark: z.number().min(0),
})

const tier = z.enum(['low', 'medium', 'high', 'studio'])

const stationShape = {
  id,
  position: Vec3Schema,
  level: z.string().optional(),
  floorEntry: z.boolean().optional(),
  bounds: AABBSchema.optional(),
  eyeHeight: z.number().positive().optional(),
  defaultLookAt: Vec3Schema,
  yawLimits: z.tuple([z.number(), z.number()]).optional(),
  pitchLimits: z.tuple([z.number(), z.number()]).optional(),
  dollyRange: z.tuple([z.number(), z.number()]).optional(),
  labelKey: key,
  floorPoint: Vec3Schema.optional(),
  travelMs: z.number().min(0).optional(),
  arrivalPointId: id.optional(),
  visibleSet: z.array(id).optional(),
  probe: z
    .strictObject({ resolution: z.number().int().optional(), minTier: tier.optional() })
    .optional(),
}

export const NavGraphSchema = z.record(z.string(), z.array(id))

const toolShape = {
  id,
  labelKey: key,
  useMode: z.enum(['instant', 'aim', 'sweep', 'probe']),
  attachTo: id.optional(),
  params: z.record(z.string(), WorldValueSchema).optional(),
}

const featuresShape = {
  briefing: z.boolean().optional(),
  modes: z.boolean().optional(),
  procedure: z.boolean().optional(),
  consequences: z.boolean().optional(),
  narration: z.boolean().optional(),
  quiz: z.boolean().optional(),
  scoring: z.boolean().optional(),
  walk: z.boolean().optional(),
}

/** Module ids become folder names and URL parameters (contract.test.ts). */
export const ModuleIdSchema = z
  .string()
  .regex(/^[a-z0-9-]+$/, { error: 'module id must match ^[a-z0-9-]+$' })

// ---------------------------------------------------------------------------
// Entry point 1: the spec (canonical JSON)
// ---------------------------------------------------------------------------

const SpecActionSchema = z.strictObject({
  ...actionShape,
  effect: EffectSchema.optional(),
  skipWhen: CondSchema.optional(),
  continuous: z.strictObject(continuousShape).optional(),
})

const SpecRuleSchema = z.strictObject({
  ...ruleShape,
  /** No 'hazard': a spec has no hazards to cross a threshold. */
  trigger: z.enum(['action', 'stepEnter']),
  when: CondSchema,
  effect: EffectSchema.optional(),
})

export const ModuleSpecSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  id: ModuleIdSchema,
  titleKey: key,
  subtitleKey: key,
  instituteLineKey: key,
  features: z.strictObject(featuresShape).optional(),
  scene: z.strictObject({
    camera: z.strictObject(cameraShape),
    objects: z.array(z.strictObject(sceneObjectShape)).min(1),
  }),
  points: z.array(
    z.strictObject({
      ...pointShape,
      effect: EffectSchema.optional(),
      visibleWhen: CondSchema.optional(),
      enabledWhen: CondSchema.optional(),
    }),
  ),
  procedure: z.strictObject({
    initialWorld: WorldSchema,
    steps: z.array(z.strictObject({ ...stepShape, actions: z.array(SpecActionSchema).min(1) })),
    rules: z.array(SpecRuleSchema),
  }),
  quiz: z.array(QuizQuestionSchema),
  scoring: ScoringSchema,
  inventory: z
    .strictObject({ equippedKey: z.string(), tools: z.array(z.strictObject(toolShape)) })
    .optional(),
  stations: z.array(z.strictObject(stationShape)).optional(),
  navGraph: NavGraphSchema.optional(),
  sceneBounds: AABBSchema.optional(),
  colliders: z.array(AABBSchema).optional(),
})

export type ModuleSpec = z.infer<typeof ModuleSpecSchema>
export type SpecRule = z.infer<typeof SpecRuleSchema>

/**
 * The spec as JSON Schema, for anything outside TypeScript that writes or
 * checks specs. Committed at docs/generator/module-spec.schema.json by
 * scripts/emit-json-schema.ts; a test fails if the two drift apart.
 */
export const moduleSpecJsonSchemaText = (): string =>
  JSON.stringify(z.toJSONSchema(ModuleSpecSchema), null, 2) + '\n'

// ---------------------------------------------------------------------------
// Entry point 2: any runtime ModuleConfig (data fields only)
// ---------------------------------------------------------------------------

const ConfigActionSchema = z.looseObject({
  ...actionShape,
  effect: fn.optional(),
  skipWhen: fn.optional(),
  continuous: z.looseObject(continuousShape).optional(),
})

const ConfigRuleSchema = z.looseObject({
  ...ruleShape,
  trigger: z.enum(['action', 'stepEnter', 'hazard']),
  when: fn,
  effect: fn.optional(),
})

const ConfigHazardSchema = z.looseObject({
  id,
  key: z.string(),
  rate: fn,
  min: z.number().optional(),
  max: z.number().optional(),
  activeWhen: fn.optional(),
  thresholds: z
    .array(
      z.looseObject({
        id,
        at: z.number(),
        direction: z.enum(['rising', 'falling']).optional(),
        once: z.boolean().optional(),
        ruleId: id.optional(),
        effect: fn.optional(),
      }),
    )
    .optional(),
})

const localeBundle = z.record(z.string(), z.string())

export const ModuleConfigSchema = z.looseObject({
  id: ModuleIdSchema,
  titleKey: key,
  subtitleKey: key,
  instituteLineKey: key,
  features: z.looseObject(featuresShape).optional(),
  locales: z.looseObject({ en: localeBundle, te: localeBundle, hi: localeBundle }),
  scene: z.looseObject({
    camera: z.looseObject(cameraShape),
    objects: z.array(z.looseObject(sceneObjectShape)),
    renderers: z.record(z.string(), z.unknown()),
  }),
  points: z.array(
    z.looseObject({
      ...pointShape,
      effect: fn.optional(),
      visibleWhen: fn.optional(),
      enabledWhen: fn.optional(),
    }),
  ),
  procedure: z.looseObject({
    initialWorld: WorldSchema,
    steps: z.array(z.looseObject({ ...stepShape, actions: z.array(ConfigActionSchema) })),
    rules: z.array(ConfigRuleSchema),
  }),
  quiz: z.array(QuizQuestionSchema),
  scoring: ScoringSchema,
  inventory: z
    .looseObject({ equippedKey: z.string(), tools: z.array(z.looseObject(toolShape)) })
    .optional(),
  hazards: z.array(ConfigHazardSchema).optional(),
  stations: z.array(z.looseObject(stationShape)).optional(),
  navGraph: NavGraphSchema.optional(),
  sceneBounds: AABBSchema.optional(),
  colliders: z.array(AABBSchema).optional(),
})
