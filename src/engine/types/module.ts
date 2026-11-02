/**
 * THE MODULE CONTRACT.
 *
 * The engine understands: a fixed 3D scene, interaction points on it, an ordered
 * procedure of steps, rules that fire when something goes wrong, a quiz and a
 * score. It understands nothing about isolators, padlocks, voltage or motors.
 *
 * A module supplies the trade: what the scene contains, how it is drawn, what
 * the correct order is, and what happens when a trainee departs from it. Adding
 * a second trade module must require zero engine changes.
 */

import type { ComponentType } from 'react'
import type { ArchitectureConfig } from './architecture'
import type { PlacementConfig } from './placement'
import type { ProcedureAction, Vec3, World, WorldValue } from './world'

export type * from './architecture'
export type * from './placement'
export { FACING_Y } from './placement'

export type LocaleCode = 'en' | 'te' | 'hi'

export const LOCALES: LocaleCode[] = ['en', 'te', 'hi']

export type LocaleBundle = Record<string, string>

// ---------------------------------------------------------------------------
// Scene
// ---------------------------------------------------------------------------

export interface SceneObject {
  id: string
  /** Key into ModuleConfig.scene.renderers. */
  renderer: string
  position: Vec3
  rotationY?: number
  scale?: number
  /** Floating DOM label; shown large in Teach view. */
  labelKey?: string
  /**
   * Radius of the baked contact shadow under this object, metres.
   *
   * Only consulted when scene.contactShadows is on. `false` opts an object
   * out — for anything genuinely not resting on the floor (a wall panel, a
   * ceiling fixture), where a blob beneath it would be a lie.
   */
  contactShadow?: number | false
  /**
   * Bounding radius for the build-time visibility sweep (computeVisibleSets),
   * metres. Never read at runtime — it only tells the sweep how big this
   * object is, since renderers are code and their extents cannot be known
   * from data. Default 1.5, generous on purpose: a too-big radius keeps an
   * object; a too-small one culls something a standpoint can see.
   */
  cullRadius?: number
}

/**
 * Everything clickable in the scene. Interaction points are the *only* way a
 * trainee can affect the world, which is what makes the action log a complete
 * record of the attempt.
 */
export interface InteractionPoint {
  id: string
  /** Parent object — the point rides its transform. */
  objectId: string
  offset: Vec3
  labelKey: string
  kind: 'button' | 'lever' | 'terminal' | 'target' | 'pickup'
  /** 'pickup': what the trainee is holding afterwards. Used by the cursor UI. */
  carries?: string
  /** Hit radius in world units. Defaults to a generous, finger-sized value. */
  radius?: number
  /**
   * What touching this point does to the WORLD, applied on every dispatch
   * before the procedure decides what it thinks of the click. A pulled call
   * point sounds and a lifted cylinder is in your hand whether or not the
   * procedure wanted it now — physics is not credit. Keep procedure-only
   * facts ("assessed", "confirmed") on the expected action instead.
   */
  effect?: (world: World, action?: ProcedureAction) => Partial<World>
  /** Drawn at all? e.g. the padlock leaves the shelf once it is fitted. */
  visibleWhen?: (world: World) => boolean
  /**
   * Clickable at all? A hotspot that fails this never dispatches an action, so
   * the machine never sees it.
   *
   * This is how one hotspot serves both fitting and removing: the hasp point is
   * live when you are carrying a hasp *or* when a hasp is already hanging there.
   * It is deliberately NOT used to guard hazards — reaching for live terminals
   * bare-handed has to stay possible, or the lesson has nothing to teach.
   */
  enabledWhen?: (world: World) => boolean
}

/**
 * 'studio' is the licensed ceiling: benchmark parity on a discrete GPU.
 * Detection NEVER selects it — it is reachable only by a manual pick behind
 * the licence check, and everything below it stays fully offline.
 */
export type QualityTier = 'low' | 'medium' | 'high' | 'studio'

export interface RendererProps {
  object: SceneObject
  world: World
  highlighted: boolean
  teachView: boolean
  quality: QualityTier
}

export type ObjectRenderer = ComponentType<RendererProps>

// ---------------------------------------------------------------------------
// Procedure
// ---------------------------------------------------------------------------

/**
 * One thing the trainee must do. Actions within a step are strictly ordered —
 * doing them out of order is a departure from procedure, and departures are
 * handled by the rule list rather than by per-action guards. One mechanism,
 * fully exercised, instead of two that overlap.
 */
export interface ExpectedAction {
  id: string
  pointId: string
  /**
   * Other points that satisfy this action. This is how "take an extinguisher"
   * accepts any of four cylinders: a choice has to be acceptable to be
   * gettable-wrong, and the consequence belongs to *using* the wrong one, not
   * a card at the moment of picking. The effect receives the action and can
   * record which alternative was taken.
   */
  altPointIds?: string[]
  labelKey: string
  /** Pure: returns a patch, never mutates. */
  effect?: (world: World, action?: ProcedureAction) => Partial<World>
  /**
   * This action does not apply in this world, so the machine advances past it
   * without asking and without recording anything.
   *
   * Needed because steps are skippable: a trainee who never fitted a danger tag
   * must not then be asked to remove one during hand-back. Without this the
   * attempt would be unfinishable, which is a far worse lesson than the one
   * they missed.
   */
  skipWhen?: (world: World) => boolean
  /**
   * Present = this action is not a click but a sustained input, completed by
   * the engine tick when its progress reaches 1. The hotspot click alone does
   * not complete it.
   */
  continuous?: ContinuousSpec
}

