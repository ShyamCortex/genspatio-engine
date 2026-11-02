/**
 * What goes wrong, and what it teaches. Ordered most-specific first — the
 * first matching rule wins, so "you are fighting a fire that is past
 * fighting" must be found before "that was out of order".
 *
 * The hazard-triggered rules carry no `when` logic of their own: the
 * threshold crossing in hazards.ts is the condition, these are the cards.
 */

import type { ViolationRule } from '@engine/types/module'
import { flag } from '@engine/types/world'
import { ARRIVAL_POINT_IDS, FIGHT_POINT_IDS } from './points'
import { PT, RULE, T, W } from './ids'

export const RULES: ViolationRule[] = [
  // --- Fired by hazard thresholds -------------------------------------------
  {
    id: RULE.conduction,
    trigger: 'hazard',
    when: () => true,
    severity: 'fail',
    consequence: 'arcFlash',
    titleKey: `${T}.rule.conduction.title`,
    explanationKey: `${T}.rule.conduction.why`,
  },
  {
    id: RULE.fireSpread,
    trigger: 'hazard',
    when: () => true,
    severity: 'fail',
    consequence: 'alarm',
    titleKey: `${T}.rule.fireSpread.title`,
    explanationKey: `${T}.rule.fireSpread.why`,
  },
  {
    id: RULE.extinguisherFailed,
    trigger: 'hazard',
    when: () => true,
    severity: 'warn',
    consequence: 'warning',
    titleKey: `${T}.rule.extinguisherFailed.title`,
    explanationKey: `${T}.rule.extinguisherFailed.why`,
  },
  {
    id: RULE.beyondIncipient,
    trigger: 'hazard',
    when: () => true,
    severity: 'warn',
    consequence: 'alarm',
    titleKey: `${T}.rule.beyondIncipient.title`,
    explanationKey: `${T}.rule.beyondIncipient.why`,
  },
  {
    id: RULE.wrongAgentDead,
    trigger: 'hazard',
    when: () => true,
    severity: 'warn',
    consequence: 'warning',
    titleKey: `${T}.rule.wrongAgentDead.title`,
    explanationKey: `${T}.rule.wrongAgentDead.why`,
  },

  // --- Clicked consequences ---------------------------------------------------
  {
    id: RULE.tooLateToFight,
    trigger: 'action',
    when: (ctx) =>
      flag(ctx.world, W.beyondIncipient) &&
      !flag(ctx.world, W.fireOut) &&
      FIGHT_POINT_IDS.has(ctx.action?.pointId ?? ''),
    severity: 'fail',
    consequence: 'alarm',
    titleKey: `${T}.rule.tooLate.title`,
    explanationKey: `${T}.rule.tooLate.why`,
  },
  {
    id: RULE.escapeBlocked,
    trigger: 'action',
    when: (ctx) =>
      ctx.action?.pointId === PT.atFarSide && !flag(ctx.world, W.fireOut),
    severity: 'fail',
    consequence: 'alarm',
    titleKey: `${T}.rule.escapeBlocked.title`,
    explanationKey: `${T}.rule.escapeBlocked.why`,
  },
  {
    id: RULE.outOfOrder,
    trigger: 'action',
    when: (ctx) =>
      ctx.matchesOtherStep && !ARRIVAL_POINT_IDS.has(ctx.action?.pointId ?? ''),
    severity: 'deduct',
    penalty: 5,
    titleKey: `${T}.rule.outOfOrder.title`,
    explanationKey: `${T}.rule.outOfOrder.why`,
  },

  // --- Deferred consequences (step entry) --------------------------------------
  {
    id: RULE.tooLateToEnter,
    trigger: 'stepEnter',
    when: (ctx) => flag(ctx.world, W.beyondIncipient) && !flag(ctx.world, W.fireOut),
    severity: 'fail',
    consequence: 'alarm',
    titleKey: `${T}.rule.tooLate.title`,
    explanationKey: `${T}.rule.tooLate.why`,
  },
  {
    id: RULE.noAlarmFirst,
    trigger: 'stepEnter',
    when: (ctx) => !flag(ctx.world, W.alarmRaised) && !flag(ctx.world, W.noAlarmNoted),
    severity: 'deduct',
    penalty: 10,
    effect: () => ({ [W.noAlarmNoted]: true }),
    titleKey: `${T}.rule.noAlarm.title`,
    explanationKey: `${T}.rule.noAlarm.why`,
  },
]
