/**
 * The quality guard.
 *
 * Three duties, one component:
 *   1. At load, ask the GPU what it is (unmasked renderer string + reported
 *      memory) and pick the starting tier — pessimistic on ambiguity.
 *   2. Apply whatever tier is in force: pixel ratio, shadow toggle, normal
 *      maps. Manual choices apply the same way; they just never get stepped.
 *   3. In auto mode, watch real frame times: a struggling machine steps DOWN
 *      one tier at a time; a sustained recovery steps back UP, never past
 *      what detection said the machine deserved.
 *
 * A dev build also audits draw calls each window against the tier's budget —
 * a scene author learns they blew the LOW budget from the console, not from
 * a training officer's complaint.
 */

import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { useAppStore } from '../state/appStore'
import { setSurfaceQuality } from './pbr'
import { rendererBackend } from './backend'
import { TIERS, detectTier, stepDown, stepUp } from './tiers'

export function QualityGuard() {
  const gl = useThree((s) => s.gl)
  const quality = useAppStore((s) => s.quality)

  const samples = useRef<number[]>([])
  const lastCheck = useRef(0)
  const goodStreak = useRef(0)
  const warnedTier = useRef<string | null>(null)

  // ---- 1. Detection, once ---------------------------------------------------
  useEffect(() => {
    const { device, api } = rendererBackend(gl)
    const memory = (navigator as { deviceMemory?: number }).deviceMemory
    useAppStore.getState().setDetectedTier(detectTier(device || api, memory))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl])

  // ---- 2. Apply the tier in force ------------------------------------------
  useEffect(() => {
    const spec = TIERS[quality]
    gl.setPixelRatio(Math.min(window.devicePixelRatio, spec.pixelRatio))
    gl.shadowMap.enabled = quality !== 'low'
    setSurfaceQuality(spec.normalMaps ? 'high' : 'low')
    warnedTier.current = null
  }, [gl, quality])

  // ---- 3. Watch the real frame times ---------------------------------------
  useFrame((_, delta) => {
    samples.current.push(delta)
    if (samples.current.length > 120) samples.current.shift()

    const now = performance.now()
    if (now - lastCheck.current < 2000) return
    lastCheck.current = now
    if (samples.current.length < 30) return

    const mean = samples.current.reduce((a, b) => a + b, 0) / samples.current.length
    const fps = 1 / mean
    samples.current = []

    const state = useAppStore.getState()

    // Draw-call audit, dev only, once per tier occupancy.
    if (import.meta.env.DEV && warnedTier.current !== state.quality) {
      const calls = gl.info.render.calls
      const budget = TIERS[state.quality].drawCallBudget
      if (calls > budget) {
        console.warn(
          `[quality] ${calls} draw calls exceeds the ${state.quality.toUpperCase()} budget of ${budget}`,
        )
        warnedTier.current = state.quality
      }
    }

    if (state.qualityMode !== 'auto') return

    if (fps < 30) {
      goodStreak.current = 0
      const lower = stepDown(state.quality)
      if (lower !== state.quality) state.setQuality(lower)
      if (!state.reducedMotion) state.setReducedMotion(true)
    } else if (fps < 45) {
      goodStreak.current = 0
      if (!state.reducedMotion) state.setReducedMotion(true)
    } else {
      goodStreak.current++
      // Three consecutive healthy windows before restoring anything.
      if (goodStreak.current >= 3) {
        if (state.reducedMotion) state.setReducedMotion(false)
        const higher = stepUp(state.quality, state.detectedTier)
        if (higher !== state.quality) {
          state.setQuality(higher)
          goodStreak.current = 0
        }
      }
    }
  })

  return null
}
