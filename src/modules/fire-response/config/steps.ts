/**
 * The procedure — the order that keeps a small fire small and its people alive.
 *
 * Three design points carry the module:
 *
 * 1. Physics lives on the POINTS (points.ts): pulling the call point sounds
 *    the alarm, lifting a cylinder fills your hand, throwing the main switch
 *    kills the power — whenever they are done. The steps below only decide
 *    what earns credit. A trainee who wanders off-script is deducted, never
 *    stranded.
 *
 * 2. The extinguisher choice is a real choice. "Take an extinguisher" accepts
 *    all four cylinders (altPointIds); nothing says "wrong bottle" at the
 *    rack. The verdict arrives where it does in life — at the moment of use,
 *    from the hazard config.
 *
 * 3. When the fire outgrows the incipient stage the trainee is NOT rerouted
 *    automatically. The right move — going to the exit — is a forward jump
 *    into the final step, which marks everything in between as skipped, not
 *    done. Credit for fighting a fire belongs only to someone who fought it.
 */

import type { ProcedureStep } from '@engine/types/module'
import type { World } from '@engine/types/world'
import { flag, text } from '@engine/types/world'
import { AGENT, PT, RULE, STEP, T, W } from './ids'

export const INITIAL_WORLD: World = {
  [W.alarmRaised]: false,
  [W.noAlarmNoted]: false,
  [W.shouted]: false,
  [W.assessed]: false,
  [W.fireClass]: '',
  [W.isolated]: false,
  [W.energized]: true,
  [W.ignited]: true,
  [W.fireOut]: false,
  // A wastebin-sized start: visible, frightening, still winnable.
  [W.fireIntensity]: 8,
  [W.beyondIncipient]: false,
  [W.carrying]: AGENT.nothing,
  [W.gaugeChecked]: false,
  [W.pinPulled]: false,
  [W.aimedAtBase]: false,
  [W.aimProgress]: 0,
  [W.discharging]: false,
  [W.sweepProgress]: 0,
  [W.sweptFully]: false,
  [W.confirmed]: false,
  [W.evacuated]: false,
  [W.location]: 'bench',
  [W.agentLevel]: 100,
  [W.agentEmpty]: false,
  [W.faultTime]: 0,
  [W.pressureFailed]: false,
  [W.conductionRisk]: 0,
  [W.wrongUseTime]: 0,
}

