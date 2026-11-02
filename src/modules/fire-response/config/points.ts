/**
 * Interaction points — PURE DATA.
 *
 * `enabledWhen` is a usability gate only: you cannot squeeze a lever whose pin
 * is still in, or read a gauge on a cylinder you are not holding. It is never
 * used to prevent an unsafe act — taking the water extinguisher to a live
 * electrical fire has to stay possible, or the module has nothing to teach.
 *
 * The at* points are station arrivals: dispatched by navigation, never drawn.
 */

import type { InteractionPoint } from '@engine/types/module'
import { flag, text } from '@engine/types/world'
import type { World } from '@engine/types/world'
import { AGENT, OBJ, PT, STN, T, W } from './ids'

const atStation = (station: string) => (world: World) => text(world, W.location) === station
const carryingSomething = (world: World) => text(world, W.carrying) !== AGENT.nothing
const emptyHanded = (world: World) => text(world, W.carrying) === AGENT.nothing
const never = () => false

const pickup = (id: string, objectId: string, agent: string): InteractionPoint => ({
  id,
  objectId,
  offset: [0, 0.35, 0.12],
  labelKey: `${T}.pt.${id}`,
  kind: 'pickup',
  carries: agent,
  radius: 0.22,
  // One pair of hands, and the rack is where the choice is made.
  enabledWhen: (world) => atStation(STN.rack)(world) && emptyHanded(world),
  // Physics: the cylinder is in your hand however the procedure feels about it.
  effect: () => ({ [W.carrying]: agent, [W.gaugeChecked]: false }),
})

const arrival = (id: string, station: string, offset: [number, number, number]): InteractionPoint => ({
  id,
  objectId: OBJ.room,
  offset,
  labelKey: `${T}.stn.${station}`,
  kind: 'target',
  visibleWhen: never,
  // Where you stand is a fact, not an achievement.
  effect: () => ({ [W.location]: station }),
})

export const POINTS: InteractionPoint[] = [
  // --- Alarm ----------------------------------------------------------------
  {
    id: PT.callPoint,
    objectId: OBJ.callPoint,
    offset: [0, 0, 0.09],
    labelKey: `${T}.pt.callPoint`,
    kind: 'button',
    radius: 0.24,
    // A pulled call point sounds whenever it is pulled.
    effect: () => ({ [W.alarmRaised]: true }),
  },
  {
    id: PT.shout,
    objectId: OBJ.callPoint,
    offset: [0, 0.55, 0.09],
    labelKey: `${T}.pt.shout`,
    kind: 'button',
    radius: 0.3,
    effect: () => ({ [W.shouted]: true }),
  },

  // --- Assess and isolate -----------------------------------------------------
  {
    id: PT.assessFire,
    objectId: OBJ.panel,
    offset: [0, 0.25, 0.3],
    labelKey: `${T}.pt.assessFire`,
    kind: 'target',
    radius: 0.34,
  },
  {
    id: PT.mainSwitch,
    objectId: OBJ.mainSwitch,
    offset: [0, 0, 0.14],
    labelKey: `${T}.pt.mainSwitch`,
    kind: 'lever',
    radius: 0.22,
    effect: () => ({ [W.isolated]: true, [W.energized]: false }),
  },

  // --- The rack: all four must be takeable ------------------------------------
  pickup(PT.pickWater, OBJ.extWater, AGENT.water),
  pickup(PT.pickFoam, OBJ.extFoam, AGENT.foam),
  pickup(PT.pickCo2, OBJ.extCo2, AGENT.co2),
  pickup(PT.pickPowder, OBJ.extPowder, AGENT.powder),

  {
    id: PT.gauge,
    objectId: OBJ.rack,
    offset: [0, -0.35, 0.3],
    labelKey: `${T}.pt.gauge`,
    kind: 'target',
    radius: 0.2,
    enabledWhen: carryingSomething,
    effect: () => ({ [W.gaugeChecked]: true }),
  },

  // --- PASS -------------------------------------------------------------------
  {
    id: PT.pullPin,
    objectId: OBJ.room,
    offset: [0.1, 1.15, 0.4],
    labelKey: `${T}.pt.pullPin`,
    kind: 'lever',
    radius: 0.2,
    visibleWhen: carryingSomething,
    enabledWhen: (world) => carryingSomething(world) && !flag(world, W.pinPulled),
    effect: () => ({ [W.pinPulled]: true }),
  },
  {
    id: PT.aimBase,
    objectId: OBJ.panel,
    offset: [0, -0.55, 0.28],
    labelKey: `${T}.pt.aimBase`,
    kind: 'target',
    radius: 0.4,
  },
  {
    id: PT.squeeze,
    objectId: OBJ.room,
    offset: [0.1, 0.95, 0.4],
    labelKey: `${T}.pt.squeeze`,
    kind: 'lever',
    radius: 0.2,
    visibleWhen: carryingSomething,
    enabledWhen: (world) => flag(world, W.pinPulled) && !flag(world, W.discharging),
    // Squeezing discharges whatever you brought — this is where a wrong
    // cylinder stops being a choice and starts being a consequence.
    effect: () => ({ [W.discharging]: true }),
  },
  {
    id: PT.sweepArc,
    objectId: OBJ.panel,
    offset: [0, -0.45, 0.32],
    labelKey: `${T}.pt.sweepArc`,
    kind: 'target',
    radius: 0.5,
  },
  {
    id: PT.confirmOut,
    objectId: OBJ.panel,
    offset: [0, 0, 0.32],
    labelKey: `${T}.pt.confirmOut`,
    kind: 'target',
    radius: 0.34,
    enabledWhen: (world) => flag(world, W.fireOut),
  },

  // --- Station arrivals: programmatic only -------------------------------------
  arrival(PT.atBench, STN.bench, [-1.6, 0, 0.9]),
  arrival(PT.atRack, STN.rack, [2.5, 0, -0.9]),
  arrival(PT.atAttack, STN.attack, [-0.4, 0, 0.2]),
  arrival(PT.atExit, STN.exit, [3.1, 0, 1.9]),
  arrival(PT.atFarSide, STN.farSide, [-3.3, 0, -0.9]),
]

/** Points that mean "I am fighting the fire" — the too-late rule's domain. */
export const FIGHT_POINT_IDS: ReadonlySet<string> = new Set([
  PT.pickWater,
  PT.pickFoam,
  PT.pickCo2,
  PT.pickPowder,
  PT.gauge,
  PT.pullPin,
  PT.squeeze,
  PT.aimBase,
  PT.sweepArc,
])

/** Station arrivals: moving is never an out-of-order offence in itself. */
export const ARRIVAL_POINT_IDS: ReadonlySet<string> = new Set([
  PT.atBench,
  PT.atRack,
  PT.atAttack,
  PT.atExit,
  PT.atFarSide,
])
