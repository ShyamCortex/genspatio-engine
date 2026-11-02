/**
 * The fire, and everything else that happens between clicks.
 *
 * All of the module's "teeth" live here as plain numbers the engine tick
 * advances. Nothing below is a physics model — it is bookkeeping with
 * thresholds, tuned so the timings teach:
 *
 *  - unfought, the fire leaves the incipient stage in about 43 seconds, and
 *    the correct answer flips from fight to evacuate;
 *  - conduction up a water or foam jet into a live panel is effectively
 *    instant;
 *  - an unchecked cylinder dies about 2.5 seconds into its discharge.
 */

import type { HazardConfig } from '@engine/types/module'
import type { World } from '@engine/types/world'
import { flag, num, text } from '@engine/types/world'
import { AGENT, RULE, W } from './ids'

const carryingWrongAgent = (world: World): boolean => {
  const agent = text(world, W.carrying)
  return agent === AGENT.water || agent === AGENT.foam
}

const carryingCorrectAgent = (world: World): boolean => {
  const agent = text(world, W.carrying)
  return agent === AGENT.co2 || agent === AGENT.powder
}

/** Agent is actually reaching the base of the fire and able to act on it. */
const suppressing = (world: World): boolean =>
  flag(world, W.discharging) &&
  !flag(world, W.pressureFailed) &&
  !flag(world, W.agentEmpty) &&
  carryingCorrectAgent(world) &&
  flag(world, W.aimedAtBase) &&
  text(world, W.location) === 'attack'

export const HAZARDS: HazardConfig[] = [
  {
    id: 'fire',
    key: W.fireIntensity,
    min: 0,
    max: 100,
    activeWhen: (world) => flag(world, W.ignited) && !flag(world, W.fireOut),
    // Growth is slow while incipient, faster once established. Suppression
    // strengthens as the sweep widens — a fixed jet knocks down less than a
    // swept one, which is the whole point of the S in PASS.
    rate: (world) => {
      if (suppressing(world)) return -(1.5 + 5 * num(world, W.sweepProgress))
      return flag(world, W.beyondIncipient) ? 2.5 : 1.2
    },
    thresholds: [
      {
        id: 'beyond',
        at: 60,
        effect: () => ({ [W.beyondIncipient]: true }),
        // The single best teaching moment in the module: from here on the
        // right answer is the exit, and the card says so.
        ruleId: RULE.beyondIncipient,
      },
      { id: 'spread', at: 100, ruleId: RULE.fireSpread },
      {
        id: 'out',
        at: 1.5,
        direction: 'falling',
        effect: () => ({ [W.fireOut]: true, [W.ignited]: false }),
      },
    ],
  },

  {
    id: 'agent',
    key: W.agentLevel,
    min: 0,
    activeWhen: (world) =>
      flag(world, W.discharging) && !flag(world, W.pressureFailed) && !flag(world, W.agentEmpty),
    rate: () => -6,
    thresholds: [
      {
        id: 'empty',
        at: 2,
        direction: 'falling',
        effect: () => ({ [W.agentEmpty]: true, [W.discharging]: false }),
      },
    ],
  },

  {
    // The gauge-check lesson: a cylinder nobody inspected dies mid-use.
    id: 'fault',
    key: W.faultTime,
    min: 0,
    activeWhen: (world) =>
      flag(world, W.discharging) && !flag(world, W.gaugeChecked) && !flag(world, W.pressureFailed),
    rate: () => 1,
    thresholds: [
      {
        id: 'die',
        at: 2.5,
        effect: () => ({ [W.pressureFailed]: true, [W.discharging]: false }),
        ruleId: RULE.extinguisherFailed,
      },
    ],
  },

  {
    // Water or foam onto live equipment: the jet is a conductor.
    id: 'conduction',
    key: W.conductionRisk,
    min: 0,
    activeWhen: (world) =>
      flag(world, W.discharging) && carryingWrongAgent(world) && flag(world, W.energized),
    rate: () => 400,
    thresholds: [{ id: 'zap', at: 10, ruleId: RULE.conduction }],
  },

  {
    // The same jet onto ISOLATED equipment conducts nothing — but it is still
    // the wrong agent, it suppresses nothing, and the card says why.
    id: 'wrongUse',
    key: W.wrongUseTime,
    min: 0,
    activeWhen: (world) =>
      flag(world, W.discharging) && carryingWrongAgent(world) && !flag(world, W.energized),
    rate: () => 1,
    thresholds: [{ id: 'notice', at: 1, ruleId: RULE.wrongAgentDead }],
  },
]
