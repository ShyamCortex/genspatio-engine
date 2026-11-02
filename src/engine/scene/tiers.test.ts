/**
 * Tier selection is a table of judgement calls — these tests pin the calls
 * so a refactor cannot quietly promote a 4GB Celeron to HIGH.
 */

import { describe, expect, it } from 'vitest'
import { TIERS, detectTier, stepDown, stepUp } from './tiers'

describe('detectTier', () => {
  it('sends software rasterisers to LOW whatever else they claim', () => {
    expect(detectTier('Google SwiftShader')).toBe('low')
    expect(detectTier('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device))')).toBe('low')
    expect(detectTier('llvmpipe (LLVM 15.0.7, 256 bits)')).toBe('low')
    expect(detectTier('Microsoft Basic Render Driver')).toBe('low')
  })

  it('sends plain Intel integrated to LOW — that is the target machine', () => {
    expect(detectTier('ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11)')).toBe('low')
    expect(detectTier('Intel(R) HD Graphics 520')).toBe('low')
  })

  it('sends capable integrated to MEDIUM', () => {
    expect(detectTier('ANGLE (Intel, Intel(R) Iris Xe Graphics Direct3D11)')).toBe('medium')
  })

  it('sends discrete and Apple silicon to HIGH', () => {
    expect(detectTier('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11)')).toBe('high')
    expect(detectTier('AMD Radeon RX 6600')).toBe('high')
    expect(detectTier('Apple M2')).toBe('high')
  })

  it('defaults unknown hardware to MEDIUM and lets the live guard correct', () => {
    expect(detectTier('Mystery GPU 9000')).toBe('medium')
    expect(detectTier('')).toBe('medium')
  })

  it('caps 4GB machines at LOW regardless of GPU', () => {
    expect(detectTier('NVIDIA GeForce GTX 1650', 4)).toBe('low')
    expect(detectTier('Apple M1', 8)).toBe('high')
  })
})

describe('tier stepping', () => {
  it('steps down towards LOW and never past it', () => {
    expect(stepDown('high')).toBe('medium')
    expect(stepDown('medium')).toBe('low')
    expect(stepDown('low')).toBe('low')
  })

  it('steps up but never past the detected ceiling', () => {
    expect(stepUp('low', 'high')).toBe('medium')
    expect(stepUp('medium', 'medium')).toBe('medium')
    expect(stepUp('low', 'low')).toBe('low')
  })
})

describe('tier specs', () => {
  it('holds the brief: LOW is SMAA-only with a half-res shadow map', () => {
    expect(TIERS.low.bloom).toBe(false)
    expect(TIERS.low.ambientOcclusion).toBe(false)
    expect(TIERS.low.shadowMapSize).toBe(512)
    expect(TIERS.low.instanceScale).toBeLessThan(1)
  })

  it('holds the brief: AO is HIGH-tier only, budgets are 150/300/500', () => {
    expect(TIERS.medium.ambientOcclusion).toBe(false)
    expect(TIERS.high.ambientOcclusion).toBe(true)
    expect([TIERS.low, TIERS.medium, TIERS.high].map((t) => t.drawCallBudget)).toEqual([
      150, 300, 500,
    ])
  })
})

// ---------------------------------------------------------------------------
// STUDIO: the licensed ceiling
// ---------------------------------------------------------------------------

import { TIERS as ALL_TIERS, detectTier as detect, stepDown as down, stepUp as up } from './tiers'

describe('the STUDIO tier', () => {
  it('is benchmark parity: dpr 2, 2048 shadows, full-res AO, DOF, 1200 budget', () => {
    const studio = ALL_TIERS.studio
    expect(studio.pixelRatio).toBe(2)
    expect(studio.shadowMapSize).toBe(2048)
    expect(studio.aoFullRes).toBe(true)
    expect(studio.dof).toBe(true)
    expect(studio.grain).toBe(true)
    expect(studio.drawCallBudget).toBe(1200)
    // And nothing below it gets the STUDIO-only extras.
    expect(ALL_TIERS.high.aoFullRes).toBe(false)
    expect(ALL_TIERS.high.dof).toBe(false)
  })

  it('is NEVER detected — the licence gate is the only way up', () => {
    for (const gpu of [
      'NVIDIA GeForce RTX 4090',
      'AMD Radeon RX 7900 XTX',
      'Apple M3 Max',
      'Intel Arc A770',
    ]) {
      expect(detect(gpu, 32)).not.toBe('studio')
    }
  })

  it('steps down to HIGH, and auto-stepping can never climb into it', () => {
    expect(down('studio')).toBe('high')
    // The guard's ceiling is the DETECTED tier, which is at most 'high'.
    expect(up('high', 'high')).toBe('high')
  })
})