export interface ProcedureStep {
  id: string
  titleKey: string
  /** ONE short sentence. Trainees here are not fluent readers of English. */
  instructionKey: string
  hintKey: string
  /** Ordered; every one required to complete the step. */
  actions: ExpectedAction[]
  /** Learn mode puts an arrow and a glow on these. */
  focusPointIds?: string[]
  points: number
  /** Deferred consequences: evaluated the moment this step becomes active. */
  onEnterRuleIds?: string[]
  /**
   * Focus a small object for this step: the camera may leave its standpoint
   * for a short constrained orbit around the object (radius clamped to 1.2m,
   * still inside bounds and outside colliders). For reading a gauge or a
   * nameplate — not a free camera.
   */
  inspect?: { objectId: string; radius?: number }
  /**
   * Whether a trainee can leave this step unfinished by starting a later one.
   *
   * Defaults to true, and that default carries the whole product: a machine
   * that simply refuses out-of-order clicks can never let anyone skip the lock
   * or the proof of dead, so the consequences that teach this trade would be
   * unreachable. Skipping has to be possible for it to be punishable.
   */
  mandatory?: boolean
  /**
   * Precision work: the camera's idle sway stops dead while this step is
   * active. Continuous (hold/sweep) actions already suppress sway on their
   * own; this is for steps whose precision is in CLICKS — threading a
   * padlock, landing probe tips on terminals — where a breathing camera
   * would fight a small target.
   */
  steadyCamera?: boolean
}

/**
 * A sustained requirement on an expected action: hold correct input (aim inside
 * a target) for a duration, or sweep across an arc. The scene layer decides
 * *whether* the input is currently correct and feeds that to the engine tick;
 * this spec only says how much of it completes the action. Progress runs 0..1
 * and lives in the world (under `progressKey`, or a key derived from the action
 * id) so rules and renderers can read it like any other fact.
 */
export interface ContinuousSpec {
  mode: 'hold' | 'sweep'
  /** hold: milliseconds of sustained correct input required. Default 3000. */
  durationMs?: number
  /** sweep: full traversals of the arc required. Default 3. */
  sweeps?: number
  /** Progress lost per second while the input is wrong. 0 = progress holds. */
  decayPerSecond?: number
  /** World key that mirrors progress 0..1. The module names it. */
  progressKey?: string
  /** Where correct input must be directed — consumed by the interaction layer. */
  targetPointId?: string
  /** Acceptance radius around the target, world units. */
  targetRadius?: number
}

export type Severity = 'fail' | 'deduct' | 'warn'

export interface ViolationContext {
  action?: ProcedureAction
  world: World
  stepIndex: number
  actionIndex: number
  /** Engine-computed: this action is expected somewhere else in the procedure. */
  matchesOtherStep: boolean
  /** Engine-computed: index of the step that expects it, or -1. */
  otherStepIndex: number
}

export interface ViolationRule {
  id: string
  /**
   * 'action'    — evaluated when the trainee clicks something unexpected.
   * 'stepEnter' — evaluated when a step becomes active (deferred consequences).
   * 'hazard'    — fired by a hazard threshold crossing. `when` is not consulted:
   *               the crossing *is* the condition, declared on the threshold.
   */
  trigger: 'action' | 'stepEnter' | 'hazard'
  when: (ctx: ViolationContext) => boolean
  severity: Severity
  /** Marks deducted. Falls back to ScoringConfig.penaltyBySeverity. */
  penalty?: number
  effect?: (world: World) => Partial<World>
  /** Generic presentation cue — the engine owns the visuals. */
  consequence?: 'arcFlash' | 'alarm' | 'warning'
  titleKey: string
  /** The teaching moment: why it was wrong, not just that it was. */
  explanationKey: string
}

// ---------------------------------------------------------------------------
// Quiz and scoring
// ---------------------------------------------------------------------------

export interface QuizOption {
  id: string
  labelKey: string
  correct: boolean
  feedbackKey: string
}

export interface QuizQuestion {
  id: string
  promptKey: string
  options: QuizOption[]
}

export interface ScoringConfig {
  total: number
  procedureWeight: number
  quizWeight: number
  hintPenalty: number
  penaltyBySeverity: Record<Severity, number>
  /** A `fail` violation ends the attempt immediately. */
  failEndsAttempt: boolean
  /** A failed attempt still prints partial credit, stamped FAILED. */
  failedAttemptScore: 'computed' | 'zero'
  passMark: number
}

// ---------------------------------------------------------------------------
// Stations and navigation
// ---------------------------------------------------------------------------

/** An axis-aligned box, used for camera bounds and colliders. */
export interface AABB {
  min: Vec3
  max: Vec3
}

