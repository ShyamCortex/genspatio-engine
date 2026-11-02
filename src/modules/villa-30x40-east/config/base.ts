/**
 * The 30x40 East-Facing Villa — pure config, no React and no THREE, so it can
 * be imported by a test running in plain Node.
 *
 * This module is NOT a procedure. There is no ordered job, nothing to get
 * wrong, no marking and no tutor. It declares that through `features`, and
 * the engine responds by never mounting the step engine, the consequence
 * engine, the narration, the quiz, the score sheet or the mode switch.
 *
 * The house itself is not here: config/architecture.ts declares it, measured
 * off the CAD sheet, and the engine's ArchitectureBuilder emits the geometry.
 * What this file holds is everything the building is not — the camera, the
 * light, the site renderers, the plot label, the audio and the ambient life.
 */

import type { ModuleConfig } from '@engine/types/module'
import { PLOT, PLOT_M } from './plot'
import { ft } from './units'
import { OBJ, STATION } from './ids'
import { VILLA_ARCHITECTURE } from './architecture'
import { VILLA_NAV, VILLA_STATIONS } from './stations'
import { VILLA_ANCHORS } from './placement'
import { CURTAIN_PIVOT, FAN_SWITCH } from './dressing'
import { flag } from '@engine/types/world'

import skyHdri from '@assets/env/syferfontein_1d_clear_puresky_1k.hdr'
import ambienceMorning from '@assets/audio/ambience-morning.ogg'
import ceilingFan from '@assets/audio/ceiling-fan.ogg'
import doorLatch from '@assets/audio/latch-heavy.ogg'

import en from '../locales/en.json'
import te from '../locales/te.json'
import hi from '../locales/hi.json'

/**
 * Standing at the gate, on the road side, looking west into the plot. The
 * gate is on the paved apron, which the plan puts against the NORTH end of the
 * frontage in line with the main door — not on the centre line.
 */
const GATE_FEET: [number, number, number] = [ft(37), 0, ft(5.45)]
const HOUSE_CENTRE: [number, number, number] = [
  (PLOT_M.builtWest + PLOT_M.builtEast) / 2,
  ft(6),
  (PLOT_M.builtNorth + PLOT_M.builtSouth) / 2,
]

export const VILLA_BASE: Omit<ModuleConfig['scene'], 'renderers'> = {
  camera: { position: [GATE_FEET[0], ft(5, 5), GATE_FEET[2]], target: HOUSE_CENTRE, fov: 60 },

  /**
   * MORNING, FROM THE EAST. The whole point of an east-facing plot is that the
   * living room gets the early sun, so the lighting has to be that and not a
   * generic daylight.
   *
   * A clear sunrise sky carries every bit of the ambient — no fill lights, no
   * hemisphere — and one directional sun does the shadows. `skybox` puts the
   * same map behind the scene, which is what stops the east windows looking
   * out at a flat grey and makes the room read as bright rather than lit.
   */
  environmentHdri: skyHdri,
  skybox: true,
  sun: {
    // Low and in the east: about 24 degrees up, a little south of due east,
    // so the light rakes across the front of the house and reaches deep into
    // the living room through the big window.
    position: [ft(96), ft(42), ft(52)],
    intensity: 2.8,
    // Aimed at the house, not the origin, and wide enough to hold both storeys.
    target: [HOUSE_CENTRE[0], ft(8), HOUSE_CENTRE[2]],
    radius: 11,
  },
  // A warm, very light haze so the ground runs out to a horizon rather than
  // ending at a seam. There is nothing beyond the road to hide any more.
  fog: { color: '#CBD8E2', density: 0.0075 },
  /**
   * A little over one. An east-facing house lit by one low sun and a sky is
   * bright at the windows and dim four metres in, which is true and also
   * unsellable — the rooms away from the glass need the extra third of a stop
   * to read as rooms. Phase 5's baked lightmaps are the real answer; this is
   * the honest minimum until they land.
   */
  exposure: 1.3,
  post: { bloom: true, vignette: true },
  objects: [
    {
      id: OBJ.plot,
      renderer: 'plot',
      position: [0, 0, 0],
      // Ground and garden ARE the floor; a blob shadow under them is a lie.
      contactShadow: false,
      cullRadius: 24,
    },
    {
      id: OBJ.dressing,
      renderer: 'dressing',
      position: [0, 0, 0],
      contactShadow: false,
      cullRadius: 24,
    },
  ],
}

