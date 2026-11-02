/**
 * Per-standpoint visibility — PURE.
 *
 * A standpoint camera has clamped yaw, clamped pitch and a short dolly: every
 * pixel it can ever show is decided the day the station is authored. That
 * makes visibility a build-time fact, not a per-frame question — this module
 * is the maths for answering it once (computeVisibleSets, run offline and
 * committed) and the trivial set lookups the scene layers do at runtime.
 *
 * The one safety rule, enforced by the layers and not by authored data: the
 * CURRENT STEP'S TARGETS ARE NEVER CULLED. A visibility set that is wrong
 * costs draw-call savings or shows a popped-in prop; it must never be able to
 * strand a trainee staring at the empty spot where the isolator should be.
 */

import type { ModuleConfig, StationConfig } from '../types/module'
import type { Vec3 } from '../types/world'
import {
  DOLLY_RANGE_DEFAULT,
  PITCH_LIMITS_DEFAULT,
  YAW_LIMITS_DEFAULT,
  baseAngles,
  eyePosition,
  forward,
} from '../camera/standpoint'

/** Sweep default for scene objects that do not declare `cullRadius`. */
export const CULL_RADIUS_DEFAULT = 1.5

// ---------------------------------------------------------------------------
// Runtime lookups — what the layers actually execute per render
// ---------------------------------------------------------------------------

/** The active station's visibility set, or null = no culling. */
export function visibleSetOf(config: ModuleConfig, stationId: string | null): Set<string> | null {
  if (!stationId) return null
  const station = config.stations?.find((s) => s.id === stationId)
  return station?.visibleSet ? new Set(station.visibleSet) : null
}

/**
 * Every object the given step needs on screen: the parents of its expected
 * actions (alternatives included), its focus points, and its inspect target.
 * These render whatever any visibility set says.
 */
export function stepObjectIds(config: ModuleConfig, stepIndex: number): Set<string> {
  const ids = new Set<string>()
  const step = config.procedure.steps[stepIndex]
  if (!step) return ids

  const pointIds = new Set<string>()
  for (const action of step.actions) {
    pointIds.add(action.pointId)
    for (const alt of action.altPointIds ?? []) pointIds.add(alt)
  }
  for (const id of step.focusPointIds ?? []) pointIds.add(id)

  for (const point of config.points) {
    if (pointIds.has(point.id)) ids.add(point.objectId)
  }
  if (step.inspect) ids.add(step.inspect.objectId)
  return ids
}

/** Does this id render? No set = everything does; protected ids always do. */
export const rendersAt = (
  id: string,
  visibleSet: Set<string> | null,
  protectedIds?: Set<string>,
): boolean => !visibleSet || visibleSet.has(id) || (protectedIds?.has(id) ?? false)

// ---------------------------------------------------------------------------
// The build-time sweep
// ---------------------------------------------------------------------------

export interface SweepOptions {
  /** Frustum aspect assumed for the sweep. Wide default: 16/9. */
  aspect?: number
  /** Far cutoff, world units. Default 120 (the canvas far plane). */
  far?: number
  /** Extra cone angle, radians — generosity against sampling gaps. Default 0.1. */
  marginRad?: number
  /** Yaw/pitch sampling step, radians. Default 0.12. */
  stepRad?: number
}

const clamp01 = (v: number): number => Math.min(1, Math.max(-1, v))

const wrapAngle = (a: number): number => {
  const two = Math.PI * 2
  return ((((a + Math.PI) % two) + two) % two) - Math.PI
}

/** lo..hi inclusive, stepped — endpoints always sampled. */
function samples(lo: number, hi: number, step: number): number[] {
  const n = Math.max(1, Math.ceil((hi - lo) / step))
  return Array.from({ length: n + 1 }, (_, i) => lo + ((hi - lo) * i) / n)
}

/**
 * Can this standpoint see a sphere, anywhere in its whole look envelope?
 *
 * Samples yaw × pitch × dolly extremes and tests the sphere against the view
 * cone at each pose. Deliberately ignores occlusion: something behind a wall
 * still "renders" — occlusion culling from authored AABBs would be guessing,
 * and a false negative here strands geometry, not milliseconds.
 */