/**
 * A STANDPOINT: a place the trainee stands. The camera is a person, not a
 * satellite — it sits at eye height above the feet, turns in place within
 * clamped yaw/pitch, and leans along the view axis within a short dolly
 * range. There is no orbital arc, which is what makes "the camera is inside
 * a wall" unrepresentable rather than merely discouraged.
 *
 * Movement between standpoints eases position and look together along nav
 * graph edges — a flight, never a cut, because a cut loses the class
 * watching the projector.
 */
export interface StationConfig {
  id: string
  /** The FEET. The camera stands at position + [0, eyeHeight, 0]. */
  position: Vec3
  /**
   * Which storey this standpoint is on — an `architecture.levels[].id`.
   *
   * The floor switcher and the floor indicator read it, and so does the
   * stair traversal: a leg between two stations on different levels is
   * routed along the stair's flights instead of flown through the slab.
   */
  level?: string
  /**
   * Where the floor switcher lands when someone picks this level.
   *
   * Without it the switcher takes the first standpoint declared on the level,
   * which is usually right and is wrong exactly where a module's first
   * standpoint is the one you ARRIVE at — a gate, a car park, a doorstep.
   * "Show me the ground floor" should not walk you out of the building.
   */
  floorEntry?: boolean
  /**
   * A tighter interior clamp than the scene bounds, for this standpoint only.
   *
   * The scene bounds are the whole site; leaning inside a 6 ft closet wants
   * the closet. Same 0.4 m padding and the same resolver, just a smaller box,
   * so a standpoint cannot lean out of the room it is standing in even where
   * no collider happens to be in the way. Omitted = the scene bounds, exactly
   * as before.
   */
  bounds?: AABB
  /** Eye above the feet, metres. Default 1.65. */
  eyeHeight?: number
  /** What this standpoint faces when arrived at or reset. */
  defaultLookAt: Vec3
  /** Head turn, radians, relative to the default view direction. Default ±2.4. */
  yawLimits?: [number, number]
  /** Absolute pitch bounds, radians. Default [-0.6, 0.5]. */
  pitchLimits?: [number, number]
  /** Lean along the view axis, metres. Default [-0.3, 0.6]. */
  dollyRange?: [number, number]
  labelKey: string
  /** Floor marker for click-to-walk. Defaults to `position` dropped to y=0. */
  floorPoint?: Vec3
  /** Flight time INTO this station, ms. Default 900. */
  travelMs?: number
  /**
   * Dispatched through the ordinary machine on arrival, so the procedure can
   * react to movement ("reached safe distance", "went past the fire") and the
   * action log records it. Without this, arrival is invisible to the machine.
   */
  arrivalPointId?: string
  /**
   * Ids (scene objects and environment props) this standpoint can see.
   *
   * When present, the scene layers render ONLY these ids while standing here —
   * a standpoint's clamped yaw/pitch means every visible pixel is known at
   * build time, and everything else is draw calls spent on nothing. The
   * engine protects the current step's targets unconditionally, so a set that
   * is authored wrong costs quality, never the procedure.
   *
   * Authored or generated: computeVisibleSets() sweeps the whole yaw/pitch/
   * dolly envelope offline. Commit its output; nothing computes this at
   * runtime. Omit = render everything, exactly as before.
   */
  visibleSet?: string[]
  /**
   * Bake a local reflection probe at this standpoint's eye.
   *
   * One cube capture on first arrival, PMREM-filtered and cached for the
   * session; scene.environment swaps to it so metal reflects the room from
   * where the person stands rather than from the HDRI's authoring position.
   * Skipped below the probe's minTier — LITE keeps the global probe.
   */
  probe?: StationProbe
}

export interface StationProbe {
  /** Cube face resolution, px. Power of two, 32..512. Default 128. */
  resolution?: number
  /** Lowest tier that captures probes. Default 'medium'. */
  minTier?: QualityTier
}

/** Adjacency: which stations connect to which. Directed; list both ways for two-way. */
export type NavGraph = Record<string, string[]>

// ---------------------------------------------------------------------------
// Inventory and tools
// ---------------------------------------------------------------------------

export interface ToolConfig {
  id: string
  labelKey: string
  /**
   * How the tool is used once equipped:
   * 'instant' — a click; 'aim' — hold on a target (continuous); 'sweep' —
   * traverse an arc (continuous); 'probe' — touch named points in turn.
   * The procedure still decides what any use *means*; this only shapes input.
   */
  useMode: 'instant' | 'aim' | 'sweep' | 'probe'
  /** Object id the equipped tool visually attaches to — a renderer concern. */
  attachTo?: string
  /** Module-defined knobs (range, capacity...), passed through untouched. */
  params?: Record<string, WorldValue>
}

/**
 * One tool at a time. Which tool is equipped is a world fact under a key the
 * MODULE names — the engine reads the key it is given and nothing else. (This
 * is also where the old hard-coded 'carrying' key went to die.)
 */
export interface InventoryConfig {
  /** World key holding the equipped tool id. '' means empty-handed. */
  equippedKey: string
  tools: ToolConfig[]
}

// ---------------------------------------------------------------------------
// Hazards — state that evolves without the trainee
// ---------------------------------------------------------------------------

