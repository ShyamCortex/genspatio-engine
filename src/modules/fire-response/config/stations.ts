/**
 * Where the trainee can stand, and which moves connect. Standpoints, not
 * orbit pivots: the camera is a person at eye height who can turn their head
 * within limits and lean a little — the wall-facing stations clamp yaw so
 * nobody ends up nose-to-plaster with no idea where the room went.
 *
 * The farSide station exists to be wrong: it is past the fire, so standing
 * there puts the fire between you and the exit — reachable on purpose,
 * because the escape-route lesson needs somewhere to go wrong.
 */

import type { NavGraph, StationConfig } from '@engine/types/module'
import { PT, STN, T } from './ids'

export const STATIONS: StationConfig[] = [
  {
    id: STN.bench,
    position: [-1.6, 0, 0.9],
    defaultLookAt: [-2.2, 1.1, -2.7],
    labelKey: `${T}.stn.bench`,
    floorPoint: [-1.6, 0, 0.9],
    arrivalPointId: PT.atBench,
    dollyRange: [-0.3, 0.9],
  },
  {
    id: STN.rack,
    position: [2.5, 0, -0.9],
    defaultLookAt: [2.6, 1.2, -2.85],
    labelKey: `${T}.stn.rack`,
    floorPoint: [2.5, 0, -0.9],
    arrivalPointId: PT.atRack,
    // Facing the rack on the back wall: turn far enough to see the room and
    // the exit, never far enough to stare into plaster ten centimetres away.
    yawLimits: [-1.9, 1.9],
    dollyRange: [-0.3, 0.9],
  },
  {
    id: STN.attack,
    position: [-0.4, 0, 0.2],
    defaultLookAt: [-2.2, 0.7, -2.7],
    labelKey: `${T}.stn.attack`,
    floorPoint: [-0.4, 0, 0.2],
    arrivalPointId: PT.atAttack,
    // The full turn stays available — checking the exit behind you is the
    // whole point of this standpoint.
    pitchLimits: [-0.75, 0.5],
  },
  {
    id: STN.exit,
    position: [3.1, 0, 1.9],
    defaultLookAt: [3.6, 1.05, 2.4],
    labelKey: `${T}.stn.exit`,
    floorPoint: [3.1, 0, 1.9],
    arrivalPointId: PT.atExit,
    yawLimits: [-2.2, 2.2],
    dollyRange: [-0.3, 0.4],
  },
  {
    id: STN.farSide,
    position: [-3.2, 0, -0.9],
    defaultLookAt: [-2.2, 1.0, -2.7],
    labelKey: `${T}.stn.farSide`,
    floorPoint: [-3.2, 0, -0.9],
    arrivalPointId: PT.atFarSide,
    dollyRange: [-0.2, 0.4],
  },
]

export const NAV_GRAPH: NavGraph = {
  [STN.bench]: [STN.rack, STN.attack, STN.farSide],
  [STN.rack]: [STN.bench, STN.attack, STN.exit],
  [STN.attack]: [STN.bench, STN.rack, STN.exit, STN.farSide],
  [STN.exit]: [STN.rack, STN.attack],
  [STN.farSide]: [STN.bench, STN.attack],
}

/**
 * The camera lives in the WORK BAY (engine pads by 0.4m) — the hall beyond
 * is backdrop, not play space. There is no left wall any more; the bounds
 * alone hold that edge, with the safety railing marking it visually.
 */
export const SCENE_BOUNDS = {
  min: [-3.75, 0.1, -3.0] as [number, number, number],
  max: [3.75, 3.1, 3.5] as [number, number, number],
}

export const COLLIDERS = [
  // Back and right hall walls — full height, thicker than they render.
  { min: [-28.5, 0, -3.5] as [number, number, number], max: [4.6, 9.4, -2.94] as [number, number, number] },
  { min: [3.72, 0, -3.6] as [number, number, number], max: [4.2, 9.4, 20.5] as [number, number, number] },
  // The workbench block: leaning over it is fine, through it is not.
  { min: [-3.45, 0, -3.0] as [number, number, number], max: [-0.95, 1.02, -2.1] as [number, number, number] },
]
