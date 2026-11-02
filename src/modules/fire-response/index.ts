/**
 * The Fire Emergency Response module.
 *
 * The only place the engine and this trade meet: the pure config from
 * config/base.ts with the renderers attached. Primitive placeholders for now
 * (Step 4); real assets swap in behind the same renderer keys in Step 5.
 */

import type { ModuleConfig } from '@engine/types/module'
import { FIRE_BASE } from './config/base'

import { Room, Workbench } from './renderers/room'
import { Panel } from './renderers/fire'
import { CallPoint, ExitDoor, Extinguisher, MainSwitch, Rack } from './renderers/equipment'

export const fireModule: ModuleConfig = {
  ...FIRE_BASE,
  scene: {
    ...FIRE_BASE.scene,
    renderers: {
      room: Room,
      workbench: Workbench,
      panel: Panel,
      mainSwitch: MainSwitch,
      rack: Rack,
      extinguisher: Extinguisher,
      callPoint: CallPoint,
      exitDoor: ExitDoor,
    },
  },
}

export default fireModule
