/**
 * The module config, minus the 3D renderers.
 *
 * Split out so the procedure and hazard tests can import the real training
 * content while running in plain Node — pulling in a renderer would drag
 * React and THREE into a test that only cares about whether water on a live
 * panel kills you. `index.ts` re-exports this with the renderers attached
 * (Step 4).
 */

import type { ModuleConfig } from '@engine/types/module'
import { CAMERA, OBJECTS } from './objects'
import { POINTS } from './points'
import { STATIONS, NAV_GRAPH, SCENE_BOUNDS, COLLIDERS } from './stations'
import { INITIAL_WORLD, STEPS } from './steps'
import { HAZARDS } from './hazards'
import { RULES } from './violations'
import { AMBIENT, ENVIRONMENT, FOG, LIGHT_SHAFTS } from './environment'
import { AUDIO } from './audio'
import { INVENTORY } from './tools'
import { QUIZ } from './quiz'
import { SCORING } from './scoring'
import { buildTour } from './tour'
import { T } from './ids'

import en from '../locales/en.json'
import te from '../locales/te.json'
import hi from '../locales/hi.json'

import machineShopHdri from '@assets/env/machine_shop_01_1k.hdr'

const BASE: ModuleConfig = {
  id: 'fire-response',
  titleKey: `${T}.title`,
  subtitleKey: `${T}.subtitle`,
  instituteLineKey: `${T}.institute`,

  locales: { en, te, hi },

  scene: {
    camera: CAMERA,
    fog: FOG,
    environmentHdri: machineShopHdri,
    // Late morning through the skylights: high, slightly from the east door.
    sun: { position: [4, 12, 5], intensity: 2.4 },
    post: { bloom: true, vignette: true, chromaticAberration: true },
    lightShafts: LIGHT_SHAFTS,
    // Grounding that survives the LOW tier, where the shadow map is off.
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

  stations: STATIONS,
  navGraph: NAV_GRAPH,
  sceneBounds: SCENE_BOUNDS,
  colliders: COLLIDERS,
  environment: ENVIRONMENT,
  ambient: AMBIENT,
  audio: AUDIO,
  inventory: INVENTORY,
  hazards: HAZARDS,
}

/** The tour is derived from the steps, so it is attached after they exist. */
export const FIRE_BASE: ModuleConfig = { ...BASE, tour: buildTour(BASE) }
