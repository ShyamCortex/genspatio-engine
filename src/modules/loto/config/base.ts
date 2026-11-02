/**
 * The module config, minus the 3D renderers.
 *
 * Split out so the procedure tests can import the real training content while
 * running in plain Node — pulling in a renderer would drag React and THREE into
 * a test that only cares about whether skipping the padlock kills you.
 * `index.ts` re-exports this with the renderers attached.
 */

import type { ModuleConfig } from '@engine/types/module'
import { CAMERA, OBJECTS } from './objects'
import { POINTS } from './points'
import { INITIAL_WORLD, STEPS } from './steps'
import { RULES } from './violations'
import { ENVIRONMENT, FOG } from './environment'
import { AMBIENT } from './ambient'
import { AUDIO } from './audio'
import { QUIZ } from './quiz'
import { SCORING } from './scoring'
import { buildTour } from './tour'
import { T, W } from './ids'

import en from '../locales/en.json'
import te from '../locales/te.json'
import hi from '../locales/hi.json'

import machineShopHdri from '@assets/env/machine_shop_01_1k.hdr'

const BASE: ModuleConfig = {
  id: 'loto',
  titleKey: `${T}.title`,
  subtitleKey: `${T}.subtitle`,
  instituteLineKey: `${T}.institute`,

  locales: { en, te, hi },

  scene: {
    camera: CAMERA,
    // The bay is real air now: the plant beyond the partition recedes into
    // haze instead of ending at a painted backdrop.
    fog: FOG,
    // The benchmark's lighting recipe, exactly: the machine-shop HDRI carries
    // all ambient and reflection (same asset the fire hall vendors — zero
    // bytes added), one sun through the rooflights is the only shadow-caster,
    // and exposure is pinned to the benchmark's 1.05.
    environmentHdri: machineShopHdri,
    sun: { position: [2.6, 9, 3.4], intensity: 2.4 },
    exposure: 1.05,
    // Benchmark post chain; N8AO rides the tier system (halfRes at HIGH,
    // full-res arrives with STUDIO), grain is HIGH+.
    post: { bloom: true, vignette: true, chromaticAberration: true, grain: true },
    // Daylight prisms under the two rooflights, dust-ready.
    lightShafts: [
      { id: 'shaft-bay', position: [0.5, 4.24, 0.6], size: [2.6, 1.2], length: 4.2, opacity: 0.16 },
      { id: 'shaft-plant', position: [8.6, 4.24, 1.4], size: [2.6, 1.2], length: 4.2, opacity: 0.11 },
    ],
    // Grounding that survives LOW, where the shadow map is off.
    contactShadows: { radius: 0.55, opacity: 0.45 },
    objects: OBJECTS,
    // Attached in index.ts.
    renderers: {},
  },

  points: POINTS,

  procedure: {
    initialWorld: INITIAL_WORLD,
    steps: STEPS,
    rules: RULES,
  },

  quiz: QUIZ,
  scoring: SCORING,

  // The carried-item chip reads this key. LOTO predates declared tools, so the
  // list is empty and labels fall back to the pickup points' own labels.
  inventory: {
    equippedKey: W.carrying,
    tools: [],
  },

  /**
   * FIVE STANDPOINTS at human eye height (1.65m), each with a clear
   * sightline to its steps' targets — held mechanically by the readability
   * audit and the camera sweep tests. `view` keeps its id (it is the default
   * station and the one persisted sessions may reference); the old 2.7m
   * projector framing is gone, as agreed — Teach view compensates with
   * exposure and palette, not camera height.
   *
   *   view   — entry overview: panel, motor, board, the whole electrical path
   *   board  — notify and the final all-clear, beside the coworker
   *   panel  — stop, isolate, lock, tag, work, restore: the working spot
   *   bench  — tool pickups and the proving unit, panel reachable at a turn
   *   motor  — watching the machine: spin-down, restart, consequences
   */
  stations: [
    {
      id: 'view',
      position: [0.3, 0, 4.6],
      defaultLookAt: [-0.6, 1.35, -2.6],
      labelKey: `${T}.stn.view`,
      yawLimits: [-1.2, 1.2],
      pitchLimits: [-0.5, 0.35],
      dollyRange: [-0.4, 1.0],
      probe: { resolution: 128 },
    },
    {
      id: 'board',
      position: [-2.9, 0, -0.6],
      defaultLookAt: [-3.9, 1.6, -3.0],
      labelKey: `${T}.stn.board`,
      yawLimits: [-1.1, 1.3],
      pitchLimits: [-0.5, 0.35],
      dollyRange: [-0.3, 0.6],
      probe: { resolution: 128 },
    },
    {
      id: 'panel',
      position: [-1.35, 0, -1.15],
      defaultLookAt: [-1.6, 1.45, -2.9],
      labelKey: `${T}.stn.panel`,
      yawLimits: [-1.35, 1.35],
      pitchLimits: [-0.55, 0.4],
      dollyRange: [-0.3, 0.75],
      probe: { resolution: 128 },
    },
    {
      id: 'bench',
      position: [1.05, 0, -1.35],
      defaultLookAt: [0.85, 1.05, -2.75],
      labelKey: `${T}.stn.bench`,
      // The left swing is wide on purpose: the dead-test touches the panel
      // terminals from here without a station change.
      yawLimits: [-1.6, 1.0],
      pitchLimits: [-0.6, 0.35],
      dollyRange: [-0.3, 0.6],
      probe: { resolution: 128 },
    },
    {
      id: 'motor',
      position: [1.7, 0, 1.5],
      defaultLookAt: [1.8, 0.8, -1.0],
      labelKey: `${T}.stn.motor`,
      yawLimits: [-1.3, 1.3],
      pitchLimits: [-0.6, 0.45],
      dollyRange: [-0.4, 0.7],
      probe: { resolution: 128 },
    },
  ],
  // Every station reaches every other through the overview at worst; the
  // working triangle (panel–bench–board) is fully connected.
  navGraph: {
    view: ['panel', 'bench', 'motor', 'board'],
    board: ['view', 'panel'],
    panel: ['view', 'board', 'bench'],
    bench: ['view', 'panel', 'motor'],
    motor: ['view', 'bench'],
  },
  // The plant dressing past the mesh partition (x ≈ 5.6) — outside these
  // bounds, so the camera can look at it but never reach it.
  environment: ENVIRONMENT,
  // Part C: the environment as a readout of the FSM — belt, vibration,
  // ammeter, tag; and the soundscape that falls silent in stages.
  ambient: AMBIENT,
  audio: AUDIO,
  /**
   * The walkable interior: stops 0.4m-padded at the partition line (5.6),
   * short of the coworker's corner on the left, and at the wall the panel
   * hangs on. The ceiling sits at 4.2; 4.0 keeps the eye under the beams.
   */
  sceneBounds: {
    min: [-4.4, 0.1, -3.05],
    max: [5.1, 4.0, 7.6],
  },
  /**
   * Solid volumes the camera stays out of, re-authored for the plant room.
   * Wall-mounted kit lives inside the back-wall slab; free-standing kit gets
   * its own box. The sweep tests hammer every station's whole envelope
   * against these.
   */
  colliders: [
    // The back wall, thickened to cover the wall-mounted enclosures.
    { min: [-9, 0, -3.8], max: [12.4, 4.4, -2.85] },
    // Panel enclosure (protrudes to z ≈ -2.5).
    { min: [-2.65, 0.6, -3.2], max: [-1.35, 2.5, -2.55] },
    // Tool bench.
    { min: [-0.55, 0, -3.1], max: [1.95, 1.0, -2.45] },
    // Motor on its plinth, and the driven load.
    { min: [0.9, 0, -1.75], max: [2.25, 1.1, -0.65] },
    { min: [2.4, 0, -1.7], max: [3.2, 0.9, -0.7] },
    // The coworker is a person, not a doorway.
    { min: [-3.85, 0, -1.85], max: [-3.35, 1.8, -1.35] },
    // The mesh partition: see through, never through-walk.
    { min: [5.45, 0, -3.0], max: [5.75, 2.5, 4.4] },
  ],
}

/** The tour is derived from the steps, so it is attached after they exist. */
export const LOTO_BASE: ModuleConfig = { ...BASE, tour: buildTour(BASE) }
