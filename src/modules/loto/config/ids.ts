/**
 * Every id in one place, so a typo is a compile error rather than a step that
 * silently never fires.
 */

/** Scene objects. */
export const OBJ = {
  wall: 'wall',
  panel: 'panel',
  isolator: 'isolator',
  terminals: 'terminals',
  contactor: 'contactor',
  buttonStation: 'buttonStation',
  motor: 'motor',
  load: 'load',
  noticeBoard: 'noticeBoard',
  coworker: 'coworker',
  provingUnit: 'provingUnit',
  shelf: 'shelf',
  hasp: 'hasp',
  padlock: 'padlock',
  dangerTag: 'dangerTag',
  tester: 'tester',
} as const

/** Interaction points. */
export const PT = {
  notice: 'notice',
  stopButton: 'stopButton',
  startButton: 'startButton',
  isolatorHandle: 'isolatorHandle',
  haspPickup: 'haspPickup',
  haspTarget: 'haspTarget',
  padlockPickup: 'padlockPickup',
  padlockTarget: 'padlockTarget',
  tagPickup: 'tagPickup',
  tagTarget: 'tagTarget',
  testerPickup: 'testerPickup',
  provingTerminals: 'provingTerminals',
  panelTerminals: 'panelTerminals',
  contactorTarget: 'contactorTarget',
  allClear: 'allClear',
} as const

/** Procedure steps. */
export const STEP = {
  notify: 'notify',
  stop: 'stop',
  isolate: 'isolate',
  lock: 'lock',
  tag: 'tag',
  testDead: 'testDead',
  work: 'work',
  restore: 'restore',
} as const

/** Violation rules. */
export const RULE = {
  liveWork: 'live-work',
  arcFlash: 'arc-flash',
  testerUnproven: 'tester-unproven',
  noLockWork: 'no-lock-work',
  noTagWork: 'no-tag-work',
  lockBlocksIsolator: 'lock-blocks-isolator',
  restartWhileLocked: 'restart-while-locked',
  outOfOrder: 'out-of-order',
} as const

/**
 * World flags.
 *
 * `provenDead` is the one that matters. It is NOT set by opening the isolator —
 * only by a completed three-point test. An open isolator is a switch position;
 * it is not proof, and encoding that difference here is what lets the simulation
 * teach it.
 */
export const W = {
  notified: 'notified',
  motorRunning: 'motorRunning',
  isolatorOpen: 'isolatorOpen',
  energized: 'energized',
  haspFitted: 'haspFitted',
  lockApplied: 'lockApplied',
  tagged: 'tagged',
  carrying: 'carrying',
  testerProvedBefore: 'testerProvedBefore',
  provenDead: 'provenDead',
  testerProvedAfter: 'testerProvedAfter',
  workDone: 'workDone',
  allClear: 'allClear',
  /** Set by the coworker consequence, so the scene can show what happened. */
  reenergizedByOther: 'reenergizedByOther',
} as const

/** What the trainee can be holding. */
export const CARRY = {
  nothing: '',
  hasp: 'hasp',
  padlock: 'padlock',
  tag: 'tag',
  tester: 'tester',
} as const

export const T = 'mod.loto'
