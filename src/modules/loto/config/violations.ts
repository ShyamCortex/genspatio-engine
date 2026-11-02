/**
 * What happens when a trainee departs from the procedure — PURE DATA.
 *
 * Order matters: the machine fires the FIRST rule that matches, so these run
 * most-specific first. "You reached into live terminals" must beat "that was out
 * of order", because the trainee needs to be told the thing that would have
 * killed them, not the thing that lost them marks.
 *
 * Consequences are serious but not gory: a red frame, a sound, and a card that
 * explains why.
 */

import type { ViolationRule } from '@engine/types/module'
import { flag, text } from '@engine/types/world'
import { CARRY, PT, RULE, T, W } from './ids'

const touchingLivePart = (pointId: string | undefined): boolean =>
  pointId === PT.panelTerminals || pointId === PT.contactorTarget

export const RULES: ViolationRule[] = [
  {
    id: RULE.liveWork,
    trigger: 'action',
    // Reaching into the panel before the isolator has even been opened.
    when: (ctx) =>
      touchingLivePart(ctx.action?.pointId) &&
      text(ctx.world, W.carrying) !== CARRY.tester &&
      !flag(ctx.world, W.isolatorOpen),
    severity: 'fail',
    consequence: 'arcFlash',
    titleKey: `${T}.rule.liveWork.title`,
    explanationKey: `${T}.rule.liveWork.why`,
  },

  {
    id: RULE.arcFlash,
    trigger: 'action',
    // The isolator is open, but nobody has proved anything.
    when: (ctx) =>
      touchingLivePart(ctx.action?.pointId) &&
      text(ctx.world, W.carrying) !== CARRY.tester &&
      !flag(ctx.world, W.provenDead),
    severity: 'fail',
    consequence: 'arcFlash',
    titleKey: `${T}.rule.arcFlash.title`,
    explanationKey: `${T}.rule.arcFlash.why`,
  },

  {
    id: RULE.testerUnproven,
    trigger: 'action',
    // Probing the panel with a tester nobody has checked.
    when: (ctx) =>
      ctx.action?.pointId === PT.panelTerminals &&
      text(ctx.world, W.carrying) === CARRY.tester &&
      !flag(ctx.world, W.testerProvedBefore),
    severity: 'warn',
    consequence: 'warning',
    titleKey: `${T}.rule.testerUnproven.title`,
    explanationKey: `${T}.rule.testerUnproven.why`,
  },

  {
    id: RULE.lockBlocksIsolator,
    trigger: 'action',
    // Trying to close the isolator with a lock on it. Not a failure — the lock
    // physically stops you, and feeling that is the lesson.
    when: (ctx) =>
      ctx.action?.pointId === PT.isolatorHandle && flag(ctx.world, W.lockApplied),
    severity: 'warn',
    consequence: 'warning',
    titleKey: `${T}.rule.lockBlocksIsolator.title`,
    explanationKey: `${T}.rule.lockBlocksIsolator.why`,
  },

  {
    id: RULE.restartWhileLocked,
    trigger: 'action',
    when: (ctx) =>
      ctx.action?.pointId === PT.startButton && flag(ctx.world, W.lockApplied),
    severity: 'warn',
    consequence: 'warning',
    titleKey: `${T}.rule.restartWhileLocked.title`,
    explanationKey: `${T}.rule.restartWhileLocked.why`,
  },

  {
    id: RULE.outOfOrder,
    trigger: 'action',
    // The catch-all, and deliberately last.
    when: (ctx) => ctx.matchesOtherStep,
    severity: 'deduct',
    consequence: 'warning',
    titleKey: `${T}.rule.outOfOrder.title`,
    explanationKey: `${T}.rule.outOfOrder.why`,
  },

  // --- Deferred: these fire on arriving at the work step, not on a click ---
  {
    id: RULE.noLockWork,
    trigger: 'stepEnter',
    when: (ctx) => !flag(ctx.world, W.lockApplied),
    severity: 'fail',
    consequence: 'alarm',
    // Someone else finds an isolator that is merely switched off, and switches
    // it back on. This is the accident the padlock exists to prevent.
    effect: () => ({
      [W.energized]: true,
      [W.isolatorOpen]: false,
      [W.provenDead]: false,
      [W.motorRunning]: true,
      [W.reenergizedByOther]: true,
    }),
    titleKey: `${T}.rule.noLockWork.title`,
    explanationKey: `${T}.rule.noLockWork.why`,
  },

  {
    id: RULE.noTagWork,
    trigger: 'stepEnter',
    when: (ctx) => !flag(ctx.world, W.tagged),
    severity: 'deduct',
    consequence: 'warning',
    titleKey: `${T}.rule.noTagWork.title`,
    explanationKey: `${T}.rule.noTagWork.why`,
  },
]