export interface HazardThreshold {
  id: string
  /** Fires when the value crosses this level. */
  at: number
  /** Which way the crossing must go. Default 'rising'. */
  direction?: 'rising' | 'falling'
  /** Fire once and never again. Default true. */
  once?: boolean
  /** A 'hazard' rule to fire — the consequence path, same as any violation. */
  ruleId?: string
  /** World patch applied on crossing, even where no rule fires. */
  effect?: (world: World) => Partial<World>
}

/**
 * One scalar that changes per tick whether or not the trainee acts. Pure and
 * deterministic: the caller supplies dt, `rate` is a pure function of the
 * world (so growth can respond to suppression), and the engine never invents
 * time. This is bookkeeping with thresholds, not a physics engine.
 */
export interface HazardConfig {
  id: string
  /** World key holding the value. The module names it and seeds it in initialWorld. */
  key: string
  /** Units per second, given the world as it stands. */
  rate: (world: World) => number
  min?: number
  max?: number
  /** Evolves only while this holds (e.g. after ignition). Default: always. */
  activeWhen?: (world: World) => boolean
  thresholds?: HazardThreshold[]
}

// ---------------------------------------------------------------------------
// Environment — non-interactive dressing
// ---------------------------------------------------------------------------

export interface EnvironmentTransform {
  position: Vec3
  rotationY?: number
  /** Full Euler rotation (XYZ order) — pipes and trays lie down. Wins over rotationY. */
  rotation?: Vec3
  scale?: number
}

/**
 * A prop with no interaction points and no world state: shelving, pipes,
 * signage. Loaded separately from interactive objects so dressing can never
 * delay or break the procedure, and instanced so repetition is cheap.
 */
export interface EnvironmentProp {
  id: string
  /** Vendored asset path (glb). Never a remote URL — the build runs from file://. */
  url?: string
  /** Placeholder until a real asset lands. One of url/primitive is required. */
  primitive?: {
    /**
     * 'catenary' is a slung cable or hose: a tube following the curve a rope
     * actually takes between two points, running along local +Z. Nothing in a
     * workshop hangs in a straight line, and a straight cable is one of the
     * loudest tells that a scene was authored rather than photographed.
     * `size` is [radius, sag, span] for this kind.
     */
    kind: 'box' | 'cylinder' | 'plane' | 'catenary'
    size: Vec3
    color: string
    /** PBR knobs; default rough 0.8 / metal 0.1 (painted industrial kit). */
    roughness?: number
    metalness?: number
    /** Self-lit dressing (tube lights, signage). Flicker modulates this. */
    emissive?: string
    emissiveIntensity?: number
  }
  position: Vec3
  rotationY?: number
  /** Full Euler rotation (XYZ order). Wins over rotationY. */
  rotation?: Vec3
  scale?: number
  /** Extra copies of the same geometry, rendered instanced. */
  instances?: EnvironmentTransform[]
  /** Default false: dressing should not spend the shadow budget. */
  shadows?: boolean
  /**
   * A soft baked blob under every instance instead of a shadow map — the
   * grounding contact shadow of anything movable, at zero shadow cost.
   */
  blobShadow?: boolean
  /**
   * Per-instance wear, 0..1. Every instance gets its own deterministic amount
   * of grime: darker diffuse and higher roughness, spread around the authored
   * values. Twelve identical drums with identical roughness read as twelve
   * copies of one drum; the same twelve with scattered wear read as stock.
   *
   * Costs one float attribute and four lines of shader — no extra materials,
   * no extra draw calls.
   */
  wear?: number
}

// ---------------------------------------------------------------------------
// Ambient motion — config-driven life, no gameplay meaning
// ---------------------------------------------------------------------------

/**
 * One shaft of daylight from a roof opening.
 *
 * The opening is a horizontal rectangle at `position`; the engine projects it
 * down the sun direction onto the floor and skins the resulting prism with a
 * slow drifting noise. Cheap enough to place one per skylight.
 */
export interface LightShaft {
  id: string
  /** Centre of the opening. */
  position: Vec3
  /** Opening size: [width (x), depth (z)]. */
  size: [number, number]
  /** How far down the shaft is drawn, metres. */
  length: number
  /** Default a warm daylight white. */
  color?: string
  /** Peak opacity at the opening. Default 0.14 — restraint is the whole trick. */
  opacity?: number
  /** Lowest tier this shaft is drawn at. Default 'medium'. */
  minTier?: QualityTier
}

export type AmbientAxis = 'x' | 'y' | 'z'

/**
 * Self-contained particle field: dust motes, a steam wisp, heat shimmer.
 * One instanced billboard mesh — exactly one draw call per element.
 */
export interface AmbientParticlesParams {
  kind: 'dust' | 'steam' | 'shimmer'
  /** Centre of the field. */
  position: Vec3
  /** Half-extents of the box the particles live in. */
  area: Vec3
  count: number
  /** Base billboard size, world units. Kind-appropriate default. */
  size?: number
  /** Motion speed multiplier. Default 1. */
  speed?: number
  color?: string
  opacity?: number
}

