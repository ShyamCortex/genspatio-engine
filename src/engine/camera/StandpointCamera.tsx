/**
 * The standpoint camera at runtime.
 *
 * All decisions live in standpoint.ts (pure). This component owns only the
 * impure edges: pointer/touch input, damping, the camera director handshake
 * for tours and travel, and the inspect sub-mode when a step asks for one.
 *
 * Input model (mouse and smartboard alike):
 *   one pointer drag — turn the head (grab-the-world direction)
 *   wheel / two-finger pinch — lean along the view axis
 * Nothing here moves the feet; navStore does that, with a flight.
 */

import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import type { ModuleConfig, StationConfig } from '../types/module'
import { findObject, findStation } from '../types/module'
import { collidersOf } from '../architecture/derive'
import type { Vec3 } from '../types/world'
import { director, easeInOut, lookProgress } from '../scene/cameraDirector'
import { useAppStore } from '../state/appStore'
import { useNavStore } from '../nav/navStore'
import { useSessionStore } from '../state/sessionStore'
import type { LookState } from './standpoint'
import {
  DOLLY_RANGE_DEFAULT,
  anglesOf,
  baseAngles,
  clampLook,
  forward,
  resolveInspect,
  resolveStandpoint,
} from './standpoint'
import { fovForDolly, idleSway, swayAmplitude } from './idle'

const LOOK_SPEED = 0.0042
const WHEEL_SPEED = 0.0012
const PINCH_SPEED = 0.004
const DAMPING = 14
/** Seconds to glide home after a tour or flight hands the camera back. */
const RECLAIM_S = 0.8

