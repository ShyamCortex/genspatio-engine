/**
 * Interaction points — PURE DATA.
 *
 * Offsets are local to the parent object. `enabledWhen` is a usability gate
 * only: it stops a trainee doing something physically impossible, like hanging
 * a padlock they are not holding. It is never used to prevent an unsafe act.
 * Reaching for the terminals bare-handed must stay possible.
 */

import type { InteractionPoint } from '@engine/types/module'
import { flag, text } from '@engine/types/world'
import { CARRY, OBJ, PT, T, W } from './ids'

const holding = (what: string) => (world: Parameters<typeof text>[0]) =>
  text(world, W.carrying) === what

const emptyHanded = (world: Parameters<typeof text>[0]) =>
  text(world, W.carrying) === CARRY.nothing

export const POINTS: InteractionPoint[] = [
  {
    id: PT.notice,
    objectId: OBJ.noticeBoard,
    offset: [0, 0, 0.09],
    labelKey: `${T}.pt.notice`,
    kind: 'button',
    radius: 0.42,
  },

  {
    id: PT.stopButton,
    objectId: OBJ.buttonStation,
    offset: [0.14, 0.04, 0.13],
    labelKey: `${T}.pt.stopButton`,
    kind: 'button',
    radius: 0.15,
  },
  {
    id: PT.startButton,
    objectId: OBJ.buttonStation,
    offset: [-0.14, 0.04, 0.13],
    labelKey: `${T}.pt.startButton`,
    kind: 'button',
    radius: 0.15,
  },

  {
    id: PT.isolatorHandle,
    objectId: OBJ.isolator,
    offset: [0, 0.02, 0.19],
    labelKey: `${T}.pt.isolatorHandle`,
    kind: 'lever',
    radius: 0.24,
  },

  // --- Lock ---------------------------------------------------------------
  {
    id: PT.haspPickup,
    objectId: OBJ.hasp,
    offset: [0, 0.08, 0],
    labelKey: `${T}.pt.haspPickup`,
    kind: 'pickup',
    carries: CARRY.hasp,
    radius: 0.17,
    visibleWhen: (w) => !flag(w, W.haspFitted) && text(w, W.carrying) !== CARRY.hasp,
    enabledWhen: emptyHanded,
  },
  {
    id: PT.haspTarget,
    objectId: OBJ.isolator,
    offset: [0, -0.3, 0.17],
    labelKey: `${T}.pt.haspTarget`,
    kind: 'target',
    radius: 0.19,
    // Live while carrying a hasp (to fit it) or while one hangs there (to remove it).
    enabledWhen: (w) => holding(CARRY.hasp)(w) || flag(w, W.haspFitted),
  },
  {
    id: PT.padlockPickup,
    objectId: OBJ.padlock,
    offset: [0, 0.08, 0],
    labelKey: `${T}.pt.padlockPickup`,
    kind: 'pickup',
    carries: CARRY.padlock,
    radius: 0.17,
    visibleWhen: (w) => !flag(w, W.lockApplied) && text(w, W.carrying) !== CARRY.padlock,
    enabledWhen: emptyHanded,
  },
  {
    id: PT.padlockTarget,
    objectId: OBJ.isolator,
    offset: [0, -0.48, 0.17],
    labelKey: `${T}.pt.padlockTarget`,
    kind: 'target',
    radius: 0.19,
    enabledWhen: (w) => holding(CARRY.padlock)(w) || flag(w, W.lockApplied),
  },

  // --- Tag ----------------------------------------------------------------
  {
    id: PT.tagPickup,
    objectId: OBJ.dangerTag,
    offset: [0, 0.07, 0],
    labelKey: `${T}.pt.tagPickup`,
    kind: 'pickup',
    carries: CARRY.tag,
    radius: 0.17,
    visibleWhen: (w) => !flag(w, W.tagged) && text(w, W.carrying) !== CARRY.tag,
    enabledWhen: emptyHanded,
  },
  {
    id: PT.tagTarget,
    objectId: OBJ.isolator,
    offset: [0.3, -0.38, 0.17],
    labelKey: `${T}.pt.tagTarget`,
    kind: 'target',
    radius: 0.19,
    enabledWhen: (w) => holding(CARRY.tag)(w) || flag(w, W.tagged),
  },

  // --- Tester -------------------------------------------------------------
  {
    id: PT.testerPickup,
    objectId: OBJ.tester,
    offset: [0, 0.07, 0],
    labelKey: `${T}.pt.testerPickup`,
    kind: 'pickup',
    carries: CARRY.tester,
    radius: 0.17,
    visibleWhen: (w) => text(w, W.carrying) !== CARRY.tester,
    enabledWhen: emptyHanded,
  },
  {
    id: PT.provingTerminals,
    objectId: OBJ.provingUnit,
    offset: [0, -0.05, 0.13],
    labelKey: `${T}.pt.provingTerminals`,
    kind: 'terminal',
    radius: 0.2,
    enabledWhen: holding(CARRY.tester),
  },
  {
    id: PT.panelTerminals,
    objectId: OBJ.terminals,
    offset: [0, 0, 0.13],
    labelKey: `${T}.pt.panelTerminals`,
    kind: 'terminal',
    radius: 0.24,
    // Deliberately always enabled. Touching these without proving them dead is
    // the mistake the whole module exists to teach.
  },

  // --- Work and hand-back --------------------------------------------------
  {
    id: PT.contactorTarget,
    objectId: OBJ.contactor,
    offset: [0, 0, 0.14],
    labelKey: `${T}.pt.contactorTarget`,
    kind: 'target',
    radius: 0.24,
  },
  {
    id: PT.allClear,
    objectId: OBJ.coworker,
    offset: [0, 1.5, 0.16],
    labelKey: `${T}.pt.allClear`,
    kind: 'button',
    radius: 0.3,
  },
]

export const POINTS_BY_ID: Record<string, InteractionPoint> = Object.fromEntries(
  POINTS.map((p) => [p.id, p]),
)
