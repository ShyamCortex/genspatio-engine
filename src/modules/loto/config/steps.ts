/**
 * The procedure — PURE DATA.
 *
 * Eight steps, twenty actions. Picking a tool up is an action in its own right,
 * because "fetch the padlock" is a thing a trainee is marked on and a thing
 * Learn mode has to be able to point an arrow at.
 *
 * Step weights are not equal: proving dead and locking off carry most of the
 * marks, because they are what the trade actually gets killed by.
 */

import type { ProcedureStep } from '@engine/types/module'
import { flag } from '@engine/types/world'
import { CARRY, PT, RULE, STEP, T, W } from './ids'

export const STEPS: ProcedureStep[] = [
  {
    id: STEP.notify,
    titleKey: `${T}.step.notify.title`,
    instructionKey: `${T}.step.notify.instruction`,
    hintKey: `${T}.step.notify.hint`,
    points: 5,
    focusPointIds: [PT.notice],
    actions: [
      {
        id: 'a-notify',
        pointId: PT.notice,
        labelKey: `${T}.action.notify`,
        effect: () => ({ [W.notified]: true }),
      },
    ],
  },

  {
    id: STEP.stop,
    titleKey: `${T}.step.stop.title`,
    instructionKey: `${T}.step.stop.instruction`,
    hintKey: `${T}.step.stop.hint`,
    points: 5,
    focusPointIds: [PT.stopButton],
    actions: [
      {
        id: 'a-stop',
        pointId: PT.stopButton,
        labelKey: `${T}.action.stop`,
        effect: () => ({ [W.motorRunning]: false }),
      },
    ],
  },

  {
    id: STEP.isolate,
    titleKey: `${T}.step.isolate.title`,
    instructionKey: `${T}.step.isolate.instruction`,
    hintKey: `${T}.step.isolate.hint`,
    points: 10,
    focusPointIds: [PT.isolatorHandle],
    actions: [
      {
        id: 'a-isolate',
        pointId: PT.isolatorHandle,
        labelKey: `${T}.action.isolate`,
        // Note what this does NOT set: provenDead. Opening the isolator changes
        // a switch position. It does not prove anything.
        effect: () => ({ [W.isolatorOpen]: true, [W.energized]: false }),
      },
    ],
  },

  {
    id: STEP.lock,
    titleKey: `${T}.step.lock.title`,
    instructionKey: `${T}.step.lock.instruction`,
    hintKey: `${T}.step.lock.hint`,
    points: 20,
    // Threading a hasp and a padlock is precision clicking: sway off.
    steadyCamera: true,
    focusPointIds: [PT.haspPickup, PT.haspTarget, PT.padlockPickup, PT.padlockTarget],
    actions: [
      {
        id: 'a-hasp-pick',
        pointId: PT.haspPickup,
        labelKey: `${T}.action.haspPickup`,
        effect: () => ({ [W.carrying]: CARRY.hasp }),
      },
      {
        id: 'a-hasp-fit',
        pointId: PT.haspTarget,
        labelKey: `${T}.action.haspFit`,
        effect: () => ({ [W.haspFitted]: true, [W.carrying]: CARRY.nothing }),
      },
      {
        id: 'a-lock-pick',
        pointId: PT.padlockPickup,
        labelKey: `${T}.action.padlockPickup`,
        effect: () => ({ [W.carrying]: CARRY.padlock }),
      },
      {
        id: 'a-lock-fit',
        pointId: PT.padlockTarget,
        labelKey: `${T}.action.padlockFit`,
        effect: () => ({ [W.lockApplied]: true, [W.carrying]: CARRY.nothing }),
      },
    ],
  },

  {
    id: STEP.tag,
    titleKey: `${T}.step.tag.title`,
    instructionKey: `${T}.step.tag.instruction`,
    hintKey: `${T}.step.tag.hint`,
    points: 10,
    focusPointIds: [PT.tagPickup, PT.tagTarget],
    actions: [
      {
        id: 'a-tag-pick',
        pointId: PT.tagPickup,
        labelKey: `${T}.action.tagPickup`,
        effect: () => ({ [W.carrying]: CARRY.tag }),
      },
      {
        id: 'a-tag-fit',
        pointId: PT.tagTarget,
        labelKey: `${T}.action.tagFit`,
        effect: () => ({ [W.tagged]: true, [W.carrying]: CARRY.nothing }),
      },
    ],
  },

  {
    id: STEP.testDead,
    titleKey: `${T}.step.testDead.title`,
    instructionKey: `${T}.step.testDead.instruction`,
    hintKey: `${T}.step.testDead.hint`,
    points: 25,
    // Probe tips on terminal studs: the steadiest hands in the procedure.
    steadyCamera: true,
    focusPointIds: [PT.testerPickup, PT.provingTerminals, PT.panelTerminals],
    actions: [
      {
        id: 'a-tester-pick',
        pointId: PT.testerPickup,
        labelKey: `${T}.action.testerPickup`,
        effect: () => ({ [W.carrying]: CARRY.tester }),
      },
      {
        id: 'a-prove-before',
        pointId: PT.provingTerminals,
        labelKey: `${T}.action.proveBefore`,
        effect: () => ({ [W.testerProvedBefore]: true }),
      },
      {
        id: 'a-test-panel',
        pointId: PT.panelTerminals,
        labelKey: `${T}.action.testPanel`,
        // This — and only this — is what makes the circuit proven dead.
        effect: () => ({ [W.provenDead]: true }),
      },
      {
        id: 'a-prove-after',
        pointId: PT.provingTerminals,
        labelKey: `${T}.action.proveAfter`,
        effect: () => ({ [W.testerProvedAfter]: true, [W.carrying]: CARRY.nothing }),
      },
    ],
  },

  {
    id: STEP.work,
    titleKey: `${T}.step.work.title`,
    instructionKey: `${T}.step.work.instruction`,
    hintKey: `${T}.step.work.hint`,
    points: 5,
    focusPointIds: [PT.contactorTarget],
    // Everything that can go wrong without you touching anything happens here.
    onEnterRuleIds: [RULE.noLockWork, RULE.noTagWork],
    actions: [
      {
        id: 'a-work',
        pointId: PT.contactorTarget,
        labelKey: `${T}.action.work`,
        effect: () => ({ [W.workDone]: true }),
      },
    ],
  },

  {
    id: STEP.restore,
    titleKey: `${T}.step.restore.title`,
    instructionKey: `${T}.step.restore.instruction`,
    hintKey: `${T}.step.restore.hint`,
    points: 20,
    focusPointIds: [
      PT.tagTarget,
      PT.padlockTarget,
      PT.haspTarget,
      PT.isolatorHandle,
      PT.startButton,
      PT.allClear,
    ],
    actions: [
      // Hand-back only asks for what is actually there. A trainee who skipped
      // the tag or the lock must not be stuck being told to remove one.
      {
        id: 'a-tag-remove',
        pointId: PT.tagTarget,
        labelKey: `${T}.action.tagRemove`,
        skipWhen: (w) => !flag(w, W.tagged),
        effect: () => ({ [W.tagged]: false }),
      },
      {
        id: 'a-lock-remove',
        pointId: PT.padlockTarget,
        labelKey: `${T}.action.padlockRemove`,
        skipWhen: (w) => !flag(w, W.lockApplied),
        effect: () => ({ [W.lockApplied]: false }),
      },
      {
        id: 'a-hasp-remove',
        pointId: PT.haspTarget,
        labelKey: `${T}.action.haspRemove`,
        skipWhen: (w) => !flag(w, W.haspFitted),
        effect: () => ({ [W.haspFitted]: false }),
      },
      {
        id: 'a-reclose',
        pointId: PT.isolatorHandle,
        labelKey: `${T}.action.reclose`,
        // Closing the isolator makes everything live again, so the proof of
        // dead expires with it.
        effect: () => ({
          [W.isolatorOpen]: false,
          [W.energized]: true,
          [W.provenDead]: false,
          [W.testerProvedBefore]: false,
          [W.testerProvedAfter]: false,
        }),
      },
      {
        id: 'a-restart',
        pointId: PT.startButton,
        labelKey: `${T}.action.restart`,
        effect: () => ({ [W.motorRunning]: true }),
      },
      {
        id: 'a-all-clear',
        pointId: PT.allClear,
        labelKey: `${T}.action.allClear`,
        effect: () => ({ [W.allClear]: true }),
      },
    ],
  },
]

export const INITIAL_WORLD = {
  [W.notified]: false,
  [W.motorRunning]: true,
  [W.isolatorOpen]: false,
  [W.energized]: true,
  [W.haspFitted]: false,
  [W.lockApplied]: false,
  [W.tagged]: false,
  [W.carrying]: CARRY.nothing,
  [W.testerProvedBefore]: false,
  [W.provenDead]: false,
  [W.testerProvedAfter]: false,
  [W.workDone]: false,
  [W.allClear]: false,
  [W.reenergizedByOther]: false,
}
