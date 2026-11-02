/**
 * The hands-on half of a continuous action.
 *
 * When the current expected action carries a `continuous` spec with a target,
 * this renders the target volume and turns pointer work into TickInputs:
 *
 *   hold  — press and stay on the target: engaged while the pointer is down
 *           and inside; drift off and progress starts decaying, exactly the
 *           "you are aiming at the flames, not the base" lesson.
 *   sweep — press and drag across the target: horizontal travel becomes arc
 *           fraction (one full crossing ≈ one traversal of the arc).
 *
 * Pointer events, so mouse and touch behave identically. The pure tick never
 * sees geometry — only "was the input right this frame, and by how much".
 */

import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import type { ThreeEvent } from '@react-three/fiber'
import type { ContinuousSpec, ModuleConfig } from '../types/module'
import { findPoint } from '../types/module'
import type { Vec3 } from '../types/world'
import { pointWorldPosition } from '../tutor/framing'
import { useSessionStore } from '../state/sessionStore'
import { useAppStore } from '../state/appStore'
import type { Palette } from '../theme/tokens'
import { ringGeometry, sphereGeometry } from '../scene/geometry'
import { addSweep, setEngaged } from './continuousInput'

export function ContinuousTargets({ config, palette }: { config: ModuleConfig; palette: Palette }) {
  const procedure = useSessionStore((s) => s.procedure)
  const frozen = useAppStore((s) => s.frozen)

  const action =
    procedure && procedure.status === 'running'
      ? config.procedure.steps[procedure.stepIndex]?.actions[procedure.actionIndex]
      : undefined
  const spec = action?.continuous

  const position = useMemo(() => {
    if (!spec?.targetPointId) return null
    const point = findPoint(config, spec.targetPointId)
    return point ? pointWorldPosition(config, point) : null
  }, [config, spec])

  if (!spec || !position || frozen) return null

  return (
    <TargetVolume
      // Remount per action so no press survives into the next requirement.
      key={action!.id}
      spec={spec}
      position={position}
      accent={palette.accent}
    />
  )
}

// ---------------------------------------------------------------------------

function TargetVolume({
  spec,
  position,
  accent,
}: {
  spec: ContinuousSpec
  position: Vec3
  accent: string
}) {
  const radius = spec.targetRadius ?? 0.5
  const ringRef = useRef<THREE.Mesh>(null)
  const pressed = useRef(false)
  const inside = useRef(false)
  const lastX = useRef(0)

  const engage = (on: boolean) => {
    if (spec.mode === 'hold') setEngaged(on)
  }

  // A release anywhere — including off the canvas — ends the engagement, or a
  // slipped finger would keep "aiming" forever.
  useEffect(() => {
    const up = () => {
      pressed.current = false
      engage(false)
    }
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    return () => {
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      setEngaged(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useFrame(({ camera, clock }) => {
    const ring = ringRef.current
    if (!ring) return
    // Always face the viewer — the target is a volume, not a decal.
    ring.quaternion.copy(camera.quaternion)
    const active = pressed.current && inside.current
    const pulse = 1 + Math.sin(clock.elapsedTime * (active ? 9 : 3)) * 0.06
    ring.scale.setScalar(radius * pulse)
  })

  const down = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation()
    pressed.current = true
    inside.current = true
    lastX.current = e.point.x
    engage(true)
  }

  const move = (e: ThreeEvent<PointerEvent>) => {
    if (!pressed.current || !inside.current) return
    if (spec.mode === 'sweep') {
      // Horizontal travel over the volume, as a fraction of its width.
      addSweep(Math.abs(e.point.x - lastX.current) / (2 * radius))
      lastX.current = e.point.x
    }
  }

  const leave = () => {
    inside.current = false
    engage(false)
  }

  const enter = (e: ThreeEvent<PointerEvent>) => {
    inside.current = true
    lastX.current = e.point.x
    if (pressed.current) engage(true)
  }

  return (
    <group position={position}>
      <mesh ref={ringRef} geometry={ringGeometry(32)} raycast={() => null} renderOrder={3}>
        <meshBasicMaterial
          color={accent}
          transparent
          opacity={0.85}
          depthTest={false}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* The volume itself: an oversized invisible sphere, finger-friendly. */}
      <mesh
        geometry={sphereGeometry(10)}
        scale={radius * 1.2}
        onPointerDown={down}
        onPointerMove={move}
        onPointerOver={enter}
        onPointerOut={leave}
      >
        <meshBasicMaterial visible={false} />
      </mesh>
    </group>
  )
}