export function StandpointCamera({ config }: { config: ModuleConfig }) {
  const camera = useThree((s) => s.camera)
  const gl = useThree((s) => s.gl)
  const stationId = useNavStore((s) => s.stationId)
  const viewResetKey = useAppStore((s) => s.viewResetKey)
  const cameraMotion = useAppStore((s) => s.cameraMotion)
  const reducedMotion = useAppStore((s) => s.reducedMotion)
  const procedure = useSessionStore((s) => s.procedure)

  const station: StationConfig =
    (stationId ? findStation(config, stationId) : undefined) ?? config.stations![0]

  // Inspect: the current step may focus one small object.
  const step = procedure && procedure.status === 'running'
    ? config.procedure.steps[procedure.stepIndex]
    : undefined
  const inspect = step?.inspect

  /**
   * Is the trainee currently being asked to hold or sweep something? The sway
   * must be gone before their hand is, not after — so this reads the action
   * the machine is waiting on, not one that has already completed.
   */
  const continuousActive = Boolean(
    procedure &&
      procedure.status === 'running' &&
      step?.actions[procedure.actionIndex]?.continuous,
  )
  /** The step itself may declare precision clicks — padlock, probe tips. */
  const steadyStep = Boolean(step?.steadyCamera)

  const baseFov = useMemo(() => config.scene.camera.fov, [config])
  const inspectCenter = useMemo<Vec3 | null>(() => {
    if (!inspect) return null
    const object = findObject(config, inspect.objectId)
    return object ? object.position : null
  }, [config, inspect])

  // Input state (where the pointer wants the head) and smoothed state.
  const input = useRef<LookState>({ yawOffset: 0, pitch: 0, dolly: 0 })
  const smooth = useRef<LookState>({ yawOffset: 0, pitch: 0, dolly: 0 })
  const orbit = useRef({ yaw: 0, pitch: 0.25 })
  const orbitSmooth = useRef({ yaw: 0, pitch: 0.25 })
  const lastTarget = useRef(new THREE.Vector3())
  const wasDirected = useRef(false)
  const reclaim = useRef({ t: 1, fromPos: new THREE.Vector3(), fromTarget: new THREE.Vector3() })

  // A new standpoint or a Reset view: back to the authored look.
  useEffect(() => {
    const base = baseAngles(station)
    input.current = { yawOffset: 0, pitch: base.pitch, dolly: 0 }
    smooth.current = { ...input.current }
  }, [station, viewResetKey])

  // Entering inspect: seed the orbit from wherever the camera is now, so the
  // object does not jump — the view pivots onto it.
  useEffect(() => {
    if (!inspectCenter) return
    const angles = anglesOf([
      camera.position.x - inspectCenter[0],
      camera.position.y - inspectCenter[1],
      camera.position.z - inspectCenter[2],
    ])
    orbit.current = { yaw: angles.yaw, pitch: Math.max(0.05, angles.pitch) }
    orbitSmooth.current = { ...orbit.current }
    reclaim.current = { t: 0, fromPos: camera.position.clone(), fromTarget: lastTarget.current.clone() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inspectCenter])

  // ---- Input ---------------------------------------------------------------
  useEffect(() => {
    const el = gl.domElement
    const pointers = new Map<number, { x: number; y: number }>()
    let pinchDist = 0

    const onDown = (e: PointerEvent) => {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()]
        pinchDist = Math.hypot(a.x - b.x, a.y - b.y)
      }
    }

    const onMove = (e: PointerEvent) => {
      const prev = pointers.get(e.pointerId)
      if (!prev) return
      const dx = e.clientX - prev.x
      const dy = e.clientY - prev.y
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (director.enabled) return

      if (pointers.size === 1) {
        // Grab the world: drag left looks right, drag down looks up.
        if (inspectCenter) {
          orbit.current.yaw -= dx * LOOK_SPEED
          orbit.current.pitch += dy * LOOK_SPEED
        } else {
          input.current.yawOffset -= dx * LOOK_SPEED
          input.current.pitch += dy * LOOK_SPEED
          input.current = clampLook(station, input.current)
        }
      } else if (pointers.size === 2) {
        const [a, b] = [...pointers.values()]
        const dist = Math.hypot(a.x - b.x, a.y - b.y)
        input.current.dolly += (dist - pinchDist) * PINCH_SPEED
        input.current = clampLook(station, input.current)
        pinchDist = dist
      }
    }

    const onUp = (e: PointerEvent) => {
      pointers.delete(e.pointerId)
      pinchDist = 0
    }

    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      if (director.enabled || inspectCenter) return
      input.current.dolly -= e.deltaY * WHEEL_SPEED
      input.current = clampLook(station, input.current)
    }

    el.addEventListener('pointerdown', onDown)
    el.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      el.removeEventListener('pointerdown', onDown)
      el.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      el.removeEventListener('wheel', onWheel)
    }
  }, [gl, station, inspectCenter])

  // ---- Frame ---------------------------------------------------------------
  useFrame(({ clock }, delta) => {
    director.livePosition.copy(camera.position)
    director.liveTarget.copy(lastTarget.current)
    director.ready = true

    // A script owns the camera: tours and travel interpolate both ends.
    if (director.enabled) {
      wasDirected.current = true
      director.elapsed = Math.min(director.duration, director.elapsed + delta * 1000)
      const raw = director.elapsed / director.duration
      const k = director.easing === 'linear' ? raw : easeInOut(raw)
      camera.position.lerpVectors(director.from, director.to, k)
      // The head can lead the body — see director.lookLead. Both still reach
      // 1 by the end, so the flight lands exactly where it was told to.
      lastTarget.current.lerpVectors(
        director.targetFrom,
        director.targetTo,
        lookProgress(k, director.lookLead),
      )
      camera.lookAt(lastTarget.current)
      return
    }

    // The frame the director lets go, glide home rather than snapping — a
    // tour can leave the camera anywhere.
    if (wasDirected.current) {
      wasDirected.current = false
      reclaim.current = {
        t: 0,
        fromPos: camera.position.clone(),
        fromTarget: lastTarget.current.clone(),
      }
    }

    const f = 1 - Math.exp(-DAMPING * delta)
    let pose
    if (inspectCenter) {
      orbitSmooth.current.yaw += (orbit.current.yaw - orbitSmooth.current.yaw) * f
      orbitSmooth.current.pitch += (orbit.current.pitch - orbitSmooth.current.pitch) * f
      pose = resolveInspect(
        inspectCenter,
        orbitSmooth.current.yaw,
        orbitSmooth.current.pitch,
        inspect?.radius ?? 0.9,
        config.sceneBounds,
        collidersOf(config),
      )
    } else {
      smooth.current.yawOffset += (input.current.yawOffset - smooth.current.yawOffset) * f
      smooth.current.pitch += (input.current.pitch - smooth.current.pitch) * f
      smooth.current.dolly += (input.current.dolly - smooth.current.dolly) * f
      pose = resolveStandpoint(station, smooth.current, config.sceneBounds, collidersOf(config))
    }

    if (reclaim.current.t < 1) {
      reclaim.current.t = Math.min(1, reclaim.current.t + delta / RECLAIM_S)
      const k = 1 - Math.pow(1 - reclaim.current.t, 3)
      camera.position.lerpVectors(
        reclaim.current.fromPos,
        new THREE.Vector3(...pose.position),
        k,
      )
      lastTarget.current.lerpVectors(
        reclaim.current.fromTarget,
        new THREE.Vector3(...pose.target),
        k,
      )
    } else {
      camera.position.set(...pose.position)
      lastTarget.current.set(...pose.target)
    }

    /**
     * Idle life, applied LAST and deliberately outside the resolver.
     *
     * The resolver's promises — outside every collider, inside the padded
     * bounds — are what make "the camera is in a wall" unrepresentable, and
     * they are stated for the pose it returns. The sway is a centimetre and a
     * half on top of a 40cm bounds pad and a 20cm collider skin, so it cannot
     * reach through either; keeping it out of the resolver is what stops it
     * from ever being blamed for a clipping bug.
     */
    const amplitude = swayAmplitude({
      motionEnabled: cameraMotion,
      reducedMotion,
      continuousActive,
      steadyStep,
      inspecting: Boolean(inspectCenter),
      directed: false,
    })
    if (amplitude > 0) {
      const sway = idleSway(clock.elapsedTime, amplitude)
      camera.position.x += sway.offset[0]
      camera.position.y += sway.offset[1]
      camera.position.z += sway.offset[2]
      // Turn the head about the pose's own axes rather than nudging the
      // target point, so the sway is a rotation and not a slow drift.
      const swayed = forward(pose.yaw + sway.yaw, pose.pitch + sway.pitch)
      lastTarget.current.set(
        camera.position.x + swayed[0],
        camera.position.y + swayed[1],
        camera.position.z + swayed[2],
      )
    }

    // Leaning in narrows the lens a little. Only touched when it actually
    // changes: updateProjectionMatrix is not free.
    const wantFov = fovForDolly(
      baseFov,
      inspectCenter ? 0 : smooth.current.dolly,
      station.dollyRange ?? DOLLY_RANGE_DEFAULT,
    )
    const perspective = camera as THREE.PerspectiveCamera
    if (perspective.isPerspectiveCamera && Math.abs(perspective.fov - wantFov) > 0.01) {
      perspective.fov = wantFov
      perspective.updateProjectionMatrix()
    }

    camera.lookAt(lastTarget.current)
  })

  return null
}
