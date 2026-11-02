/**
 * An interaction point in the scene.
 *
 * Four states, and all four have to read from the back of a classroom: idle
 * (a quiet ring), focused (the step you are on — pulsing, in the accent colour),
 * hovered, and done. The hit target is deliberately much larger than the ring so
 * a finger on a smart board lands it.
 */

import { useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import type { ThreeEvent } from '@react-three/fiber'
import type { InteractionPoint } from '../types/module'
import type { World } from '../types/world'
import type { Palette } from '../theme/tokens'
import { ringGeometry, sphereGeometry } from './geometry'

interface HotspotProps {
  point: InteractionPoint
  world: World
  palette: Palette
  /** Learn mode: this is the point the trainee should be using now. */
  focused: boolean
  /** Already performed in the current step. */
  done: boolean
  teachView: boolean
  onHover: (point: InteractionPoint | null) => void
  onActivate: (point: InteractionPoint) => void
}

export function Hotspot({
  point,
  world,
  palette,
  focused,
  done,
  teachView,
  onHover,
  onActivate,
}: HotspotProps) {
  const ringRef = useRef<THREE.Mesh>(null)
  const hovered = useRef(false)

  const visible = point.visibleWhen ? point.visibleWhen(world) : true
  const enabled = point.enabledWhen ? point.enabledWhen(world) : true
  const radius = point.radius ?? 0.2

  useFrame(({ clock }) => {
    const ring = ringRef.current
    if (!ring) return
    // The focused point breathes so the eye finds it without an instruction.
    const pulse = focused ? 1 + Math.sin(clock.elapsedTime * 3.4) * 0.14 : 1
    const grow = hovered.current ? 1.18 : 1
    ring.scale.setScalar(radius * pulse * grow * (teachView ? 1.25 : 1))
  })

  if (!visible) return null

  const color = done
    ? palette.dead
    : focused
      ? palette.accent
      : enabled
        ? palette.steel
        : palette.inkFaint

  const opacity = focused ? 0.95 : enabled ? 0.6 : 0.25

  return (
    // noProbe: reflection probes must not bake pulsing UI rings into the
    // room's chrome. See StationProbes.
    <group position={point.offset} userData={{ noProbe: true }}>
      <mesh
        ref={ringRef}
        geometry={ringGeometry(24)}
        scale={radius}
        raycast={() => null}
        renderOrder={2}
      >
        <meshBasicMaterial
          color={color}
          transparent
          opacity={opacity}
          depthTest={false}
          side={THREE.DoubleSide}
        />
      </mesh>

      {focused && (
        <mesh geometry={sphereGeometry(10)} scale={radius * 0.3} raycast={() => null} renderOrder={2}>
          <meshBasicMaterial color={palette.accent} transparent opacity={0.9} depthTest={false} />
        </mesh>
      )}

      {/* Oversized invisible hit target. */}
      <mesh
        geometry={sphereGeometry(8)}
        scale={radius * (teachView ? 1.6 : 1.35)}
        onPointerOver={(e: ThreeEvent<PointerEvent>) => {
          e.stopPropagation()
          hovered.current = true
          onHover(point)
        }}
        onPointerOut={() => {
          hovered.current = false
          onHover(null)
        }}
        onClick={(e: ThreeEvent<MouseEvent>) => {
          e.stopPropagation()
          if (!enabled) return
          // A look-drag that happens to end on a hotspot is not a click.
          if (e.delta > 6) return
          onActivate(point)
        }}
      >
        <meshBasicMaterial visible={false} />
      </mesh>
    </group>
  )
}
