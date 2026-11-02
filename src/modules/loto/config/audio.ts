/**
 * What this bay sounds like — PURE DATA over synthesised, vendored oggs.
 *
 * The soundscape is the FSM, audible:
 *
 *   ENERGISED + RUNNING   plant bed + contactor hum at the panel + motor hum
 *                         at the motor, pitch and volume riding its speed;
 *   STOP pressed          the motor's note FALLS over ~3s — never cut. The
 *                         contactor hum stays: stopped is not isolated, and
 *                         the ear learns it before the eye does;
 *   ISOLATOR opened       the hum stops with the supply — the room gets
 *                         audibly quieter;
 *   TEST FOR DEAD         beeps on the proving unit (the live reference),
 *                         a dry contact tick on the dead panel — the
 *                         SILENCE is the reading;
 *   CONSEQUENCES          the arc's crack, and the coworker's door-steps-
 *                         contactor sequence with the motor bed spinning
 *                         back up under it.
 *
 * Everything else (clicks, refusals, chimes) stays on the engine synth.
 */

import type { AudioConfig } from '@engine/types/module'
import { flag } from '@engine/types/world'
import { PT, RULE, W } from './ids'

import ambienceHall from '@assets/audio/ambience-hall.ogg'
import distantClatter from '@assets/audio/distant-clatter.ogg'
import motorHum from '@assets/audio/motor-hum.ogg'
import mainsHum from '@assets/audio/mains-hum.ogg'
import buttonClunk from '@assets/audio/button-clunk.ogg'
import latchHeavy from '@assets/audio/latch-heavy.ogg'
import clank from '@assets/audio/clank.ogg'
import pinPull from '@assets/audio/pin-pull.ogg'
import testerBeep from '@assets/audio/tester-beep.ogg'
import contactTick from '@assets/audio/contact-tick.ogg'
import arcCrack from '@assets/audio/arc-crack.ogg'
import reenergise from '@assets/audio/reenergise.ogg'
import footsteps from '@assets/audio/footsteps.ogg'

export const AUDIO: AudioConfig = {
  ambient: [
    // The plant beyond the partition, always there.
    { id: 'plant', src: ambienceHall, volume: 0.26 },
    // And every so often, somewhere in it, somebody drops something.
    { id: 'plant-clatter', src: distantClatter, volume: 0.18 },
    {
      // Contactor/mains hum at the panel: the sound of a LIVE supply. Note
      // what it does NOT key on — motorRunning. Stopped is not isolated.
      id: 'contactor-hum',
      src: mainsHum,
      volume: 0.4,
      position: [-2.0, 1.55, -2.88],
      refDistance: 2.2,
      when: (world) => flag(world, W.energized),
      ramp: { up: 0.6, down: 0.4 },
    },
    {
      // The motor: pitch AND volume ride its ~3s coast-down and restart.
      id: 'motor-hum',
      src: motorHum,
      volume: 0.62,
      position: [1.6, 0.55, -1.2],
      refDistance: 3,
      when: (world) => flag(world, W.motorRunning),
      ramp: { up: 1.4, down: 3.0, pitch: true },
    },
  ],

  events: {
    onPoint: {
      [PT.notice]: { src: pinPull, volume: 0.4 },
      [PT.stopButton]: { src: buttonClunk, volume: 0.8 },
      [PT.startButton]: { src: buttonClunk, volume: 0.8 },
      // The isolator's throw and reclose: a heavy two-stage latch.
      [PT.isolatorHandle]: { src: latchHeavy, volume: 0.85 },
      [PT.haspTarget]: { src: clank, volume: 0.6 },
      [PT.padlockTarget]: { src: clank, volume: 0.5 },
      [PT.tagTarget]: { src: pinPull, volume: 0.55 },
      [PT.testerPickup]: { src: clank, volume: 0.35 },
      // The live reference beeps; the dead circuit only ticks.
      [PT.provingTerminals]: { src: testerBeep, volume: 0.7 },
      [PT.panelTerminals]: { src: contactTick, volume: 0.65 },
    },
    onRule: {
      [RULE.liveWork]: { src: arcCrack, volume: 1, atPointId: PT.panelTerminals },
      [RULE.arcFlash]: { src: arcCrack, volume: 1, atPointId: PT.panelTerminals },
      // Door, approaching steps, the contactor slamming home — the motor
      // bed's own spin-up finishes the story as the world flips.
      [RULE.noLockWork]: { src: reenergise, volume: 0.9 },
    },
    // Five stations now: walking between them sounds like walking.
    travel: { src: footsteps, volume: 0.5 },
  },
}
