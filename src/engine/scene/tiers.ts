/**
 * Quality tiers — PURE.
 *
 * Three detected rungs plus a licensed ceiling, adjustable by hand, and
 * stepped down live if real frame times disagree. The specs are data so the
 * guard, the lights, the post chain and the instancing all read the same
 * source, and the budgets are the numbers a dev build warns against.
 *
 *   LOW    — the target machine: 4GB RAM, Intel integrated, 1366×768, 60fps.
 *   MEDIUM — capable integrated (Iris Xe) and unknown hardware.
 *   HIGH   — discrete or Apple silicon.
 *   STUDIO — benchmark parity: dpr 2, 2048 shadows, full-res AO, DOF on
 *            inspect. NEVER auto-detected — licensed, manual, and reached
 *            only through the licence gate in the quality picker.
 */

import type { QualityTier } from '../types/module'

export type { QualityTier }

export interface TierSpec {
  /** Renderer pixel-ratio cap. */
  pixelRatio: number
  /** The one shadow map's resolution. */
  shadowMapSize: number
  /** Post chain: SMAA is always on; these are the extras. */
  bloom: boolean
  ambientOcclusion: boolean
  /** Full-resolution N8AO — the benchmark's setting. STUDIO only. */
  aoFullRes: boolean
  /** Film grain — benchmark-chain parity, HIGH and above. */
  grain: boolean
  /** Subtle depth of field while inspecting an object. STUDIO only. */
  dof: boolean
  /** Fraction of authored environment instances actually drawn. */
  instanceScale: number
  /** Texture detail: false strips normal maps (pbr.ts low mode). */
  normalMaps: boolean
  /** Dev-build warning threshold, draw calls per frame. */
  drawCallBudget: number
}

export const TIERS: Record<QualityTier, TierSpec> = {
  low: {
    pixelRatio: 1,
    shadowMapSize: 512,
    bloom: false,
    ambientOcclusion: false,
    aoFullRes: false,
    grain: false,
    dof: false,
    instanceScale: 0.5,
    normalMaps: false,
    drawCallBudget: 150,
  },
  medium: {
    pixelRatio: 1.5,
    shadowMapSize: 1024,
    bloom: true,
    ambientOcclusion: false,
    aoFullRes: false,
    grain: false,
    dof: false,
    instanceScale: 1,
    normalMaps: true,
    drawCallBudget: 300,
  },
  high: {
    pixelRatio: 1.5,
    shadowMapSize: 1024,
    bloom: true,
    ambientOcclusion: true,
    aoFullRes: false,
    grain: true,
    dof: false,
    instanceScale: 1,
    normalMaps: true,
    drawCallBudget: 500,
  },
  studio: {
    pixelRatio: 2,
    shadowMapSize: 2048,
    bloom: true,
    ambientOcclusion: true,
    aoFullRes: true,
    grain: true,
    dof: true,
    instanceScale: 1,
    normalMaps: true,
    drawCallBudget: 1200,
  },
}

const ORDER: QualityTier[] = ['low', 'medium', 'high', 'studio']

export const stepDown = (tier: QualityTier): QualityTier =>
  ORDER[Math.max(0, ORDER.indexOf(tier) - 1)]

export const stepUp = (tier: QualityTier, ceiling: QualityTier): QualityTier =>
  ORDER[Math.min(ORDER.indexOf(ceiling), ORDER.indexOf(tier) + 1)]

/**
 * What tier does this machine deserve? Decided from the unmasked renderer
 * string and reported memory — pessimistic on ambiguity, because a tier too
 * high stutters through a lesson while a tier too low merely looks plainer.
 */
export function detectTier(rendererString: string, deviceMemoryGb?: number): QualityTier {
  const gpu = rendererString.toLowerCase()

  // Software rasterisers cannot hold 60fps at any tier's cost.
  if (/swiftshader|llvmpipe|software|microsoft basic/.test(gpu)) return 'low'

  let tier: QualityTier
  if (/geforce|rtx|gtx|radeon(?! r[2-5] )|apple m|arc(?:\s|™)|quadro/.test(gpu)) {
    tier = 'high'
  } else if (/iris xe|iris plus|iris pro/.test(gpu)) {
    tier = 'medium'
  } else if (/intel|uhd|hd graphics|mali|adreno|videocore/.test(gpu)) {
    tier = 'low'
  } else {
    // Unknown hardware: middle of the road, and the live guard corrects.
    tier = 'medium'
  }

  // 4GB machines swap long before the GPU is the problem.
  if (deviceMemoryGb !== undefined && deviceMemoryGb <= 4 && tier !== 'low') {
    tier = 'low'
  }
  return tier
}
