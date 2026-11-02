/**
 * A deliberately tiny procedure used to test the machine on its own.
 *
 * The LOTO module gets its own scenario tests. These exercise the *engine*:
 * ordering, skipping, rule precedence, deferred consequences, purity. Keeping
 * them on a synthetic config means a change to the training content can never
 * silently "fix" or break a machine test.
 */

import type { ModuleConfig } from '../types/module'
import { flag } from '../types/world'

export const P = {
  prep: 'prepPoint',
  isolate: 'isolatePoint',
  lock: 'lockPoint',
  work: 'workPoint',
  finish: 'finishPoint',
  inert: 'inertPoint',
} as const

export const RULE = {
  liveWork: 'live-work',
  unlockedWork: 'unlocked-work',
  outOfOrder: 'out-of-order',
} as const

export function makeConfig(overrides: Partial<ModuleConfig> = {}): ModuleConfig {
  const config: ModuleConfig = {
    id: 'fixture',
    titleKey: 't.title',
    subtitleKey: 't.subtitle',
    instituteLineKey: 't.institute',
    locales: { en: {}, te: {}, hi: {} },

    scene: { camera: { position: [0, 2, 6], target: [0, 0, 0], fov: 40 }, objects: [], renderers: {} },
    points: [],

    procedure: {
      initialWorld: {
        prepped: false,
        isolated: false,
        locked: false,
        danger: true,
        worked: false,
        done: false,
      },
      steps: [
        {
          id: 'prep',
          titleKey: 't.prep',
          instructionKey: 't.prep.i',
          hintKey: 't.prep.h',
          points: 10,
          actions: [{ id: 'a-prep', pointId: P.prep, labelKey: 't.a', effect: () => ({ prepped: true }) }],
        },
        {
          id: 'isolate',
          titleKey: 't.isolate',
          instructionKey: 't.isolate.i',
          hintKey: 't.isolate.h',
          points: 10,
          actions: [
            {
              id: 'a-isolate',
              pointId: P.isolate,
              labelKey: 't.a',
              // Isolating is what removes the hazard...
              effect: () => ({ isolated: true, danger: false }),
            },
          ],
        },
        {
          id: 'lock',
          titleKey: 't.lock',
          instructionKey: 't.lock.i',
          hintKey: 't.lock.h',
          points: 10,
          actions: [
            {
              id: 'a-lock',
              // ...and locking is what keeps it removed. Two separate things,
              // which is exactly why skipping the lock has to stay possible.
              pointId: P.lock,
              labelKey: 't.a',
              effect: () => ({ locked: true }),
            },
          ],
        },
        {
          id: 'work',
          titleKey: 't.work',
          instructionKey: 't.work.i',
          hintKey: 't.work.h',
          points: 20,
          onEnterRuleIds: [RULE.unlockedWork],
          actions: [
            { id: 'a-work', pointId: P.work, labelKey: 't.a', effect: () => ({ worked: true }) },
            { id: 'a-finish', pointId: P.finish, labelKey: 't.a', effect: () => ({ done: true }) },
          ],
        },
      ],
      rules: [
        {
          id: RULE.liveWork,
          trigger: 'action',
          when: (ctx) => ctx.action?.pointId === P.work && flag(ctx.world, 'danger'),
          severity: 'fail',
          consequence: 'arcFlash',
          titleKey: 't.liveWork',
          explanationKey: 't.liveWork.why',
        },
        {
          id: RULE.unlockedWork,
          trigger: 'stepEnter',
          when: (ctx) => !flag(ctx.world, 'locked'),
          severity: 'fail',
          consequence: 'alarm',
          titleKey: 't.unlocked',
          explanationKey: 't.unlocked.why',
        },
        {
          id: RULE.outOfOrder,
          trigger: 'action',
          when: (ctx) => ctx.matchesOtherStep,
          severity: 'deduct',
          penalty: 5,
          titleKey: 't.order',
          explanationKey: 't.order.why',
        },
      ],
    },

    quiz: [],
    scoring: {
      total: 100,
      procedureWeight: 80,
      quizWeight: 20,
      hintPenalty: 2,
      penaltyBySeverity: { fail: 25, deduct: 10, warn: 0 },
      failEndsAttempt: true,
      failedAttemptScore: 'computed',
      passMark: 70,
    },
  }

  return { ...config, ...overrides }
}

/** The correct order, as a list of point ids. */
export const HAPPY_PATH = [P.prep, P.isolate, P.lock, P.work, P.finish]

export const act = (pointId: string, at = 0) => ({ pointId, at })
