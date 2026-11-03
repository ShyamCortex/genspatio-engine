/**
 * The room's moves — what a trainee CAN do in LOTO's room, and how to tell
 * which written step is asking for one.
 *
 * Phase 2 reuses LOTO's room unchanged (objects, standpoints, colliders,
 * renderers), so the Generator cannot invent new things to touch. It can only
 * choose, from what the room already lets you do, the things the SOP asks for.
 * A "move" is one such thing, cut straight out of `src/spec/loto.spec.json` by
 * step and action id: "press STOP", "open the isolator", "fit the hasp and
 * padlock", "prove the tester, test the panel, prove it again"...
 *
 * Nothing about a move is typed in again here. Its actions, points, effects and
 * world keys are READ from the LOTO spec, and the assets it touches are derived
 * (action -> point -> object -> renderer -> catalog id), so the catalog, the
 * spec and this table cannot quietly disagree: moves.test.ts checks it.
 *
 * What IS written here is judgement: which words in a step mean which move.
 * That is a small, ordered table of patterns on the step's verb and sentence.
 * It is deliberately narrow. A step that matches nothing is not forced onto
 * the nearest move; it is handed back and flagged for a human (plan.ts).
 *
 * Pure: no I/O, no clock.
 */

import { ModuleSpecSchema } from '../../src/spec/schema'
import type { ModuleSpec } from '../../src/spec/schema'
import lotoSpecJson from '../../src/spec/loto.spec.json'

/** LOTO's procedure as a spec: the room's data and the source of every move. */
export const ROOM: ModuleSpec = ModuleSpecSchema.parse(lotoSpecJson)
export const ROOM_MODULE = 'loto'

export type MoveId =
  | 'notifyStart'
  | 'stop'
  | 'isolate'
  | 'lock'
  | 'tag'
  | 'verify'
  | 'unlock'
  | 'notifyEnd'

export interface Move {
  id: MoveId
  /** In plain words, for the review file and the asset-search prompt. */
  summary: string
  /** The LOTO step this move is cut from. */
  roomStepId: string
  /** The LOTO actions it keeps, in order. */
  actionIds: string[]
  /**
   * Whether a language-model suggestion alone may claim this move. Only the
   * moves that are one unambiguous click on one named thing. Locking, tagging,
   * testing and unlocking handle safety devices: they need the SOP's own words
   * (the patterns below), never a model's guess.
   */
  llmClaimable: boolean
  /** The step's verb (base form, lower case) must match. */
  verb: RegExp
  /** If given, "<verb> <action sentence>" must also match. */
  text?: RegExp
}

/** Words that say the work is finished and people can come back. */
const FINISHED = /\b(complete|completed|finished|ready for use|restored|back in service|resumed?)\b/