export const STEPS: ProcedureStep[] = [
  {
    id: STEP.alarm,
    titleKey: `${T}.step.alarm.title`,
    instructionKey: `${T}.step.alarm.i`,
    hintKey: `${T}.step.alarm.h`,
    points: 15,
    focusPointIds: [PT.callPoint],
    actions: [
      { id: 'a-callpoint', pointId: PT.callPoint, labelKey: `${T}.pt.callPoint` },
      { id: 'a-shout', pointId: PT.shout, labelKey: `${T}.pt.shout` },
    ],
  },

  {
    id: STEP.assess,
    titleKey: `${T}.step.assess.title`,
    instructionKey: `${T}.step.assess.i`,
    hintKey: `${T}.step.assess.h`,
    points: 10,
    focusPointIds: [PT.assessFire],
    actions: [
      {
        id: 'a-assess',
        pointId: PT.assessFire,
        labelKey: `${T}.pt.assessFire`,
        // Judging the fire is cognition, not physics: it stays on the step.
        // Live electrical equipment — Class C as taught for this trade.
        effect: () => ({ [W.assessed]: true, [W.fireClass]: 'C' }),
      },
    ],
  },

  {
    id: STEP.isolate,
    titleKey: `${T}.step.isolate.title`,
    instructionKey: `${T}.step.isolate.i`,
    hintKey: `${T}.step.isolate.h`,
    points: 10,
    focusPointIds: [PT.mainSwitch],
    actions: [
      {
        id: 'a-isolate',
        pointId: PT.mainSwitch,
        labelKey: `${T}.pt.mainSwitch`,
        // Already dead (thrown out of order, still deducted, still effective).
        skipWhen: (world) => !flag(world, W.energized),
      },
    ],
  },

  {
    id: STEP.select,
    titleKey: `${T}.step.select.title`,
    instructionKey: `${T}.step.select.i`,
    hintKey: `${T}.step.select.h`,
    points: 15,
    focusPointIds: [PT.pickCo2, PT.pickPowder],
    onEnterRuleIds: [RULE.noAlarmFirst],
    actions: [
      {
        id: 'a-take',
        pointId: PT.pickCo2,
        altPointIds: [PT.pickPowder, PT.pickWater, PT.pickFoam],
        labelKey: `${T}.step.select.take`,
        // The cylinder lands in the hand via the point's own effect.
        skipWhen: (world) => text(world, W.carrying) !== AGENT.nothing,
      },
    ],
  },

  {
    id: STEP.gauge,
    titleKey: `${T}.step.gauge.title`,
    instructionKey: `${T}.step.gauge.i`,
    hintKey: `${T}.step.gauge.h`,
    points: 10,
    focusPointIds: [PT.gauge],
    actions: [
      {
        id: 'a-gauge',
        pointId: PT.gauge,
        labelKey: `${T}.pt.gauge`,
        // Empty-handed (selection skipped entirely): nothing to check, and
        // the attempt must not become unfinishable over it.
        skipWhen: (world) =>
          text(world, W.carrying) === AGENT.nothing || flag(world, W.gaugeChecked),
      },
    ],
  },

  {
    id: STEP.approach,
    titleKey: `${T}.step.approach.title`,
    instructionKey: `${T}.step.approach.i`,
    hintKey: `${T}.step.approach.h`,
    points: 10,
    actions: [
      {
        id: 'a-approach',
        pointId: PT.atAttack,
        labelKey: `${T}.stn.attack`,
        skipWhen: (world) => text(world, W.location) === 'attack',
      },
    ],
  },

  {
    id: STEP.attack,
    titleKey: `${T}.step.attack.title`,
    instructionKey: `${T}.step.attack.i`,
    hintKey: `${T}.step.attack.h`,
    points: 20,
    focusPointIds: [PT.aimBase],
    // Deferred consequences: reaching the fight without the alarm raised is a
    // marked-down entry; reaching it after the incipient window has closed is
    // the fatal one.
    onEnterRuleIds: [RULE.tooLateToEnter, RULE.noAlarmFirst],
    actions: [
      {
        id: 'a-pin',
        pointId: PT.pullPin,
        labelKey: `${T}.pt.pullPin`,
        skipWhen: (world) => flag(world, W.pinPulled),
      },
      {
        id: 'a-aim',
        pointId: PT.aimBase,
        labelKey: `${T}.pt.aimBase`,
        continuous: {
          mode: 'hold',
          durationMs: 2000,
          decayPerSecond: 0.4,
          progressKey: W.aimProgress,
          targetPointId: PT.aimBase,
          targetRadius: 0.5,
        },
        effect: () => ({ [W.aimedAtBase]: true }),
      },
      {
        id: 'a-squeeze',
        pointId: PT.squeeze,
        labelKey: `${T}.pt.squeeze`,
        skipWhen: (world) => flag(world, W.discharging),
      },
      {
        id: 'a-sweep',
        pointId: PT.sweepArc,
        labelKey: `${T}.pt.sweepArc`,
        continuous: {
          mode: 'sweep',
          sweeps: 3,
          progressKey: W.sweepProgress,
          targetPointId: PT.sweepArc,
          targetRadius: 0.6,
        },
        effect: () => ({ [W.sweptFully]: true }),
      },
      {
        id: 'a-confirm',
        pointId: PT.confirmOut,
        labelKey: `${T}.pt.confirmOut`,
        effect: () => ({ [W.confirmed]: true }),
        // On the evacuate path nobody is asked to confirm a raging fire.
        skipWhen: (world) => flag(world, W.beyondIncipient),
      },
    ],
  },

  {
    id: STEP.evacuate,
    titleKey: `${T}.step.evacuate.title`,
    instructionKey: `${T}.step.evacuate.i`,
    hintKey: `${T}.step.evacuate.h`,
    points: 10,
    actions: [
      {
        id: 'a-evacuate',
        pointId: PT.atExit,
        labelKey: `${T}.stn.exit`,
        effect: () => ({ [W.evacuated]: true }),
      },
    ],
  },
]
