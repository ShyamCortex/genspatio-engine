/**
 * Light-shaft projection — PURE.
 *
 * Given a roof opening and where the sun is, work out the prism the light
 * travels down. No THREE, no React: the same split as standpoint.ts and
 * ambient.ts, so the geometry can be reasoned about (and tested) without a
 * renderer. LightShafts.tsx turns these corners into a mesh.
 */

import type { LightShaft, QualityTier, Vec3 } from '../types/module'

const TIER_RANK: Record<QualityTier, number> = { low: 0, medium: 1, high: 2, studio: 3 }

/** The eight corners of a shaft: the opening, and its sun-projected twin. */
export interface ShaftCorners {
  top: Vec3[]
  bottom: Vec3[]
}

/**
 * Project the opening along the sun ray.
 *
 * The sun is a POSITION (the same vector the directional light uses), so the
 * light direction is from it towards the origin — which is why the offset is
 * negated. A sun at or below the horizon would send the shaft sideways or
 * upwards, so the vertical component is floored: a degenerate configuration
 * produces a vertical shaft rather than a broken one.
 */
export function shaftCorners(shaft: LightShaft, sun: Vec3): ShaftCorners {
  const [w, d] = shaft.size
  const [x, y, z] = shaft.position
  const hw = w / 2
  const hd = d / 2

  const length = Math.hypot(sun[0], sun[1], sun[2]) || 1
  const dir: Vec3 = [sun[0] / length, sun[1] / length, sun[2] / length]
  // Below ~6° elevation the horizontal run explodes; clamp rather than allow
  // a shaft that lies flat across the whole hall.
  const dy = Math.max(dir[1], 0.1)

  const drop = shaft.length
  const offset: Vec3 = [(-dir[0] / dy) * drop, -drop, (-dir[2] / dy) * drop]

  const top: Vec3[] = [
    [x - hw, y, z - hd],
    [x + hw, y, z - hd],
    [x + hw, y, z + hd],
    [x - hw, y, z + hd],
  ]
  const bottom = top.map(
    (p): Vec3 => [p[0] + offset[0], p[1] + offset[1], p[2] + offset[2]],
  )
  return { top, bottom }
}

/** Which shafts this tier draws. */
export const shaftsForTier = (shafts: LightShaft[] | undefined, tier: QualityTier): LightShaft[] =>
  (shafts ?? []).filter((s) => TIER_RANK[tier] >= TIER_RANK[s.minTier ?? 'medium'])

/** One draw call per shaft actually drawn — what the budget audit counts. */
export const lightShaftDrawCallEstimate = (
  shafts: LightShaft[] | undefined,
  tier: QualityTier,
): number => shaftsForTier(shafts, tier).length

/** Manifest checks, so a malformed shaft fails a test rather than a demo. */
export function validateLightShafts(shafts: LightShaft[] | undefined): string[] {
  const problems: string[] = []
  if (!shafts) return problems

  const seen = new Set<string>()
  for (const shaft of shafts) {
    if (seen.has(shaft.id)) problems.push(`duplicate light shaft id: ${shaft.id}`)
    seen.add(shaft.id)

    if (shaft.size[0] <= 0 || shaft.size[1] <= 0) {
      problems.push(`light shaft ${shaft.id} has a non-positive opening size`)
    }
    if (shaft.length <= 0) {
      problems.push(`light shaft ${shaft.id} has a non-positive length`)
    }
    if (shaft.opacity !== undefined && (shaft.opacity <= 0 || shaft.opacity > 1)) {
      problems.push(`light shaft ${shaft.id} opacity must be within (0, 1]`)
    }
  }
  return problems
}
