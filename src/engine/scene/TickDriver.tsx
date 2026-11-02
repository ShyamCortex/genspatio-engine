/**
 * Drives the pure tick from the render loop. Mounted inside the Canvas only
 * when the module declares hazards or continuous actions — a module that
 * declares neither never even schedules the work.
 */

import { useFrame } from '@react-three/fiber'
import type { ModuleConfig } from '../types/module'
import { resolveFeatures } from '../types/module'
import { sessionState } from '../state/sessionStore'
import { tutorState } from '../tutor/tutorStore'
import { consumeTickInputs } from '../interaction/continuousInput'

/** A backgrounded tab must not deliver one giant catch-up dt. */
const MAX_DT_MS = 100

export function TickDriver({ config }: { config: ModuleConfig }) {
  useFrame((_, delta) => {
    // Time is suspended while the tutor talks: a demonstration is a lesson,
    // not a live emergency, and narration must not lose a race to the hazard.
    if (tutorState().running) return
    sessionState().tickFrame(config, consumeTickInputs(), Math.min(delta * 1000, MAX_DT_MS))
  })
  return null
}

export function moduleNeedsTick(config: ModuleConfig): boolean {
  // Both things the tick exists for — hazard evolution and continuous action
  // progress — are procedure facts. Without a procedure there is nothing for
  // a frame to advance, so the driver is not mounted at all.
  if (!resolveFeatures(config).procedure) return false
  if (config.hazards && config.hazards.length > 0) return true
  return config.procedure.steps.some((step) => step.actions.some((a) => a.continuous))
}
