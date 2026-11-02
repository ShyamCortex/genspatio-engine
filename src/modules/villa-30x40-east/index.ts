/**
 * The 30×40 East-Facing Villa.
 *
 * The third module, and the first that is not a procedure. Same contract, same
 * engine, no engine imports pointing back here: what differs is the `features`
 * block in config/base.ts, which tells the engine not to mount the step
 * engine, the consequence engine, narration, the quiz, the score sheet or the
 * mode switch.
 *
 * The house itself is not code: config/architecture.ts declares it and the
 * engine's ArchitectureBuilder emits the geometry. The only renderer left
 * here is the site — ground, garden and road, which are not building.
 */

import type { ModuleConfig } from '@engine/types/module'
import { VILLA_BASE, VILLA_CONFIG, VILLA_PLACEMENT_ANCHORS } from './config/base'
import { Plot } from './renderers/site'
import { Dressing } from './renderers/dressing'
import { VILLA_MATERIALS } from './renderers/surfaces'
import {
  Bed,
  CoffeeTable,
  Console,
  CounterRun,
  DiningSet,
  Fridge,
  Shelving,
  Sofa,
  TerraceSeating,
  Television,
  Wardrobe,
} from './renderers/furniture'

export const villaModule: ModuleConfig = {
  ...VILLA_CONFIG,
  // The PBR table lives beside the maps it imports; the pure config cannot
  // carry it and stay readable by a plain Node script.
  architecture: { ...VILLA_CONFIG.architecture!, materials: VILLA_MATERIALS },
  scene: {
    ...VILLA_BASE,
    renderers: {
      plot: Plot,
      dressing: Dressing,
    },
  },
  placement: {
    anchors: VILLA_PLACEMENT_ANCHORS,
    renderers: {
      tv: Television,
      console: Console,
      sofa: Sofa,
      coffee: CoffeeTable,
      dining: DiningSet,
      fridge: Fridge,
      counter: CounterRun,
      bed: Bed,
      wardrobe: Wardrobe,
      shelving: Shelving,
      terraceSeating: TerraceSeating,
    },
  },
}

export default villaModule