export function stationSees(
  station: StationConfig,
  fovDeg: number,
  center: Vec3,
  radius: number,
  options: SweepOptions = {},
): boolean {
  const aspect = options.aspect ?? 16 / 9
  const far = options.far ?? 120
  const margin = options.marginRad ?? 0.1
  const step = options.stepRad ?? 0.12

  const halfV = (fovDeg * Math.PI) / 360
  const halfH = Math.atan(Math.tan(halfV) * aspect)

  const base = baseAngles(station)
  const yl = station.yawLimits ?? YAW_LIMITS_DEFAULT
  const pl = station.pitchLimits ?? PITCH_LIMITS_DEFAULT
  const dl = station.dollyRange ?? DOLLY_RANGE_DEFAULT
  const eye = eyePosition(station)

  for (const yawOffset of samples(yl[0], yl[1], step)) {
    const yaw = base.yaw + yawOffset
    for (const pitch of samples(pl[0], pl[1], step)) {
      const dir = forward(yaw, pitch)
      // Dolly extremes only: the segment between them cannot see anything
      // its endpoints cannot (the cone apex moves monotonically along dir).
      for (const dolly of [dl[0], dl[1]]) {
        const px = eye[0] + dir[0] * dolly
        const py = eye[1] + dir[1] * dolly
        const pz = eye[2] + dir[2] * dolly

        const tx = center[0] - px
        const ty = center[1] - py
        const tz = center[2] - pz
        const dist = Math.hypot(tx, ty, tz)

        // Standing inside or beside it counts as seeing it.
        if (dist <= radius + 0.6) return true
        if (dist - radius > far) continue

        const toYaw = Math.atan2(tx, -tz)
        const toPitch = Math.asin(clamp01(ty / dist))
        const angularRadius = Math.asin(Math.min(1, radius / dist))

        if (
          Math.abs(wrapAngle(toYaw - yaw)) < halfH + angularRadius + margin &&
          Math.abs(toPitch - pitch) < halfV + angularRadius + margin
        ) {
          return true
        }
      }
    }
  }
  return false
}

/** A thing the sweep can test: one id, one radius, one or more placements. */
export interface VisibilityCandidate {
  id: string
  centers: Vec3[]
  radius: number
}

/**
 * Everything cullable in a module: scene objects (radius from `cullRadius`)
 * and environment props (radius from the primitive's own size; every
 * instance is a centre, because an instanced prop renders whole or not at
 * all — one visible instance keeps the lot).
 */
export function visibilityCandidates(config: ModuleConfig): VisibilityCandidate[] {
  const out: VisibilityCandidate[] = []
  for (const object of config.scene.objects) {
    out.push({
      id: object.id,
      centers: [object.position],
      radius: (object.cullRadius ?? CULL_RADIUS_DEFAULT) * (object.scale ?? 1),
    })
  }
  for (const prop of config.environment ?? []) {
    out.push({
      id: prop.id,
      centers: [prop.position, ...(prop.instances ?? []).map((i) => i.position)],
      radius: prop.primitive
        ? (Math.max(...prop.primitive.size) / 2) * (prop.scale ?? 1)
        : CULL_RADIUS_DEFAULT,
    })
  }
  return out
}

/**
 * The build-time entry point: every station's visible set, as data ready to
 * be pasted into (or asserted against) the module's config. Deterministic —
 * a golden-file test can hold a committed set to exactly this output.
 */
export function computeVisibleSets(
  config: ModuleConfig,
  options: SweepOptions = {},
): Record<string, string[]> {
  const candidates = visibilityCandidates(config)
  const result: Record<string, string[]> = {}
  for (const station of config.stations ?? []) {
    result[station.id] = candidates
      .filter((candidate) =>
        candidate.centers.some((center) =>
          stationSees(station, config.scene.camera.fov, center, candidate.radius, options),
        ),
      )
      .map((candidate) => candidate.id)
  }
  return result
}

// ---------------------------------------------------------------------------
// Validation — loud in tests, same doctrine as the environment manifest
// ---------------------------------------------------------------------------

export function validateVisibleSets(config: ModuleConfig): string[] {
  const problems: string[] = []
  const known = new Set<string>([
    ...config.scene.objects.map((o) => o.id),
    ...(config.environment ?? []).map((p) => p.id),
  ])
  for (const station of config.stations ?? []) {
    for (const id of station.visibleSet ?? []) {
      if (!known.has(id)) {
        problems.push(`station ${station.id} visibleSet references unknown id: ${id}`)
      }
    }
    if (station.visibleSet && station.visibleSet.length === 0) {
      problems.push(`station ${station.id} has an empty visibleSet — it would render nothing`)
    }
  }
  return problems
}
