/**
 * What a walk between two standpoints actually looks like — PURE.
 *
 * On one storey it is what it always was: one flight, straight to the next
 * standpoint's eye. Between storeys it is not, and a straight line there goes
 * through the slab. So a cross-level leg is expanded into one sub-flight per
 * stair segment, at eye height above the treads, and the camera climbs the
 * stair the way a person does — rising with each flight, level across the half
 * landing, turning at the turn.
 *
 * Pure so the whole thing is a test rather than something to be checked by
 * watching it: no THREE, no timers, no store.
 */

import type { ModuleConfig, StationConfig } from '../types/module'
import type { Vec3 } from '../types/world'
import { EYE_HEIGHT_DEFAULT, eyePosition } from '../camera/standpoint'
import { stairPathBetween } from '../architecture/derive'

export interface TravelStep {
  /** Where the eye goes. */
  position: Vec3
  /** What it looks at on the way. */
  lookAt: Vec3
  durationMs: number
  /** True while climbing: the camera is on the stair, not at a standpoint. */
  onStair: boolean
}

const lengthOf = (a: Vec3, b: Vec3): number => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])

/** However much longer the real path is, a leg never takes more than this much longer. */
const MAX_PATH_STRETCH = 3

/**
 * The sub-flights for one leg of a route.
 *
 * `totalMs` is the leg's authored travel time, shared out across the stair by
 * distance rather than split evenly — the half landing is a stride and a
 * flight is nine steps, and giving them equal time makes the landing crawl.
 */
export function travelSteps(
  config: ModuleConfig,
  from: StationConfig,
  to: StationConfig,
  totalMs: number,
): TravelStep[] {
  const destination: TravelStep = {
    position: eyePosition(to),
    lookAt: to.defaultLookAt,
    durationMs: totalMs,
    onStair: false,
  }

  if (!from.level || !to.level || from.level === to.level) return [destination]

  const path = stairPathBetween(config, from.level, to.level)
  if (!path || path.length < 2) return [destination]

  // Eye height above the treads, taken from the standpoint being left so a
  // module with an unusual eye height climbs at its own height.
  const eye = from.eyeHeight ?? EYE_HEIGHT_DEFAULT
  const onStairEyes: Vec3[] = path.map((p) => [p[0], p[1] + eye, p[2]])

  // The whole walk: current standpoint → up the flights → destination. The
  // first leg is measured from where the feet ACTUALLY are, not treated as
  // free — crossing the hall to the bottom step is part of the walk, and
  // giving it no time makes the camera lurch at the stair.
  const waypoints: Vec3[] = [...onStairEyes, eyePosition(to)]
  const start = eyePosition(from)
  const legLengths = waypoints.map((p, i) => lengthOf(i === 0 ? start : waypoints[i - 1], p))
  const pathLength = legLengths.reduce((a, b) => a + b, 0) || 1

  // A staircase is roughly twice the travel of the straight line through the
  // slab, and walking it in the time a flat leg takes reads as being winched.
  // So the leg's authored time buys a SPEED, and the longer path costs more of
  // it. Capped, so a strange config cannot produce a half-minute climb.
  const direct = Math.max(0.1, lengthOf(start, waypoints[waypoints.length - 1]))
  const scaled = totalMs * Math.min(MAX_PATH_STRETCH, Math.max(1, pathLength / direct))

  return waypoints.map((position, i) => ({
    position,
    // Look one waypoint ahead while climbing — you watch where the stair is
    // going, not your feet. The last step looks where the standpoint looks.
    lookAt: i < waypoints.length - 1 ? waypoints[i + 1] : to.defaultLookAt,
    durationMs: Math.max(120, (scaled * legLengths[i]) / pathLength),
    onStair: i < onStairEyes.length,
  }))
}
