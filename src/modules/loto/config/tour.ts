/**
 * The LOTO tour — the module's old hard-coded tutorial, as config.tour data.
 *
 * The shots are derived from the procedure rather than authored one by one,
 * which is exactly what the old tutor loop did: establish wide, then for each
 * step frame its first action and announce it, then frame and perform every
 * action in order, then close wide. Deriving keeps the tour in lockstep with
 * the procedure — a step added to STEPS is a step added to the tour.
 */

import type { ModuleConfig, TourShot } from '@engine/types/module'
import { findPoint } from '@engine/types/module'
import { establishingShot, shotFor } from '@engine/tutor/framing'

const STEP_GAP_MS = 840 // the old between-actions beat plus the between-steps pause

export function buildTour(config: ModuleConfig): TourShot[] {
  const shots: TourShot[] = []
  const establishing = establishingShot(config)

  shots.push({
    id: 'intro',
    cameraTo: establishing,
    narration: [{ key: 'tutor.intro', params: { title: { key: config.titleKey } } }],
  })

  config.procedure.steps.forEach((step, index) => {
    const firstPoint = step.actions[0] ? findPoint(config, step.actions[0].pointId) : undefined
    const opening = firstPoint ? shotFor(config, firstPoint) : null

    // Frame the step before announcing it, so the class is already looking at
    // the right thing when the sentence starts.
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

    step.actions.forEach((action, actionIndex) => {
      const point = findPoint(config, action.pointId)
      const shot = point ? shotFor(config, point) : null
      const last = actionIndex === step.actions.length - 1

      shots.push({
        id: `action-${action.id}`,
        stepIndex: index,
        ...(shot ? { cameraTo: shot } : {}),
        narration: [{ key: action.labelKey }],
        ghostAction: action.pointId,
        // A short pause between steps so it does not run together on a projector.
        ...(last ? { holdMs: STEP_GAP_MS } : {}),
      })
    })
  })

  shots.push({ id: 'outro', cameraTo: establishing, narration: [{ key: 'tutor.outro' }] })

  return shots
}
