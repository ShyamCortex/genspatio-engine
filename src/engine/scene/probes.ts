/**
 * Per-standpoint reflection probes — the PURE half.
 *
 * Policy and validation only. The capture itself (cube render + PMREM) is
 * WebGL work and lives in StationProbes.tsx; keeping the decisions here means
 * the tier gating and config checks run in plain Node with everything else.
 */

import type { QualityTier, StationConfig, StationProbe } from '../types/module'

export const PROBE_RESOLUTION_DEFAULT = 128
export const PROBE_MIN_TIER_DEFAULT: QualityTier = 'medium'
export const PROBE_RESOLUTION_MIN = 32
export const PROBE_RESOLUTION_MAX = 512

const TIER_ORDER: QualityTier[] = ['low', 'medium', 'high', 'studio']

/**
 * Captures cost a six-face render and ~130KB of GPU memory each; LITE keeps
 * the single global environment instead.
 */
export const probeRunsAtTier = (probe: StationProbe, tier: QualityTier): boolean =>
  TIER_ORDER.indexOf(tier) >= TIER_ORDER.indexOf(probe.minTier ?? PROBE_MIN_TIER_DEFAULT)

const isPowerOfTwo = (v: number): boolean => Number.isInteger(v) && v > 0 && (v & (v - 1)) === 0

export function validateProbes(stations: StationConfig[] | undefined): string[] {
  const problems: string[] = []
  for (const station of stations ?? []) {
    const resolution = station.probe?.resolution
    if (resolution === undefined) continue
    if (!isPowerOfTwo(resolution)) {
      problems.push(`station ${station.id} probe resolution ${resolution} is not a power of two`)
    } else if (resolution < PROBE_RESOLUTION_MIN || resolution > PROBE_RESOLUTION_MAX) {
      problems.push(
        `station ${station.id} probe resolution ${resolution} outside ${PROBE_RESOLUTION_MIN}..${PROBE_RESOLUTION_MAX}`,
      )
    }
  }
  return problems
}