export const VILLA_CONFIG: Omit<ModuleConfig, 'scene'> = {
  id: 'villa-30x40-east',
  titleKey: 'mod.villa.title',
  subtitleKey: 'mod.villa.subtitle',
  instituteLineKey: 'mod.villa.institute',

  // A walkthrough, not an assessment. Everything below is switched off at the
  // engine, not hidden in the UI.
  features: {
    briefing: false,
    modes: false,
    procedure: false,
    consequences: false,
    narration: false,
    quiz: false,
    scoring: false,
    /**
     * FREE WALKING, and the exterior orbit it swaps in and out of.
     *
     * The one feature this module turns ON rather than off, and the only one
     * in the block that defaults off. It replaces the standpoint camera
     * entirely: the stations below stop being the only places you may stand
     * and become the bookmarks an agent jumps between while presenting.
     */
    walk: true,
  },

  locales: { en, te, hi },

  /**
   * One touchable thing in the whole house: the living-room fan switch.
   *
   * With `features.procedure` off there is no step engine to judge a click,
   * but a point's `effect` still applies — the world half of a touch, which
   * was always separate from the credit half. So this is a light switch and
   * nothing more.
   */
  points: [
    {
      id: 'fanSwitch',
      objectId: OBJ.dressing,
      offset: [ft(FAN_SWITCH[0]), ft(FAN_SWITCH[1]), ft(FAN_SWITCH[2])],
      labelKey: 'mod.villa.point.fanSwitch',
      kind: 'button',
      radius: 0.16,
      effect: (world) => ({ fanOn: !flag(world, 'fanOn') }),
    },
  ],

  // Required by the contract and deliberately empty: with features.procedure
  // off, nothing in the engine reads steps or rules. initialWorld is still
  // the world every renderer sees, and Phase 4's placement state will live in
  // it.
  procedure: { initialWorld: { fanOn: false }, steps: [], rules: [] },

  quiz: [],
  scoring: {
    total: 0,
    procedureWeight: 1,
    quizWeight: 0,
    hintPenalty: 0,
    penaltyBySeverity: { fail: 0, deduct: 0, warn: 0 },
    failEndsAttempt: false,
    failedAttemptScore: 'zero',
    passMark: 0,
  },

  // The gate is where you arrive — outside the house, looking at the front —
  // and every other standpoint is derived from a room. The gate is first, so
  // it is the standpoint an attempt starts at.
  stations: [
    {
      id: STATION.gate,
      level: 'ground',
      position: GATE_FEET,
      defaultLookAt: HOUSE_CENTRE,
      labelKey: 'mod.villa.station.gate',
    },
    ...VILLA_STATIONS,
  ],

  navGraph: {
    ...VILLA_NAV,
    // In through the main door, and back out again.
    [STATION.gate]: ['hall'],
    hall: [...VILLA_NAV.hall, STATION.gate],
  },

  /**
   * The plot, for the compass and the plot card. The compass direction itself
   * comes from architecture.plotNorth; this is the rest of the label.
   */
  site: {
    plotFt: [PLOT.depthFt, PLOT.widthFt],
    roadSide: 'east',
    facingKey: 'mod.villa.facing',
  },

  sceneBounds: {
    min: [0, 0, 0],
    max: [PLOT_M.depth, PLOT_M.storey * 2, PLOT_M.width],
  },

  // The house itself, as data. Walls, openings, slabs, the stair and the room
  // volumes all come from here, and so does every camera collider — no
  // `colliders` array of its own, because hand-listing the boxes a wall
  // already describes is how the two drift apart.
  architecture: VILLA_ARCHITECTURE,

  /**
   * CONFIG-DRIVEN LIFE. Curtains breathe at the open windows, the garden moves
   * in the same air, and the fans turn only when someone switches them on.
   *
   * All of it is transform maths on named meshes — no physics, no simulation,
   * four draw calls already paid for. The `ramp` on the fan is what makes it a
   * fan rather than a switch: it winds up over two seconds and coasts down
   * over four, because a ceiling fan does not stop in a frame.
   */
  /**
   * AUDIO PRESENCE, quietly. A silent house is the last thing that gives a
   * walkthrough away as a rendering, and the fix is not a soundtrack — it is
   * a room that is never completely silent.
   *
   * The morning bed is 2D and fills the whole scene at low gain. The fan is
   * POSITIONAL: it exists at the living room's ceiling, gets louder as you
   * walk under it, and is gated on the same world flag that spins it, with a
   * long fade so it winds up and down with the blades rather than snapping.
   */
  audio: {
    ambient: [
      { id: 'morning', src: ambienceMorning, volume: 0.2 },
      {
        id: 'fan',
        src: ceilingFan,
        volume: 0.34,
        position: [ft(21), ft(9.7), ft(10)],
        refDistance: 2.2,
        when: (world) => flag(world, 'fanOn'),
        ramp: { up: 2, down: 4, pitch: true },
      },
    ],
    /**
     * One door sound for every door. `'*'` is the catch-all, and there is no
     * reason to name each opening when every leaf in the house is the same
     * leaf: a latch, positioned at the door, quiet from two rooms away.
     */
    events: { onDoor: { '*': { src: doorLatch, volume: 0.42 } } },
  },

  ambient: [
    {
      id: 'curtains.east',
      meshId: 'curtains-x',
      type: 'oscillate',
      params: { axis: 'z', amplitudeRad: 0.055, hz: 0.19, noise: 0.65, pivotOffset: CURTAIN_PIVOT },
    },
    {
      id: 'curtains.north',
      meshId: 'curtains-z',
      type: 'oscillate',
      params: { axis: 'x', amplitudeRad: 0.045, hz: 0.16, noise: 0.7, pivotOffset: CURTAIN_PIVOT },
    },
    {
      id: 'garden',
      meshId: 'garden-shrubs',
      type: 'oscillate',
      // Shrubs are stiffer than cloth and move on a longer, noisier period.
      params: { axis: 'x', amplitudeRad: 0.035, hz: 0.11, noise: 0.85 },
      minTier: 'medium',
    },
    {
      id: 'fans',
      meshId: 'ceiling-fans',
      type: 'rotate',
      params: { axis: 'y', radPerSec: 7.2 },
      when: (world) => flag(world, 'fanOn'),
      ramp: { up: 2, down: 4 },
    },
  ],
}

/**
 * Furniture anchors, pure. The renderers that fill them are attached in
 * index.ts, the same split as scene.renderers — so this file stays importable
 * by a test running in plain Node.
 */
export const VILLA_PLACEMENT_ANCHORS = VILLA_ANCHORS