export const MOVES: Move[] = [
  {
    id: 'unlock',
    summary: 'Take the lock (and hasp) off the isolator and close it again',
    roomStepId: 'restore',
    actionIds: ['a-tag-remove', 'a-lock-remove', 'a-hasp-remove', 'a-reclose'],
    llmClaimable: false,
    verb: /^(remove|unlock|release|take off|re-?energi[sz]e|restore)/,
    text: /\b(lock|locks|lockout|tag|tags|unlock|re-?energi[sz]e\w*)\b/,
  },
  {
    id: 'lock',
    summary: 'Fit the hasp and apply the padlock to the isolator',
    roomStepId: 'lock',
    actionIds: ['a-hasp-pick', 'a-hasp-fit', 'a-lock-pick', 'a-lock-fit'],
    llmClaimable: false,
    verb: /^(lock|apply|fit|attach|padlock)/,
    text: /\b(lock|locks|locked|lockout|padlock|padlocks)\b/,
  },
  {
    id: 'tag',
    summary: 'Hang a danger tag on the isolator',
    roomStepId: 'tag',
    actionIds: ['a-tag-pick', 'a-tag-fit'],
    llmClaimable: false,
    verb: /^(tag|attach|hang|apply|affix|fit)/,
    text: /\b(tag|tags|tagout)\b/,
  },
  {
    id: 'verify',
    summary: 'Prove the tester, test the panel terminals, prove the tester again',
    roomStepId: 'testDead',
    actionIds: ['a-tester-pick', 'a-prove-before', 'a-test-panel', 'a-prove-after'],
    llmClaimable: false,
    verb: /^(verify|test|prove|confirm|ensure|check)/,
    text: /\b(isolation|isolated|dead|de-?energi[sz]ed|disconnected|will not operate)\b/,
  },
  {
    id: 'isolate',
    summary: 'Turn the main isolator to OFF',
    roomStepId: 'isolate',
    actionIds: ['a-isolate'],
    llmClaimable: true,
    verb: /^(de-?activate|isolate|open|disconnect|switch off|turn off|operate)/,
    text: /\b(isolat\w*|energy sources?|supply|disconnect\w*)\b/,
  },
  {
    id: 'stop',
    summary: 'Press STOP at the push-button station',
    roomStepId: 'stop',
    actionIds: ['a-stop'],
    llmClaimable: true,
    verb: /^(shut ?down|stop|switch off|turn off|power down)/,
    text: /\b(machine|equipment|motor|operating|stopping)\b/,
  },
  {
    id: 'notifyStart',
    summary: 'Put up the notice that the machine is going off',
    roomStepId: 'notify',
    actionIds: ['a-notify'],
    llmClaimable: true,
    verb: /^(notify|inform|tell|advise|alert)/,
  },
  {
    id: 'notifyEnd',
    summary: 'Give the all-clear to the co-worker',
    roomStepId: 'restore',
    actionIds: ['a-all-clear'],
    llmClaimable: true,
    // Never matched by the table: a notify step is `notifyEnd` instead of
    // `notifyStart` when its sentence says the work is finished (see classify).
    verb: /^(?!)/,
  },
]

export const moveById = (id: MoveId): Move => {
  const move = MOVES.find((m) => m.id === id)
  if (!move) throw new Error(`no such move: ${id}`)
  return move
}

/** One lower-case string to match patterns against: "<verb> <sentence>". */
const phrase = (step: { verb: string; action: string }) =>
  `${step.verb} ${step.action}`.toLowerCase().replace(/\s+/g, ' ')

/**
 * Which move a written step asks for, by its own words — or null.
 * The table is walked in order and the first move whose verb AND sentence both
 * match wins. A "notify" step becomes the closing all-clear when its sentence
 * says the work is done, the opening notice otherwise.
 */
export function classify(step: { verb: string; action: string }): MoveId | null {
  const verb = step.verb.toLowerCase().trim()
  const text = phrase(step)
  for (const move of MOVES) {
    if (!move.verb.test(verb)) continue
    if (move.text && !move.text.test(text)) continue
    return move.id === 'notifyStart' && FINISHED.test(text) ? 'notifyEnd' : move.id
  }
  return null
}

// ---------------------------------------------------------------------------
// What a move touches, read from the room
// ---------------------------------------------------------------------------

const actionsById = new Map(ROOM.procedure.steps.flatMap((s) => s.actions.map((a) => [a.id, a] as const)))
const pointsById = new Map(ROOM.points.map((p) => [p.id, p]))
const objectsById = new Map(ROOM.scene.objects.map((o) => [o.id, o]))

export function roomAction(actionId: string) {
  const action = actionsById.get(actionId)
  if (!action) throw new Error(`the room has no action "${actionId}"`)
  return action
}

/** Point ids a move's actions click (primary and alternative). */
export function movePointIds(move: Move): string[] {
  const ids = move.actionIds.flatMap((id) => {
    const a = roomAction(id)
    return [a.pointId, ...(a.altPointIds ?? [])]
  })
  return [...new Set(ids)]
}

/** Catalog ids (`loto/<renderer>`) of the assets a move's points sit on. */
export function moveAssetIds(move: Move): string[] {
  const ids = movePointIds(move).map((pointId) => {
    const point = pointsById.get(pointId)
    const object = point && objectsById.get(point.objectId)
    if (!object) throw new Error(`move ${move.id}: point "${pointId}" has no object in the room`)
    return `${ROOM_MODULE}/${object.renderer}`
  })
  return [...new Set(ids)]
}

/** Moves that act on a catalog asset. An asset can serve several moves. */
export function movesForAsset(assetId: string): MoveId[] {
  return MOVES.filter((m) => moveAssetIds(m).includes(assetId)).map((m) => m.id)
}
