/**
 * The workshop — PURE DATA.
 *
 * A small room, back wall at z = -3: the burning panel on a workbench at the
 * back-left, the extinguisher rack on the back wall to the right, the alarm
 * call point beside the exit door on the right wall. The layout is the
 * lesson's geometry: from the attack position the exit is behind you; from
 * the far side of the bench the fire is between you and it.
 *
 * Renderer keys are attached in index.ts (Step 4). Nothing here imports THREE.
 */

import type { SceneObject } from '@engine/types/module'
import { OBJ, T } from './ids'

export const CAMERA = {
  position: [-1.6, 1.65, 0.9] as [number, number, number],
  target: [-2.2, 1.1, -2.7] as [number, number, number],
  fov: 44,
}

/**
 * Contact shadows (`contactShadow`) are declared per object, and MOST of this
 * scene opts out: the panel sits on the bench, the rack and call point are
 * bolted to walls, the extinguishers hang on the rack. A blob on the floor
 * beneath any of them would be a shadow cast by nothing. Only what actually
 * stands on the slab gets one.
 */
export const OBJECTS: SceneObject[] = [
  // The hall itself IS the floor; it cannot cast a contact shadow onto itself.
  { id: OBJ.room, renderer: 'room', position: [0, 0, 0], contactShadow: false },

  // Legs on the slab: 2.4 × 0.9m bench, so a wide blob.
  { id: OBJ.workbench, renderer: 'workbench', position: [-2.2, 0, -2.55], contactShadow: 1.15 },
  {
    id: OBJ.panel,
    renderer: 'panel',
    position: [-2.2, 1.15, -2.7],
    labelKey: `${T}.obj.panel`,
    // Stands on the bench, not the floor — the bench's own blob is its ground.
    contactShadow: false,
  },
  {
    id: OBJ.mainSwitch,
    renderer: 'mainSwitch',
    position: [-3.4, 1.3, -2.75],
    labelKey: `${T}.obj.mainSwitch`,
    contactShadow: false,
  },

  {
    id: OBJ.rack,
    renderer: 'rack',
    position: [2.6, 1.35, -2.85],
    labelKey: `${T}.obj.rack`,
    contactShadow: false,
  },
  { id: OBJ.extWater, renderer: 'extinguisher', position: [1.95, 1.0, -2.72], contactShadow: false },
  { id: OBJ.extFoam, renderer: 'extinguisher', position: [2.4, 1.0, -2.72], contactShadow: false },
  { id: OBJ.extCo2, renderer: 'extinguisher', position: [2.85, 1.0, -2.72], contactShadow: false },
  { id: OBJ.extPowder, renderer: 'extinguisher', position: [3.3, 1.0, -2.72], contactShadow: false },

  {
    id: OBJ.callPoint,
    renderer: 'callPoint',
    position: [3.55, 1.35, 1.4],
    rotationY: -Math.PI / 2,
    labelKey: `${T}.obj.callPoint`,
    contactShadow: false,
  },
  {
    id: OBJ.exitDoor,
    renderer: 'exitDoor',
    position: [3.6, 1.05, 2.4],
    rotationY: -Math.PI / 2,
    labelKey: `${T}.obj.exitDoor`,
    // A door meets the floor at the wall; a round blob there would read as a
    // puddle rather than contact.
    contactShadow: false,
  },
]
