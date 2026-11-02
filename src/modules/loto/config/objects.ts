/**
 * Scene layout — PURE DATA. No React, no THREE: the procedure tests import this
 * file and run in plain Node.
 *
 * Everything faces the camera across a back wall. The panel is on the left, the
 * motor it feeds on the right, and the tools on a shelf in the middle, so the
 * eye travels supply → isolation → load the way the procedure does.
 */

import type { SceneObject } from '@engine/types/module'
import { OBJ, T } from './ids'

/**
 * HUMAN SCALE is the layout's law now: isolator handle at 1.5m, push buttons
 * and meters at chest height (~1.35m), the bench top at 900mm, the door 2.1m.
 * Every id here is frozen — the FSM, tour, hotspots and highlight logic all
 * reference these strings, and the rebuild contract is that they never change.
 * `cullRadius` feeds the build-time visibility sweep only.
 */
export const OBJECTS: SceneObject[] = [
  // The room shell: never culled from anywhere, hence the giant radius.
  { id: OBJ.wall, renderer: 'wall', position: [0, 2, -3.3], cullRadius: 22, contactShadow: false },

  // --- Control panel, wall-mounted, left ----------------------------------
  { id: OBJ.panel, renderer: 'panel', position: [-2.0, 1.55, -2.88], labelKey: `${T}.obj.panel`, cullRadius: 1.8, contactShadow: false },
  // Its own enclosure on the wall beside the panel, handle at ~1.5m.
  { id: OBJ.isolator, renderer: 'isolator', position: [-0.75, 1.5, -3.0], labelKey: `${T}.obj.isolator`, cullRadius: 0.7, contactShadow: false },
  { id: OBJ.terminals, renderer: 'terminals', position: [-2.55, 1.3, -2.64], labelKey: `${T}.obj.terminals`, cullRadius: 0.6, contactShadow: false },
  { id: OBJ.contactor, renderer: 'contactor', position: [-1.7, 1.35, -2.64], labelKey: `${T}.obj.contactor`, cullRadius: 0.6, contactShadow: false },

  // --- Push-button station, chest height, flush to the wall ---------------
  { id: OBJ.buttonStation, renderer: 'buttonStation', position: [0.35, 1.35, -3.0], labelKey: `${T}.obj.buttonStation`, cullRadius: 0.6, contactShadow: false },

  // --- Proving unit: the known live source --------------------------------
  { id: OBJ.provingUnit, renderer: 'provingUnit', position: [1.55, 1.35, -3.02], labelKey: `${T}.obj.provingUnit`, cullRadius: 0.6, contactShadow: false },

  // --- Motor on its concrete plinth, ~3m from the panel, belt to the load --
  { id: OBJ.motor, renderer: 'motor', position: [1.6, 0.55, -1.2], labelKey: `${T}.obj.motor`, cullRadius: 1.3, contactShadow: 0.8 },
  { id: OBJ.load, renderer: 'load', position: [2.8, 0.5, -1.2], cullRadius: 1.0, contactShadow: 0.6 },

  // --- Notice board and coworker, far left --------------------------------
  { id: OBJ.noticeBoard, renderer: 'noticeBoard', position: [-3.9, 1.6, -3.02], labelKey: `${T}.obj.noticeBoard`, cullRadius: 0.9, contactShadow: false },
  { id: OBJ.coworker, renderer: 'coworker', position: [-3.6, 0, -1.6], labelKey: `${T}.obj.coworker`, cullRadius: 1.2, contactShadow: 0.5 },

  // --- Tool bench, 900mm top --------------------------------------------
  { id: OBJ.shelf, renderer: 'shelf', position: [0.7, 0.9, -2.8], cullRadius: 1.6, contactShadow: 1.2 },
  { id: OBJ.hasp, renderer: 'hasp', position: [0.0, 1.0, -2.72], labelKey: `${T}.obj.hasp`, cullRadius: 0.35, contactShadow: false },
  { id: OBJ.padlock, renderer: 'padlock', position: [0.48, 1.02, -2.72], labelKey: `${T}.obj.padlock`, cullRadius: 0.35, contactShadow: false },
  { id: OBJ.dangerTag, renderer: 'dangerTag', position: [0.95, 1.0, -2.72], labelKey: `${T}.obj.dangerTag`, cullRadius: 0.35, contactShadow: false },
  { id: OBJ.tester, renderer: 'tester', position: [1.45, 1.0, -2.72], labelKey: `${T}.obj.tester`, cullRadius: 0.35, contactShadow: false },
]

export const CAMERA = {
  // Straight on and slightly above: a training officer at the back of a room
  // needs to read the panel, not admire the perspective.
  position: [0, 2.7, 6.6] as [number, number, number],
  target: [0, 1.5, -2.2] as [number, number, number],
  fov: 38,
}
