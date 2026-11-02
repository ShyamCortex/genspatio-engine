/**
 * DOORS THAT MOVE.
 *
 * A generic engine capability driven entirely by config: an opening that says
 * `opens: 'proximity'` swings as someone approaches and closes itself behind
 * them; one that says `opens: 'interact'` waits to be clicked or to be told to
 * open by the entry transition. An opening that says neither is scenery and
 * never reaches this layer at all.
 *
 * The hinge maths is in build.ts (`doorLeafPose`, pure and tested). What is
 * here is the part that needs a clock and a camera: how open each leaf should
 * be right now, and how quickly it gets there.
 *
 * A SOFT SWING, not a linear one. A real door has mass: it starts slowly,
 * runs, and eases into its stop. One critically-damped spring per leaf costs
 * nothing and is the difference between a door and a windscreen wiper.
 */

import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import type { ModuleConfig } from '../types/module'
import { useWalkStore } from '../state/walkStore'
import { playDoorEvent } from '../audio/mixer'
import { doorLeafPose, type BuiltDoor, type Panel } from './build'
import { architectureOf } from './derive'
import { ARCH_FALLBACK, ARCH_TILE_M, archMaterial, panelGeometry } from './ArchitectureLayer'

/** Seconds for a leaf to travel most of its swing. */
const SWING_S = 0.85
/** Openness past which the latch sound has already played. */
const SOUND_AT = 0.06

interface LeafState {
  openness: number
  target: number
  /** Seconds since the trigger last cleared, for the auto-close delay. */
  clearFor: number
  sounded: boolean
}

export function DoorLayer({ config }: { config: ModuleConfig }) {
  const camera = useThree((s) => s.camera)
  const built = architectureOf(config)
  const transition = useWalkStore((s) => s.transition)

  const doors = useMemo(
    () => (built?.doors ?? []).filter((d) => d.opens !== 'never'),
    [built],
  )
  const panels = useMemo(() => {
    const byId = new Map<string, Panel>()
    for (const p of built?.panels ?? []) byId.set(p.id, p)
    return byId
  }, [built])

  const meshes = useRef(new Map<string, THREE.Mesh>())
  const leaves = useRef(new Map<string, LeafState>())

  useEffect(() => {
    for (const door of doors) {
      if (!leaves.current.has(door.id)) {
        leaves.current.set(door.id, { openness: 0, target: 0, clearFor: 0, sounded: false })
      }
    }
  }, [doors])

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.1)
    // The entry transition drives the front door: it starts opening a little
    // after the dolly does, so the camera is already moving toward a door that
    // is already moving, rather than arriving at one that then remembers to.
    const entering = transition === 'entering'

    for (const door of doors) {
      const leaf = leaves.current.get(door.id)
      const mesh = meshes.current.get(door.id)
      if (!leaf || !mesh) continue

      const near =
        camera.position.distanceTo(
          new THREE.Vector3(door.centre[0], camera.position.y, door.centre[2]),
        ) < door.radius

      // Proximity opens anything that asked for it. The front door also
      // answers to the scripted entry, which is the only thing 'interact'
      // means until someone clicks it.
      const wanted = door.opens === 'proximity' ? near : entering || near
      if (wanted) {
        leaf.target = 1
        leaf.clearFor = 0
      } else if (door.autoCloseS > 0) {
        leaf.clearFor += delta
        if (leaf.clearFor >= door.autoCloseS) leaf.target = 0
      }

      const k = 1 - Math.exp((-delta / SWING_S) * 4)
      leaf.openness += (leaf.target - leaf.openness) * k

      if (leaf.target === 1 && !leaf.sounded && leaf.openness > SOUND_AT) {
        playDoorEvent(config, door.id, door.centre)
        leaf.sounded = true
      }
      if (leaf.target === 0 && leaf.openness < SOUND_AT) leaf.sounded = false

      const pose = doorLeafPose(door, leaf.openness)
      mesh.position.set(...pose.position)
      mesh.rotation.y = pose.rotationY
    }
  })

  if (!built || doors.length === 0) return null

  return (
    <group name="doors">
      {doors.map((door) => {
        const panel = panels.get(door.leafId)
        if (!panel) return null
        return (
          <Leaf
            key={door.id}
            door={door}
            panel={panel}
            config={config}
            register={(mesh) => {
              if (mesh) meshes.current.set(door.id, mesh)
              else meshes.current.delete(door.id)
            }}
          />
        )
      })}
    </group>
  )
}

function Leaf({
  door,
  panel,
  config,
  register,
}: {
  door: BuiltDoor
  panel: Panel
  config: ModuleConfig
  register: (mesh: THREE.Mesh | null) => void
}) {
  const def = config.architecture?.materials?.[panel.material] ?? ARCH_FALLBACK
  const geometry = useMemo(
    () => panelGeometry(panel, def.tileM ?? ARCH_TILE_M, true),
    [panel, def.tileM],
  )
  useEffect(() => () => geometry.dispose(), [geometry])
  const material = useMemo(() => archMaterial(def), [def])

  const pose = doorLeafPose(door, 0)
  return (
    <mesh
      ref={register}
      name={`door-${door.id}`}
      geometry={geometry}
      material={material}
      position={pose.position}
      rotation={[0, pose.rotationY, 0]}
      castShadow
      receiveShadow
    />
  )
}