/**
 * One ambient element. All elements are driven from a single clock in a single
 * useFrame; each type is a pure function of time, so the same config renders
 * the same frame in the realtime scene and the offline path tracer.
 *
 * `meshId` is an Object3D name: EnvironmentLayer names its instanced meshes by
 * prop id automatically, and a module renderer can opt any mesh in by naming
 * it. Every instance of a named prop moves, phase-offset by its index.
 */
export type AmbientElement = {
  id: string
  /** Object3D name to drive. Required for every type except 'particles'. */
  meshId?: string
  /**
   * Lowest tier this element runs at. Transform-only types default 'low'
   * (they cost microseconds); 'particles' defaults to 'medium' (a draw call
   * and fill rate). LITE keeps the cheap life: flicker, fans, fire.
   */
  minTier?: QualityTier
  /**
   * Runs only while this holds — the hook that binds ambient life to the
   * FSM. A belt that scrolls while `motorRunning`, a tag that sways while
   * `tagged`: the environment becomes a readout of the world, with no state
   * machine of its own. Default: always on.
   */
  when?: (world: World) => boolean
  /**
   * Seconds to ease in/out when `when` flips, instead of snapping. A motor
   * does not stop in a frame: `rotate` decelerates its spin, `scroll` slows
   * its travel (both integrate, so nothing jumps), the others scale their
   * amplitude. Omit = snap, exactly the old behaviour.
   */
  ramp?: { up?: number; down?: number }
} & (
  | {
      /** Continuous spin: exhaust fan, motor pulley. */
      type: 'rotate'
      params: { axis: AmbientAxis; radPerSec: number; pivotOffset?: Vec3 }
    }
  | {
      /** Gentle noisy sway: hanging cable, chain, curtain. */
      type: 'oscillate'
      params: {
        axis: AmbientAxis
        amplitudeRad: number
        hz: number
        /** 0..1 blend of value noise over the pure sine. Default 0.5. */
        noise?: number
        /** Local pivot (e.g. the TOP of a hanging chain), not the mesh centre. */
        pivotOffset?: Vec3
      }
    }
  | {
      /** Emissive intensity misbehaving on an irregular cycle: a bad tube. */
      type: 'flicker'
      params: {
        /** Multipliers on the authored emissive intensity. */
        min: number
        max: number
        /** Shimmer rate. Default 11. */
        hz?: number
        /** Fraction of ~half-second windows spent dropped out. Default 0.12. */
        dropoutRatio?: number
      }
    }
  | {
      /** UV scroll: conveyor belt, moving liquid. Units are UVs per second. */
      type: 'scroll'
      params: {
        u?: number
        v?: number
        /** Generated pattern when the target material has no texture. */
        pattern?: 'treads' | 'stripes'
      }
    }
  | {
      /** Tiny periodic movement: a running machine's housing, a gauge needle. */
      type: 'jitter'
      params: { axis: AmbientAxis; amplitude: number; hz: number }
    }
  | { type: 'particles'; params: AmbientParticlesParams }
)

// ---------------------------------------------------------------------------
// Audio — beds and event sounds, all vendored, engine-mixed
// ---------------------------------------------------------------------------

export interface AudioEventSound {
  /** Vendored ogg URL (data URI in the single-file build). Never remote. */
  src: string
  /** 0..1, before the master volume. Default 0.7. */
  volume?: number
  /** Attenuate by distance from this point's world position. Omitted = 2D. */
  atPointId?: string
}

/**
 * A looping bed. Starts (silently ramped in) once the audio context is
 * unlocked by the first gesture; `when` gates it against the world and
 * `gainFromWorldKey` scales it continuously — the fire crackle IS the
 * hazard value, audible.
 */
export interface AudioBed {
  id: string
  src: string
  /** 0..1, before the master volume. Default 0.5. */
  volume?: number
  /** Present = positional (fan, conveyor); absent = a room-filling 2D bed. */
  position?: Vec3
  /** Distance at which the positional bed is at full volume. Default 3. */
  refDistance?: number
  /** Plays only while this holds. Faded, not cut. Default: always. */
  when?: (world: World) => boolean
  /** Scale gain by clamp(world[key] / max, 0, 1). */
  gainFromWorldKey?: { key: string; max?: number }
  /**
   * Seconds of gain ramp when `when` flips, over the built-in ~200ms fade.
   * With `pitch: true` the playback rate rides the same ramp (1 → 0.45), so
   * a motor bed winds DOWN over its stop and back up on restart — do not cut
   * the sound, fall with it.
   */
  ramp?: { up?: number; down?: number; pitch?: boolean }
}

/**
 * The plot, as the two facts an overlay needs.
 *
 * The compass itself comes from `architecture.plotNorth`, which is where a
 * plan's frame of reference belongs; this is the rest of the label.
 */
export interface SiteConfig {
  /** Plot size in feet, [east-west, north-south]. */
  plotFt: [number, number]
  /** Which compass edge the road runs along. Marked on the plot card. */
  roadSide: 'north' | 'south' | 'east' | 'west'
  /** A locale key for the orientation, e.g. "East facing". */
  facingKey: string
}

