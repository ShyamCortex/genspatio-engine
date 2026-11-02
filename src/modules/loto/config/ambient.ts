/**
 * LOTO's FSM-bound ambient life — PURE DATA.
 *
 * Every element here is a readout of the machine's energy state, gated by
 * `when` on EXISTING world flags and eased by `ramp` — no state machine of
 * its own, exactly as the brief demands. All of it is minTier 'low': in
 * LITE, these ARE the lesson (a belt that stops, a tag that hangs and sways)
 * and they cost microseconds.
 *
 * The one visual the ambient system does NOT own is the motor's spin — the
 * shaft eases in its own renderer, because its coast-down couples to the
 * belt and pulley in module geometry the config cannot see.
 */

import type { AmbientElement } from '@engine/types/module'
import { flag } from '@engine/types/world'
import { W } from './ids'

export const AMBIENT: AmbientElement[] = [
  {
    // The belt face travels while the motor drives it, and coasts to rest
    // over the same three seconds the pulleys do.
    id: 'belt-travel',
    meshId: 'loto-belt',
    type: 'scroll',
    minTier: 'low',
    when: (world) => flag(world, W.motorRunning),
    ramp: { up: 1.2, down: 3.0 },
    params: { u: 0.9, pattern: 'treads' },
  },
  {
    // A running machine is never perfectly still: a hair of vertical
    // vibration on the whole motor, plinth included.
    id: 'motor-vibration',
    meshId: 'loto-motor',
    type: 'jitter',
    minTier: 'low',
    when: (world) => flag(world, W.motorRunning),
    ramp: { up: 0.8, down: 2.5 },
    params: { axis: 'y', amplitude: 0.0012, hz: 24 },
  },
  {
    // The ammeter needle flutters around its deflection under load. The
    // deflection itself is the renderer's; this is only the tremble.
    id: 'ammeter-flutter',
    meshId: 'loto-ammeter-needle',
    type: 'oscillate',
    minTier: 'low',
    when: (world) => flag(world, W.motorRunning),
    ramp: { up: 1.2, down: 1.8 },
    params: { axis: 'z', amplitudeRad: 0.045, hz: 6, noise: 0.8 },
  },
  {
    // The fitted danger tag hangs on its lanyard and answers the room's air.
    id: 'tag-sway',
    meshId: 'loto-tag',
    type: 'oscillate',
    minTier: 'low',
    when: (world) => flag(world, W.tagged),
    ramp: { up: 2.0, down: 0.5 },
    params: { axis: 'z', amplitudeRad: 0.07, hz: 0.45, noise: 0.6, pivotOffset: [0, 0.19, 0] },
  },

  // ---- Part D: background life. Not FSM-gated — the plant does not care
  // what this bay is doing. Mid/far ground, quiet by design: nothing here
  // may pull the eye during a step. ----------------------------------------
  {
    // The wall exhaust fan, always turning. Cheap enough for LITE, and with
    // the flickering tube it is what keeps the LOW-tier room alive.
    id: 'exhaust-fan',
    meshId: 'loto-exhaust-fan',
    type: 'rotate',
    minTier: 'low',
    params: { axis: 'z', radPerSec: 2.1 },
  },
  {
    // The one bad tube over the plant floor.
    id: 'bad-tube',
    meshId: 'loto-bad-tube',
    type: 'flicker',
    minTier: 'low',
    params: { min: 0.12, max: 1, dropoutRatio: 0.14 },
  },
  {
    // The distant conveyor's belt face, forever travelling.
    id: 'plant-conveyor',
    meshId: 'plant-conveyor-belt',
    type: 'scroll',
    minTier: 'medium',
    params: { v: 0.4, pattern: 'treads' },
  },
  {
    // Dust hanging in the two rooflight shafts.
    id: 'dust-bay',
    type: 'particles',
    minTier: 'medium',
    params: { kind: 'dust', position: [0.1, 2.2, -0.1], area: [1.2, 2.0, 0.9], count: 55 },
  },
  {
    id: 'dust-plant',
    type: 'particles',
    minTier: 'medium',
    params: { kind: 'dust', position: [8.1, 2.2, 0.9], area: [1.2, 2.0, 0.8], count: 40 },
  },
]
