/**
 * The invisible boxes that make a room hoverable.
 *
 * One transparent box per room, INSET slightly and drawn BACK-side. That
 * combination is the whole trick:
 *
 *   - back-side, because you are standing inside the box, and a ray leaving
 *     the camera only ever meets its far wall from behind;
 *   - inset, because the room's far wall and the room's polygon edge are the
 *     same plane, so without the inset the ray hits plaster and volume at the
 *     same distance and the winner is undefined;
 *   - transparent with no depth write, so it is a hit target and never a
 *     pixel.
 *
 * The consequence is the behaviour you want without a second raycast pass:
 * point anywhere in a room and you get the room, unless something nearer —
 * a tagged object, a piece of placed furniture — is in the way, in which case
 * that wins simply by being closer.
 *
 * Only the CURRENT storey's rooms are mounted. Otherwise the terrace box would
 * sit over the living room and answer for it.
 */

import { useMemo } from 'react'
import * as THREE from 'three'
import type { ThreeEvent } from '@react-three/fiber'
import type { ModuleConfig } from '../types/module'
import { useT } from '../i18n/I18nProvider'
import { roomsOf } from '../architecture/derive'
import { boxGeometry } from '../scene/geometry'
import { roomCard } from './info'
import { infoState } from './infoStore'

/** How far inside the finished faces the hover box sits, metres. */
const INSET = 0.06

export function RoomVolumes({ config, level }: { config: ModuleConfig; level: string | null }) {
  const t = useT()
  const rooms = roomsOf(config)

  const material = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.BackSide,
      }),
    [],
  )

  const boxes = useMemo(
    () =>
      rooms
        .filter((room) => !level || room.level === level)
        .map((room) => {
          const size: [number, number, number] = [
            Math.max(0.1, room.aabb.max[0] - room.aabb.min[0] - INSET * 2),
            Math.max(0.1, room.aabb.max[1] - room.aabb.min[1] - INSET * 2),
            Math.max(0.1, room.aabb.max[2] - room.aabb.min[2] - INSET * 2),
          ]
          const position: [number, number, number] = [
            (room.aabb.min[0] + room.aabb.max[0]) / 2,
            (room.aabb.min[1] + room.aabb.max[1]) / 2,
            (room.aabb.min[2] + room.aabb.max[2]) / 2,
          ]
          return { room, size, position }
        }),
    [rooms, level],
  )

  if (boxes.length === 0) return null

  return (
    <group name="room-volumes" userData={{ noCollide: true }}>
      {boxes.map(({ room, size, position }) => {
        const card = roomCard(room, t)
        const set = (e: ThreeEvent<PointerEvent>, pinned: boolean) => {
          e.stopPropagation()
          infoState().show(room.id, card, e.clientX, e.clientY, pinned)
        }
        return (
          <mesh
            key={room.id}
            name={`room:${room.id}`}
            geometry={boxGeometry()}
            material={material}
            position={position}
            scale={size}
            // A tap has no hover to end it, so it pins; a mouse just tracks.
            onPointerDown={(e) => set(e, e.pointerType !== 'mouse')}
            onPointerMove={(e) => {
              if (e.pointerType !== 'mouse') return
              e.stopPropagation()
              if (infoState().targetId === room.id) infoState().moveTo(e.clientX, e.clientY)
              else infoState().show(room.id, card, e.clientX, e.clientY)
            }}
            onPointerOut={() => infoState().clear(room.id)}
          />
        )
      })}
    </group>
  )
}