export interface AudioConfig {
  ambient?: AudioBed[]
  events?: {
    /** Point id → one-shot, played when the machine ACCEPTS that action. */
    onPoint?: Record<string, AudioEventSound>
    /** Rule id → one-shot on that violation; replaces the synth alarm tone. */
    onRule?: Record<string, AudioEventSound>
    /**
     * Opening id → one-shot when that door starts to move, positioned at the
     * door itself. The key `'*'` covers every door the module does not name,
     * which is what you want when all the internal doors are the same door.
     */
    onDoor?: Record<string, AudioEventSound>
    stepCompleted?: AudioEventSound
    /** Footsteps: looped for the duration of each travel flight. */
    travel?: AudioEventSound
    arrive?: AudioEventSound
  }
}

// ---------------------------------------------------------------------------
// Tour — the guided demonstration as data
// ---------------------------------------------------------------------------

/** A narration parameter: a literal, or a locale key resolved at play time. */
export type NarrationParam = string | number | { key: string; stripLeadingNumber?: boolean }

export interface NarrationLine {
  key: string
  params?: Record<string, NarrationParam>
}

/**
 * One beat of the tour. The engine plays the array top to bottom: fly, speak,
 * optionally perform a ghost action through the ordinary machine (the tour can
 * do nothing a trainee could not), hold, next. A module writes this array and
 * gets tutor mode for free.
 */
export interface TourShot {
  id?: string
  /** Where the flight starts. Omitted = wherever the camera is now. */
  cameraFrom?: Vec3
  /** Omitted = a narration-only beat; the camera stays put. */
  cameraTo?: { position: Vec3; target: Vec3 }
  easing?: 'inOut' | 'linear'
  /** Flight time. Default 1150ms. */
  durationMs?: number
  /** Object to call out while this shot plays. */
  focusMeshId?: string
  highlight?: 'outline' | 'isolate' | 'none'
  /** Spoken in order as one utterance, joined with ". ". */
  narration?: NarrationLine[]
  /** Shorthand for a single parameterless line. */
  narrationKey?: string
  /** Point id dispatched through the machine after the narration. */
  ghostAction?: string
  /** Pause after the beat. Default 420ms after a ghost action, else 0. */
  holdMs?: number
  /** Which procedure step this beat belongs to, for the progress readout. */
  stepIndex?: number
}

// ---------------------------------------------------------------------------
// Features — which engine systems a module mounts
// ---------------------------------------------------------------------------

/**
 * Which of the engine's systems this module actually uses.
 *
 * Every flag defaults to ON, so a module that omits the block behaves exactly
 * as every module did before this existed — which is why LOTO and
 * fire-response say nothing and are unchanged.
 *
 * Turning one OFF means the system is never MOUNTED: not hidden, not idling
 * behind a disabled button. A walkthrough module with `procedure: false`
 * never constructs the state machine, never evaluates a rule, never schedules
 * a tick and never renders a step panel. That is the point — the engine grew
 * around one shape of module (an ordered assessed job) and a second shape
 * must not pay for the first one's machinery.
 *
 * What is NOT here: hazards, ambient life, audio, tours, stations. Those are
 * already opt-in by their data — declare none and nothing mounts. A flag is
 * only warranted where the system would otherwise mount unconditionally.
 */
export interface ModuleFeatures {
  /** The pre-run briefing card. Off = the module opens straight into its scene. */
  briefing: boolean
  /** The Learn / Practice / Test switch in the top bar. */
  modes: boolean
  /**
   * The ordered step engine: steps, action matching, blocking, step results,
   * the hazard/continuous tick, and the whole procedure side of the run UI.
   *
   * Off does not mean the scene is inert. An interaction point's `effect`
   * still applies — a door still opens, a fan still starts — because that was
   * always the world half of a touch, separate from the credit half. What is
   * gone is anything that could call it right or wrong.
   */
  procedure: boolean
  /** Violation rules, the consequence overlay, the in-scene arc/alarm FX. */
  consequences: boolean
  /** Tour playback and spoken narration — the Tutor button. */
  narration: boolean
  /** The written questions after the run. */
  quiz: boolean
  /** Marking, the results screen, the printable sheet, attempt history. */
  scoring: boolean
  /**
   * FREE WALKING and exterior orbit, INSTEAD OF standpoint hopping.
   *
   * The one flag in this block that defaults OFF, and it has to: it does not
   * add a system beside the others, it REPLACES the camera. Defaulting it on
   * would hand LOTO's trainees a first-person controller in a switchroom,
   * which is not what a procedural module is for and not what its standpoint
   * sweep tests assert.
   *
   * On, the engine mounts the walk controller, the orbit controller and the
   * door layer, and does NOT mount the standpoint camera or the occlusion
   * fade. Standpoints stay declared and stay useful: they become named
   * bookmarks you can jump to, rather than the only places you may stand.
   *
   * Everything else it needs is derived rather than configured: the orbit
   * target and its clamps come from the building's own bounds, the arrival
   * direction from where the front door faces, the walk spawn from the
   * ground-floor `floorEntry` standpoint, and the front door from whichever
   * opening declares `opens: 'interact'`.
   */
  walk: boolean
}

export const DEFAULT_FEATURES: ModuleFeatures = {
  briefing: true,
  modes: true,
  procedure: true,
  consequences: true,
  narration: true,
  quiz: true,
  scoring: true,
  walk: false,
}

