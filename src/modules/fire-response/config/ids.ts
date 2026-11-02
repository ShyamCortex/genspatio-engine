/**
 * Every id in one place, so a typo is a compile error rather than a step that
 * silently never fires.
 */

/** Scene objects. */
export const OBJ = {
  room: 'room',
  workbench: 'workbench',
  panel: 'panel',
  mainSwitch: 'mainSwitch',
  rack: 'rack',
  extWater: 'extWater',
  extFoam: 'extFoam',
  extCo2: 'extCo2',
  extPowder: 'extPowder',
  callPoint: 'callPoint',
  exitDoor: 'exitDoor',
} as const

/** Interaction points. */
export const PT = {
  callPoint: 'callPoint',
  shout: 'shout',
  assessFire: 'assessFire',
  mainSwitch: 'mainSwitchLever',
  pickWater: 'pickWater',
  pickFoam: 'pickFoam',
  pickCo2: 'pickCo2',
  pickPowder: 'pickPowder',
  gauge: 'gauge',
  pullPin: 'pullPin',
  squeeze: 'squeeze',
  aimBase: 'aimBase',
  sweepArc: 'sweepArc',
  confirmOut: 'confirmOut',
  /** Station arrivals — dispatched by navigation, never drawn as hotspots. */
  atBench: 'atBench',
  atRack: 'atRack',
  atAttack: 'atAttack',
  atExit: 'atExit',
  atFarSide: 'atFarSide',
} as const

/** Stations. */
export const STN = {
  bench: 'bench',
  rack: 'rack',
  attack: 'attack',
  exit: 'exit',
  farSide: 'farSide',
} as const

/** Procedure steps. */
export const STEP = {
  alarm: 'alarm',
  assess: 'assess',
  isolate: 'isolate',
  select: 'select',
  gauge: 'gaugeCheck',
  approach: 'approach',
  attack: 'attack',
  evacuate: 'evacuate',
} as const

/** Violation rules. */
export const RULE = {
  conduction: 'conduction',
  fireSpread: 'fire-spread',
  extinguisherFailed: 'extinguisher-failed',
  beyondIncipient: 'beyond-incipient',
  wrongAgentDead: 'wrong-agent-dead',
  tooLateToFight: 'too-late-to-fight',
  tooLateToEnter: 'too-late-to-enter',
  escapeBlocked: 'escape-blocked',
  noAlarmFirst: 'no-alarm-first',
  outOfOrder: 'out-of-order',
} as const

/**
 * World facts.
 *
 * `beyondIncipient` is the one that matters. It is set by the fire itself, not
 * by anything the trainee does, and the moment it is true the correct answer
 * changes from "fight" to "evacuate". Everything the module wants to teach
 * hangs off that reversal.
 */
export const W = {
  alarmRaised: 'alarmRaised',
  noAlarmNoted: 'noAlarmNoted',
  shouted: 'shouted',
  assessed: 'assessed',
  fireClass: 'fireClass',
  isolated: 'isolated',
  energized: 'energized',
  ignited: 'ignited',
  fireOut: 'fireOut',
  fireIntensity: 'fireIntensity',
  beyondIncipient: 'beyondIncipient',
  carrying: 'carrying',
  gaugeChecked: 'gaugeChecked',
  pinPulled: 'pinPulled',
  aimedAtBase: 'aimedAtBase',
  aimProgress: 'aimProgress',
  discharging: 'discharging',
  sweepProgress: 'sweepProgress',
  sweptFully: 'sweptFully',
  confirmed: 'confirmed',
  evacuated: 'evacuated',
  location: 'location',
  agentLevel: 'agentLevel',
  agentEmpty: 'agentEmpty',
  faultTime: 'faultTime',
  pressureFailed: 'pressureFailed',
  conductionRisk: 'conductionRisk',
  wrongUseTime: 'wrongUseTime',
} as const

/** What the trainee can be carrying (the tool ids). */
export const AGENT = {
  nothing: '',
  water: 'water',
  foam: 'foam',
  co2: 'co2',
  powder: 'powder',
} as const

export const T = 'mod.fire'
