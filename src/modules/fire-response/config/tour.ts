/**
 * The fire tour — Learn mode as data.
 *
 * Same derived shape as LOTO's (announce a step framed on its first action,
 * then frame and perform each action), with two module flavours:
 *
 *  - wall-mounted and held things get hand-authored shots, because the
 *    derived "stand off +Z" framing only suits the back wall;
 *  - before the extinguisher is taken, the tour walks the rack — all four
 *    cylinders called out by band, wrong ones included, because the choice
 *    is the lesson.
 *
 * While the tour runs the engine suspends the tick, so the fire holds still
 * for the demonstration: the tour teaches the actions, not the race.
 */

import type { ModuleConfig, TourShot } from '@engine/types/module'
import { findPoint } from '@engine/types/module'
import type { Vec3 } from '@engine/types/world'
import { establishingShot, shotFor } from '@engine/tutor/framing'
import { STATIONS } from './stations'
import { OBJ, PT, STN, T } from './ids'

interface Pose {
  position: Vec3
  target: Vec3
}

const stationPose = (id: string): Pose => {
  const station = STATIONS.find((s) => s.id === id)!
  const [x, y, z] = station.position
  return { position: [x, y + (station.eyeHeight ?? 1.65), z], target: station.defaultLookAt }
}

/** Where the derived +Z standoff cannot frame it, say where the camera goes. */
const SHOT_OVERRIDES: Record<string, Pose> = {
  // The alarm unit lives on the right wall; approach it along the wall.
  [PT.callPoint]: { position: [2.2, 1.5, 1.9], target: [3.5, 1.35, 1.45] },
  [PT.shout]: { position: [2.2, 1.7, 1.9], target: [3.5, 1.9, 1.45] },
  // Movement beats look from the station being walked to.
  [PT.atAttack]: stationPose(STN.attack),
  [PT.atExit]: stationPose(STN.exit),
  // The held cylinder sits by the attack mark, not on a wall.
  [PT.pullPin]: { position: [0.15, 1.4, 0.55], target: [-0.85, 1.2, -0.5] },
  [PT.squeeze]: { position: [0.15, 1.4, 0.55], target: [-0.85, 1.05, -0.5] },
  // PASS is watched over the shoulder, from behind the safe-distance mark.
  [PT.aimBase]: { position: [0.1, 1.7, 0.7], target: [-2.2, 0.6, -2.45] },
  [PT.sweepArc]: { position: [0.1, 1.7, 0.7], target: [-2.2, 0.6, -2.45] },
}

const STEP_GAP_MS = 840

/** The rack walkthrough: every band named, wrong ones included. */
const RACK_CALLOUTS: Array<{ mesh: string; key: string }> = [
  { mesh: OBJ.extWater, key: `${T}.tour.water` },
  { mesh: OBJ.extFoam, key: `${T}.tour.foam` },
  { mesh: OBJ.extCo2, key: `${T}.tour.co2` },
  { mesh: OBJ.extPowder, key: `${T}.tour.powder` },
]

function shotForPoint(config: ModuleConfig, pointId: string): Pose | null {
  const override = SHOT_OVERRIDES[pointId]
  if (override) return override
  const point = findPoint(config, pointId)
  return point ? shotFor(config, point) : null
}

export function buildTour(config: ModuleConfig): TourShot[] {
  const shots: TourShot[] = []
  const establishing = establishingShot(config)

  shots.push({
    id: 'intro',
    cameraTo: establishing,
    narration: [{ key: 'tutor.intro', params: { title: { key: config.titleKey } } }],
  })

  config.procedure.steps.forEach((step, index) => {
    const opening = step.actions[0] ? shotForPoint(config, step.actions[0].pointId) : null

    shots.push({
      id: `step-${step.id}`,
      stepIndex: index,
      ...(opening ? { cameraTo: opening } : {}),
      narration: [
        {
          key: 'tutor.step',
          params: { index: index + 1, title: { key: step.titleKey, stripLeadingNumber: true } },
        },
        { key: step.instructionKey },
      ],
    })

    for (const [actionIndex, action] of step.actions.entries()) {
      // The selection lesson: walk the rack before anything is taken.
      if (action.id === 'a-take') {
        for (const callout of RACK_CALLOUTS) {
          shots.push({
            id: `callout-${callout.mesh}`,
            stepIndex: index,
            focusMeshId: callout.mesh,
            highlight: 'outline',
            narration: [{ key: callout.key }],
          })
        }
      }

      const shot = shotForPoint(config, action.pointId)
      shots.push({
        id: `action-${action.id}`,
        stepIndex: index,
        ...(shot ? { cameraTo: shot } : {}),
        narration: [{ key: action.labelKey }],
        ghostAction: action.pointId,
        ...(actionIndex === step.actions.length - 1 ? { holdMs: STEP_GAP_MS } : {}),
      })
    }
  })

  shots.push({ id: 'outro', cameraTo: establishing, narration: [{ key: 'tutor.outro' }] })

  return shots
}
