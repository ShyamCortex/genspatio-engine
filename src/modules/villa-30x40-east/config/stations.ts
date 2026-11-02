/**
 * WHERE YOU CAN STAND, derived from the rooms rather than typed out again.
 *
 * A standpoint per room, at the room's own centroid, clamped to the room's own
 * box, looking at whatever that room is worth looking at. Deriving them from
 * the architecture is the point: move a wall and the standpoint that stands in
 * that room moves with it, instead of ending up inside the new plaster and
 * failing the sweep test three commits later.
 *
 * The nav graph is authored by hand, because "which rooms open into which" is
 * a fact about the doors and not something a centroid knows.
 *
 * From Phase 2 these stop being the primary way to move and become named
 * bookmarks over the top of free walking. They keep earning their place: an
 * agent presenting to a client wants "show me bedroom 2" to be one tap, not a
 * walk up the stairs.
 */

import type { AABB, StationConfig, NavGraph } from '@engine/types/module'
import { buildArchitecture } from '@engine/architecture/build'
import type { BuiltRoom } from '@engine/architecture/build'
import { VILLA_ARCHITECTURE } from './architecture'

const BUILT = buildArchitecture(VILLA_ARCHITECTURE)
const ROOM = Object.fromEntries(BUILT.rooms.map((r) => [r.id, r])) as Record<string, BuiltRoom>

/**
 * The room box, floor to ceiling, as a standpoint clamp.
 *
 * The engine pads bounds by 0.4 m all round, so a room narrower than 0.8 m
 * would collapse to its centre. The lobby is 3 ft deep and does exactly that,
 * which is the right answer for a landing you stand in the middle of.
 */
const boundsOf = (room: BuiltRoom): AABB => room.aabb

/** Look at another room's centre, at eye height, from this one. */
const towards = (room: BuiltRoom, eye = 1.55): [number, number, number] => [
  room.centroid[0],
  room.centroid[1] + eye,
  room.centroid[2],
]

interface Spot {
  room: string
  /** Where this standpoint faces: another room, or an explicit point. */
  lookAt: string | [number, number, number]
  /** Where the floor switcher lands for this storey. */
  entry?: boolean
}

/**
 * Ground floor, then first. The `entry` flags are what the floor switcher
 * lands on: the hall downstairs and the lobby upstairs. The ground floor has
 * to say so, because the first standpoint the module declares is the gate, and
 * "show me the ground floor" must not walk you out of the house.
 */
const SPOTS: Spot[] = [
  // Standing in the living zone, facing the TV wall on the north.
  { room: 'hall', lookAt: [ROOM.hall.centroid[0], 1.5, ROOM.hall.aabb.min[2] + 0.3], entry: true },
  { room: 'bed1', lookAt: 'closet' },
  { room: 'closet', lookAt: 'toilet1' },
  { room: 'toilet1', lookAt: 'closet' },
  { room: 'kitchen', lookAt: 'hall' },
  { room: 'stairhall', lookAt: 'hall' },

  { room: 'lobby', lookAt: 'terrace', entry: true },
  { room: 'bed2', lookAt: 'toilet2' },
  { room: 'toilet2', lookAt: 'bed2' },
  { room: 'terrace', lookAt: 'sitout' },
  { room: 'sitout', lookAt: 'terrace' },
]

export const VILLA_STATIONS: StationConfig[] = SPOTS.map(({ room: id, lookAt, entry }) => {
  const room = ROOM[id]
  return {
    id,
    level: room.level,
    position: [room.centroid[0], room.y, room.centroid[2]],
    defaultLookAt: typeof lookAt === 'string' ? towards(ROOM[lookAt]) : lookAt,
    bounds: boundsOf(room),
    labelKey: room.nameKey,
    ...(entry ? { floorEntry: true } : {}),
  }
})

/**
 * Which rooms open into which — one entry per door or opening on the plan,
 * both ways. The single cross-storey edge is stairhall to lobby, and the
 * engine walks it along the stair's own flights.
 *
 * The hall is one room, so living, dining, kitchen and the foot of the stair
 * are all edges of the same node. That is the plan, not a simplification.
 */
export const VILLA_NAV: NavGraph = {
  // Ground
  hall: ['bed1', 'kitchen', 'stairhall'],
  bed1: ['hall', 'closet'],
  closet: ['bed1', 'toilet1'],
  toilet1: ['closet'],
  kitchen: ['hall'],
  stairhall: ['hall', 'lobby'],

  // First
  lobby: ['stairhall', 'bed2', 'terrace'],
  bed2: ['lobby', 'toilet2'],
  toilet2: ['bed2'],
  terrace: ['lobby', 'sitout'],
  sitout: ['terrace'],
}

/** The gate outside, for the arrival view. Not a room, so not derived. */
export const VILLA_ROOM_IDS = SPOTS.map((s) => s.room)
