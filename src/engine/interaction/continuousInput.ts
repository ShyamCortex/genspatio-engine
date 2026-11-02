/**
 * The frame-rate channel between the interaction layer and the tick.
 *
 * Pointer handlers and tool aiming write here every frame; the TickDriver
 * consumes it once per frame and hands it to the pure tick. Plain mutable
 * state like the camera director, and for the same reason: it is read inside
 * useFrame and must never trigger a React render.
 */

import type { TickInputs } from '../machine/tick'

const state = { engaged: false, sweepDelta: 0 }

/** hold: the interaction layer judged the input correct this frame. */
export function setEngaged(engaged: boolean): void {
  state.engaged = engaged
}

/** sweep: arc fraction traversed since the last frame. Accumulates until consumed. */
export function addSweep(delta: number): void {
  state.sweepDelta += delta
}

/** One frame's inputs. Sweep resets on read; engagement persists until told otherwise. */
export function consumeTickInputs(): TickInputs {
  const inputs: TickInputs = { engaged: state.engaged, sweepDelta: state.sweepDelta }
  state.sweepDelta = 0
  return inputs
}

/** New attempt, clean slate. */
export function resetTickInputs(): void {
  state.engaged = false
  state.sweepDelta = 0
}
