/**
 * What this hall sounds like — PURE DATA over vendored, synthesised oggs.
 *
 * Three layers, quietest to loudest in importance:
 *   beds    — the hall's air (2D), the fan and conveyor (positional), and
 *             the fire itself, whose gain IS fireIntensity: the trainee
 *             hears the hazard grow the way the machine reasons about it;
 *   events  — accepted actions get their physical sound, positioned at the
 *             point that was touched;
 *   travel  — footsteps for exactly as long as each station flight lasts.
 *
 * Everything else (clicks, refusals, step chimes, violation alarms) stays on
 * the engine's synth tones.
 */

import type { AudioConfig } from '@engine/types/module'
import { flag } from '@engine/types/world'
import { PT, W } from './ids'

import ambienceHall from '@assets/audio/ambience-hall.ogg'
import ventFan from '@assets/audio/vent-fan.ogg'
import conveyor from '@assets/audio/conveyor.ogg'
import fireCrackle from '@assets/audio/fire-crackle.ogg'
import dischargeHiss from '@assets/audio/discharge-hiss.ogg'
import clank from '@assets/audio/clank.ogg'
import latchHeavy from '@assets/audio/latch-heavy.ogg'
import pinPull from '@assets/audio/pin-pull.ogg'
import footsteps from '@assets/audio/footsteps.ogg'
import alarmBell from '@assets/audio/alarm-bell.ogg'

export const AUDIO: AudioConfig = {
  ambient: [
    { id: 'hall', src: ambienceHall, volume: 0.3 },
    { id: 'vent', src: ventFan, volume: 0.5, position: [-10, 6.4, -2.7], refDistance: 5 },
    { id: 'conveyor', src: conveyor, volume: 0.45, position: [-6.5, 0.9, 12], refDistance: 3.5 },
    {
      id: 'fire',
      src: fireCrackle,
      volume: 1,
      position: [-2.2, 0.8, -2.6],
      refDistance: 4,
      when: (world) => !flag(world, W.fireOut),
      // Full crackle by the time the fire nears the beyond-incipient flip.
      gainFromWorldKey: { key: W.fireIntensity, max: 70 },
    },
    {
      id: 'discharge',
      src: dischargeHiss,
      volume: 0.6,
      when: (world) => flag(world, W.discharging),
    },
  ],

  events: {
    onPoint: {
      [PT.callPoint]: { src: alarmBell, volume: 0.75 },
      [PT.mainSwitch]: { src: latchHeavy, volume: 0.8 },
      [PT.pullPin]: { src: pinPull, volume: 0.7 },
      [PT.pickWater]: { src: clank, volume: 0.7 },
      [PT.pickFoam]: { src: clank, volume: 0.7 },
      [PT.pickCo2]: { src: clank, volume: 0.7 },
      [PT.pickPowder]: { src: clank, volume: 0.7 },
    },
    travel: { src: footsteps, volume: 0.55 },
  },
}