/** The module's features with every omission filled in from the defaults. */
export function resolveFeatures(config: ModuleConfig): ModuleFeatures {
  return config.features ? { ...DEFAULT_FEATURES, ...config.features } : DEFAULT_FEATURES
}

/**
 * Feature sets that cannot mean anything, caught at test time rather than as
 * a blank screen. Every one of these is a module declaring content that no
 * mounted system will ever read — the failure mode this block introduces, so
 * it is the one the contract has to close.
 */
export function validateFeatures(config: ModuleConfig): string[] {
  const f = resolveFeatures(config)
  const issues: string[] = []

  if (!f.procedure) {
    if (config.procedure.steps.length > 0) {
      issues.push(`procedure is off but ${config.procedure.steps.length} step(s) are declared`)
    }
    if (config.procedure.rules.length > 0) {
      issues.push(`procedure is off but ${config.procedure.rules.length} rule(s) are declared`)
    }
    if (config.scoring.total !== 0) issues.push('procedure is off but scoring.total is not 0')
    if (f.quiz) issues.push('quiz is on but there is no procedure to sit it after')
    if (f.scoring) issues.push('scoring is on but there is no procedure to score')
    if (f.consequences) issues.push('consequences are on but no procedure evaluates the rules')
  }
  if (f.walk) {
    // Walking needs somewhere to walk and something to walk into. A module
    // that turns it on without a building would spawn a camera in the void.
    if (!config.architecture) issues.push('walk is on but the module declares no architecture')
    if (!config.stations?.some((s) => s.floorEntry)) {
      issues.push('walk is on but no standpoint is marked floorEntry, so there is nowhere to spawn')
    }
  }
  if (f.quiz && !f.scoring) issues.push('quiz is on but scoring is off, so the answers go nowhere')
  if (f.quiz && config.quiz.length === 0) issues.push('quiz is on but no questions are declared')
  if (!f.narration && (config.tour?.length ?? 0) > 0) {
    issues.push('narration is off but a tour is declared, which nothing will ever play')
  }
  return issues
}

// ---------------------------------------------------------------------------
// The module
// ---------------------------------------------------------------------------

export interface ModuleConfig {
  id: string
  titleKey: string
  subtitleKey: string
  /** Printed on the score sheet header. */
  instituteLineKey: string

  /**
   * Which engine systems to mount. Omitted = all of them, which is what a
   * procedural trade module wants and why both of them say nothing.
   */
  features?: Partial<ModuleFeatures>

  locales: Record<LocaleCode, LocaleBundle>

  scene: {
    camera: { position: Vec3; target: Vec3; fov: number }
    /**
     * Exponential fog. The engine also uses the fog colour as the canvas
     * background so distant geometry dissolves instead of silhouetting.
     * Omit for a fully-visible scene (LOTO's single bay needs none).
     */
    fog?: { color: string; density: number }
    /**
     * An equirect .hdr URL (vendored, inlined at build). When present the
     * scene is lit by THIS image plus exactly one realtime sun — the legacy
     * fill/hemisphere rig stays off. Omitted = procedural RoomEnvironment
     * and the legacy light rig, byte-for-byte what LOTO has always had.
     */
    environmentHdri?: string
    /**
     * The one realtime shadow-casting light when environmentHdri is set.
     *
     * `target` and `radius` size and aim its shadow frustum. The default box
     * is centred on the origin and about 16 m across, which fits a workshop
     * bay standing at the origin and misses half of anything that does not.
     * A tight frustum aimed at the building beats a big one aimed at nothing.
     */
    sun?: { position: Vec3; intensity: number; target?: Vec3; radius?: number }
    /**
     * Show the HDRI behind the scene as well as lighting with it.
     *
     * For anything with a window in it: a room lit by a sky that looks out
     * onto a flat grey background is a room in a box. Needs a PURE SKY map —
     * a location HDRI brings its own ground, which would sit at the wrong
     * height over the module's own. Omitted = the flat backdrop, unchanged.
     */
    skybox?: boolean
    /**
     * The cheap post chain: SMAA always, the rest opt-in. Bloom is selective
     * by LUMINANCE — only HDR-bright emissives (flames, lit signage) cross
     * the threshold. Omitted = no composer mounted at all, zero cost.
     */
    post?: { bloom?: boolean; vignette?: boolean; chromaticAberration?: boolean; grain?: boolean }
    /**
     * Tone-mapping exposure override (the non-Teach value; Teach view scales
     * it down as ever). Omit for the engine defaults. Declared per module so
     * one scene can match a reference exactly without moving every other
     * module's brightness under it.
     */
    exposure?: number
    /**
     * Shafts of daylight coming through roof glazing.
     *
     * Translucent prism geometry with drifting noise inside it — NOT
     * raymarching and not a volumetric pass, because neither survives
     * integrated graphics. The prism is projected from each opening along the
     * sun direction (scene.sun), so shafts always agree with the shadows.
     * This is what gives a hall air: without it, light has no volume and the
     * space reads as a diorama.
     */
    lightShafts?: LightShaft[]
    /**
     * Baked contact shadows under scene objects.
     *
     * The real shadow map is one directional light, and the LOW tier turns it
     * off entirely — which is exactly when every object in the room starts to
     * look like it is hovering a centimetre above the slab. A soft baked blob
     * under each one costs a single instanced draw call for the whole scene
     * and survives every tier, so contact with the ground is never in doubt.
     *
     * Per-object radius comes from SceneObject.contactShadow; anything that
     * does not sit on the floor sets it to false.
     */
    contactShadows?: {
      /** Fallback radius for objects that do not name one. Default 0.55. */
      radius?: number
      /** Peak darkness under the object, 0..1. Default 0.5. */
      opacity?: number
      /** Floor height the blobs are laid on. Default 0.012. */
      y?: number
    }
    /** Ground/backdrop tint keys, so a module can set its own environment. */
    objects: SceneObject[]
    renderers: Record<string, ObjectRenderer>
  }

