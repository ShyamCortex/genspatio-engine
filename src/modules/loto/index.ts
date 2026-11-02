/**
 * The Lockout-Tagout module.
 *
 * The only place the engine and this trade meet. Everything the engine needs is
 * here: the scene, how to draw it, the interaction points, the procedure, what
 * happens when it goes wrong, the questions and the marking.
 *
 * A second trade module — safe isolation of a three-phase supply, wiring an MCB
 * board — is a sibling folder exporting the same shape. No engine file changes.
 */

import type { ModuleConfig } from '@engine/types/module'
import { LOTO_BASE } from './config/base'

import { Coworker, NoticeBoard, Shelf, Wall } from './renderers/structures'
import { Contactor, Isolator, Panel, Terminals } from './renderers/panel'
import { ButtonStation, Load, Motor, ProvingUnit } from './renderers/machine'
import { DangerTag, Hasp, Padlock, Tester } from './renderers/tools'

export const lotoModule: ModuleConfig = {
  ...LOTO_BASE,
  scene: {
    ...LOTO_BASE.scene,
    renderers: {
      wall: Wall,
      shelf: Shelf,
      noticeBoard: NoticeBoard,
      coworker: Coworker,
      panel: Panel,
      isolator: Isolator,
      terminals: Terminals,
      contactor: Contactor,
      buttonStation: ButtonStation,
      provingUnit: ProvingUnit,
      motor: Motor,
      load: Load,
      hasp: Hasp,
      padlock: Padlock,
      dangerTag: DangerTag,
      tester: Tester,
    },
  },
}

export default lotoModule