  points: InteractionPoint[]

  procedure: {
    initialWorld: World
    steps: ProcedureStep[]
    rules: ViolationRule[]
  }

  quiz: QuizQuestion[]
  scoring: ScoringConfig

  // ---- Optional capabilities. A module that omits one pays nothing. --------

  /** Places the trainee can stand; movement flies along navGraph edges. */
  stations?: StationConfig[]
  navGraph?: NavGraph
  /**
   * The interior the camera must stay inside (engine applies 0.4m padding).
   * Without it the camera is unbounded — declare it for any walled scene.
   */
  sceneBounds?: AABB
  /**
   * Solid volumes the camera must stay out of: walls, columns, benches.
   * Authored data rather than mesh introspection, so the collision resolver
   * is pure math and the sweep tests run headless.
   *
   * A module with an `architecture` block gets its wall colliders derived and
   * needs only the extras here. Read them through `collidersOf(config)`, never
   * directly, or the derived half goes missing.
   */
  colliders?: AABB[]
  /**
   * The building, as data: levels, walls, the openings cut in them, slabs,
   * stairs and room volumes. Feet in, metres out; see types/architecture.ts.
   *
   * Declaring this gets walls, doors, windows, floors, stairs, camera
   * colliders and hover-ready room volumes with no geometry code — and costs
   * a module that omits it exactly nothing.
   */
  architecture?: ArchitectureConfig
  /**
   * Anchors furniture can be placed on, and how to draw it.
   *
   * The house ships EMPTY; what is in it is session state (placementStore),
   * held in memory and gone on reload. A module that declares no anchors
   * never mounts the furnish panel or the placement layer.
   */
  placement?: PlacementConfig
  /** Equippable tools; the equipped one is a world fact under a module-named key. */
  inventory?: InventoryConfig
  /** State that evolves per tick whether or not the trainee acts. */
  hazards?: HazardConfig[]
  /** Non-interactive dressing, loaded apart from interactive objects. */
  environment?: EnvironmentProp[]
  /** Config-driven ambient life: spin, sway, flicker, scroll, dust. */
  ambient?: AmbientElement[]
  /** Beds and event sounds. Omitted = the engine's synth tones only. */
  /**
   * WHERE THIS BUILDING SITS, for the overlays that say so.
   *
   * Nothing in the engine's geometry reads this. It exists because a
   * walkthrough is presented to someone who has never seen the plan sheet, and
   * "which way does it face" and "how big is the plot" are the first two
   * questions they ask. Omitted = no compass, no plot card, exactly as before.
   */
  site?: SiteConfig

  audio?: AudioConfig
  /** The guided demonstration. No tour, no Tutor button. */
  tour?: TourShot[]
}

// ---------------------------------------------------------------------------
// Lookups shared by engine and modules
// ---------------------------------------------------------------------------

export const findPoint = (config: ModuleConfig, pointId: string): InteractionPoint | undefined =>
  config.points.find((p) => p.id === pointId)

export const findObject = (config: ModuleConfig, objectId: string): SceneObject | undefined =>
  config.scene.objects.find((o) => o.id === objectId)

export const findRule = (config: ModuleConfig, ruleId: string): ViolationRule | undefined =>
  config.procedure.rules.find((r) => r.id === ruleId)

export const findStation = (config: ModuleConfig, stationId: string): StationConfig | undefined =>
  config.stations?.find((s) => s.id === stationId)

export const findTool = (config: ModuleConfig, toolId: string): ToolConfig | undefined =>
  config.inventory?.tools.find((t) => t.id === toolId)

/** The equipped tool, read through the key the module named. */
export function equippedTool(config: ModuleConfig, world: World): ToolConfig | undefined {
  if (!config.inventory) return undefined
  const id = world[config.inventory.equippedKey]
  return typeof id === 'string' && id !== '' ? findTool(config, id) : undefined
}

export const totalStepPoints = (config: ModuleConfig): number =>
  config.procedure.steps.reduce((sum, step) => sum + step.points, 0)

/** Every point id referenced by the procedure, for config-integrity checks. */
export function referencedPointIds(config: ModuleConfig): Set<string> {
  const ids = new Set<string>()
  for (const step of config.procedure.steps) {
    for (const action of step.actions) ids.add(action.pointId)
    for (const id of step.focusPointIds ?? []) ids.add(id)
  }
  return ids
}

export type { ProcedureAction, World, WorldValue, Vec3 }
