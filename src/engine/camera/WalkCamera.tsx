/**
 * THE WALKTHROUGH CAMERA at runtime: free walking inside, orbit outside, and
 * the scripted move between them.
 *
 * All the decisions live in walk.ts and orbit.ts (both pure). This component
 * owns only the impure edges: pointer and key input, the collision world, and
 * the frame loop. It replaces StandpointCamera entirely for a module with
 * `features.walk` — the two never both mount, because two things steering one
 * camera is not a mode, it is a fight.
 *
 * INPUT
 *   drag anywhere        look (both modes; orbit turns the house, walk turns
 *                        the head)
 *   W A S D / arrows     walk
 *   shift                walk faster
 *   wheel / pinch        orbit zoom
 *   virtual joystick     walk, on touch — mounted by the DOM controls, which
 *                        write into the same input ref through `touchInput`
 */

import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import type { ModuleConfig, StationConfig } from '../types/module'
import { findStation } from '../types/module'
import { architectureOf } from '../architecture/derive'
import type { Vec3 } from '../types/world'
import { useWalkStore, walkState } from '../state/walkStore'
import { director } from '../scene/cameraDirector'
import { buildCollisionWorld, type CollisionWorld } from './collision'
import { touchInput } from './walkInput'
import {
  WALK_EYE,
  anglesTowards,
  clampPitch,
  eyeOf,
  stepWalk,
  walkTarget,
  type WalkInput,
  type WalkState,
} from './walk'
import {
  clampOrbit,
  eastYaw,
  orbitFrom,
  orbitLimitsFor,
  orbitPosition,
  zoomOrbit,
  type OrbitState,
} from './orbit'

const LOOK_SPEED = 0.0042
const ENTER_MS = 1900
const LEAVE_MS = 1500
/** Seconds of black at the midpoint of a bookmark jump. */
const FADE_S = 0.18

export function WalkCamera({ config }: { config: ModuleConfig }) {
  const camera = useThree((s) => s.camera)
  const scene = useThree((s) => s.scene)
  const gl = useThree((s) => s.gl)

  // The mode itself is read imperatively in the frame loop; subscribing to it
  // here would only re-render a component that renders nothing.
  const transition = useWalkStore((s) => s.transition)
  const bookmarkKey = useWalkStore((s) => s.bookmarkKey)

  const built = useMemo(() => architectureOf(config), [config])

  /** The building's own sphere, and the site's, for the orbit clamps. */
  const limits = useMemo(() => {
    const bounds = built?.bounds
    const centre: Vec3 = bounds
      ? [
          (bounds.min[0] + bounds.max[0]) / 2,
          (bounds.min[1] + bounds.max[1]) / 2,
          (bounds.min[2] + bounds.max[2]) / 2,
        ]
      : [0, 2, 0]
    const buildingRadius = bounds
      ? Math.hypot(
          bounds.max[0] - bounds.min[0],
          bounds.max[1] - bounds.min[1],
          bounds.max[2] - bounds.min[2],
        ) / 2
      : 10
    const site = config.sceneBounds
    const siteRadius = site
      ? Math.hypot(site.max[0] - site.min[0], site.max[2] - site.min[2]) / 2
      : buildingRadius * 2
    return { centre, ...orbitLimitsFor(buildingRadius, siteRadius) }
  }, [built, config])

  /**
   * The front door: whichever opening asked to be opened by hand. It is the
   * one the Enter transition dollies to, and the direction it faces is the
   * direction the arrival orbit stands in.
   */
  const frontDoor = useMemo(
    () => built?.doors.find((d) => d.opens === 'interact') ?? built?.doors[0] ?? null,
    [built],
  )

  /** Where walking begins: the ground floor's declared entry standpoint. */
  const spawn = useMemo<StationConfig | undefined>(
    () =>
      config.stations?.find((s) => s.floorEntry && s.level === built?.rooms[0]?.level) ??
      config.stations?.find((s) => s.floorEntry),
    [config, built],
  )

  /**
   * THE ARRIVAL VIEW: standing due EAST of the house, looking west at it.
   *
   * East is derived from the module's own `plotNorth` rather than assumed to
   * be +X — that is the entire reason that field exists. A plan drawn with
   * west up would otherwise arrive looking at its back garden.
   *
   * Deliberately not "wherever the front door is": a door two feet off the
   * corner would swing the whole arrival shot round with it, and the thing
   * being sold is an east-facing house, not a door.
   */
  const arrivalYaw = useMemo(
    () => eastYaw(config.architecture?.plotNorth),
    [config],
  )

  const orbit = useRef<OrbitState>(orbitFrom(limits.centre, arrivalYaw, limits))
  const walk = useRef<WalkState>({
    position: spawn?.position ?? [0, 0, 0],
    yaw: 0,
    pitch: 0,
    vy: 0,
    grounded: false,
  })
  const keys = useRef<Record<string, boolean>>({})
  const world = useRef<CollisionWorld | null>(null)
  const script = useRef({ elapsed: 0, from: new THREE.Vector3(), fromTarget: new THREE.Vector3() })
  const fade = useRef({ t: 1, pending: null as null | (() => void) })
  const lastTarget = useRef(new THREE.Vector3())

  // ---- The collision world -------------------------------------------------
  // Built once the scene has its geometry, and rebuilt when the furnished set
  // changes. Deliberately NOT rebuilt per frame: a door swinging moves a leaf
  // the walker can pass through mid-swing, which is a fair trade for not
  // re-indexing 30k triangles because someone opened a bedroom.
  const furnishKey = useMemo(
    () => JSON.stringify(config.placement?.anchors?.map((a) => a.id) ?? []),
    [config],
  )
  useEffect(() => {
    let cancelled = false
    // One frame's grace so the architecture and placement layers have mounted.
    const handle = requestAnimationFrame(() => {
      if (cancelled) return
      world.current?.dispose()
      world.current = buildCollisionWorld(scene)
      if (import.meta.env.DEV) {
        console.info(`[walk] collision world: ${world.current.triangles} triangles`)
      }
    })
    return () => {
      cancelled = true
      cancelAnimationFrame(handle)
    }
  }, [scene, furnishKey])

  useEffect(() => () => world.current?.dispose(), [])

  // ---- Input ---------------------------------------------------------------
  useEffect(() => {
    const el = gl.domElement
    const pointers = new Map<number, { x: number; y: number }>()
    let pinch = 0

    const onDown = (e: PointerEvent) => {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()]
        pinch = Math.hypot(a.x - b.x, a.y - b.y)
      }
    }
    const onMove = (e: PointerEvent) => {
      const prev = pointers.get(e.pointerId)
      if (!prev) return
      const dx = e.clientX - prev.x
      const dy = e.clientY - prev.y
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (walkState().transition !== 'none') return

      if (pointers.size === 1) {
        if (walkState().mode === 'walk') {
          // Free 360 degrees. No yaw clamp anywhere in this file.
          walk.current.yaw -= dx * LOOK_SPEED
          walk.current.pitch = clampPitch(walk.current.pitch + dy * LOOK_SPEED)
        } else {
          orbit.current = clampOrbit(
            {
              ...orbit.current,
              yaw: orbit.current.yaw - dx * LOOK_SPEED,
              pitch: orbit.current.pitch + dy * LOOK_SPEED,
            },
            limits,
          )
        }
      } else if (pointers.size === 2 && walkState().mode === 'orbit') {
        const [a, b] = [...pointers.values()]
        const distance = Math.hypot(a.x - b.x, a.y - b.y)
        orbit.current = zoomOrbit(orbit.current, (pinch - distance) * 0.02, limits)
        pinch = distance
      }
    }
    const onUp = (e: PointerEvent) => {
      pointers.delete(e.pointerId)
      pinch = 0
    }
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      if (walkState().mode !== 'orbit' || walkState().transition !== 'none') return
      orbit.current = zoomOrbit(orbit.current, Math.sign(e.deltaY), limits)
    }
    const onKey = (e: KeyboardEvent) => {
      const down = e.type === 'keydown'
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key
      keys.current[key] = down
      if (down && WALK_KEYS.has(key)) e.preventDefault()
    }

    el.addEventListener('pointerdown', onDown)
    el.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    el.addEventListener('wheel', onWheel, { passive: false })
    window.addEventListener('keydown', onKey)
    window.addEventListener('keyup', onKey)
    return () => {
      el.removeEventListener('pointerdown', onDown)
      el.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      el.removeEventListener('wheel', onWheel)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('keyup', onKey)
    }
  }, [gl, limits])

  // ---- Bookmark jumps ------------------------------------------------------
  // An instant move with a short black at the midpoint. Instant because a
  // bookmark is a cut, not a flight: an agent saying "and here is bedroom 2"
  // does not want to watch a nine-second walk up the stairs.
  useEffect(() => {
    if (!bookmarkKey) return
    const id = walkState().bookmark
    const station = id ? findStation(config, id) : undefined
    if (!station) return
    fade.current = {
      t: 0,
      pending: () => {
        const eye: Vec3 = [
          station.position[0],
          station.position[1] + WALK_EYE,
          station.position[2],
        ]
        const angles = anglesTowards(eye, station.defaultLookAt)
        walk.current = {
          position: [...station.position] as Vec3,
          yaw: angles.yaw,
          pitch: angles.pitch,
          vy: 0,
          grounded: false,
        }
      },
    }
  }, [bookmarkKey, config])

  // ---- Transitions ---------------------------------------------------------
  useEffect(() => {
    if (transition === 'none') return
    script.current = {
      elapsed: 0,
      from: camera.position.clone(),
      fromTarget: lastTarget.current.clone(),
    }
  }, [transition, camera])

  // A dev-only handle on the two models, for the same reason SceneBridge
  // exists: neither of them is reachable from the DOM, and "is it actually
  // orbiting from the east" should be answerable from a console.
  useEffect(() => {
    if (!import.meta.env.DEV) return
    const handle = window as unknown as Record<string, unknown>
    handle.__walk = {
      orbit: () => ({ ...orbit.current }),
      walker: () => ({ ...walk.current }),
      limits,
      arrivalYaw,
      triangles: () => world.current?.triangles ?? 0,
      doors: built?.doors.map((d) => ({ id: d.id, opens: d.opens })) ?? [],
      /**
       * Walk the REAL collision world without a frame loop.
       *
       * Runs the movement model against the BVH built from the live scene and
       * hands back the trail. The alternative is checking a walkthrough by
       * walking it, which needs a machine with a compositor; this needs a
       * console. It is how "can you get up the stairs" and "does the west
       * wall hold" get answered on this hardware at all.
       */
      probe: (from: Vec3, yaw: number, input: WalkInput, frames = 240, dt = 1 / 60) => {
        if (!world.current) return null
        let s: WalkState = { position: [...from], yaw, pitch: 0, vy: 0, grounded: false }
        const trail: Vec3[] = []
        for (let i = 0; i < frames; i++) {
          s = stepWalk(s, input, world.current, dt)
          if (i % 20 === 0) trail.push([...s.position] as Vec3)
        }
        return { end: s.position, grounded: s.grounded, trail }
      },
    }
    return () => {
      delete handle.__walk
    }
  }, [limits, arrivalYaw, built])

  // ---- Frame ---------------------------------------------------------------
  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.1)
    const state = walkState()

    // Publish the live pose, the same way the standpoint camera does. The
    // compass overlay lives in the DOM and reads the heading from here rather
    // than reaching into a ref it cannot see.
    director.livePosition.copy(camera.position)
    director.liveTarget.copy(lastTarget.current)

    if (state.transition !== 'none') {
      runTransition(delta, state.transition)
      return
    }

    if (fade.current.t < 1) {
      fade.current.t = Math.min(1, fade.current.t + delta / (FADE_S * 2))
      // Halfway through the black is where the cut happens, so the move is
      // never seen.
      if (fade.current.t >= 0.5 && fade.current.pending) {
        fade.current.pending()
        fade.current.pending = null
      }
      useWalkStore.getState().setFade(1 - Math.abs(fade.current.t * 2 - 1))
    }

    if (state.mode === 'orbit') {
      const position = orbitPosition(orbit.current)
      camera.position.set(...position)
      lastTarget.current.set(...orbit.current.target)
      camera.lookAt(lastTarget.current)
      return
    }

    // Walking.
    const input: WalkInput = {
      x: axis(keys.current, ['d', 'ArrowRight'], ['a', 'ArrowLeft']) + touchInput.x,
      z: axis(keys.current, ['w', 'ArrowUp'], ['s', 'ArrowDown']) + touchInput.z,
      run: keys.current['Shift'] === true,
    }
    if (world.current) {
      walk.current = stepWalk(walk.current, input, world.current, delta)
    }
    const eye = eyeOf(walk.current)
    camera.position.set(...eye)
    lastTarget.current.set(...walkTarget(walk.current))
    camera.lookAt(lastTarget.current)
    walkState().setLevel(levelAt(walk.current.position[1]))
  })

  /** Which storey a foot height belongs to. Half open at the top, like rooms. */
  function levelAt(y: number): string | null {
    let best: string | null = null
    let bestY = -Infinity
    for (const [id, level] of Object.entries(built?.levels ?? {})) {
      if (y >= level.y - 0.4 && y > bestY) {
        best = id
        bestY = level.y
      }
    }
    return best
  }

  /**
   * The scripted move in and out.
   *
   * In: dolly from wherever the orbit was to a stance on the porch looking at
   * the door, then step through to the spawn standpoint. The door itself is
   * opened by the door layer, which watches the same store.
   */
  function runTransition(delta: number, kind: 'entering' | 'leaving') {
    const duration = kind === 'entering' ? ENTER_MS : LEAVE_MS
    script.current.elapsed += delta * 1000
    const raw = Math.min(1, script.current.elapsed / duration)
    const k = raw < 0.5 ? 2 * raw * raw : 1 - Math.pow(-2 * raw + 2, 2) / 2

    if (kind === 'entering') {
      const doorstep = porchStance()
      camera.position.lerpVectors(script.current.from, doorstep.position, k)
      lastTarget.current.lerpVectors(script.current.fromTarget, doorstep.target, k)
      camera.lookAt(lastTarget.current)
      useWalkStore.getState().setTransition('entering', raw)
      if (raw >= 1) {
        // Land on the spawn standpoint, facing the way the dolly was facing,
        // so walking begins pointing into the room rather than at a wall.
        const eye: Vec3 = spawn
          ? [spawn.position[0], spawn.position[1] + WALK_EYE, spawn.position[2]]
          : [doorstep.position.x, doorstep.position.y, doorstep.position.z]
        const angles = anglesTowards(eye, [
          doorstep.target.x,
          doorstep.target.y,
          doorstep.target.z,
        ])
        walk.current = {
          position: spawn ? ([...spawn.position] as Vec3) : walk.current.position,
          yaw: angles.yaw,
          pitch: 0,
          vy: 0,
          grounded: false,
        }
        useWalkStore.getState().finishTransition('walk')
      }
      return
    }

    const out = orbitPosition(orbit.current)
    camera.position.lerpVectors(script.current.from, new THREE.Vector3(...out), k)
    lastTarget.current.lerpVectors(
      script.current.fromTarget,
      new THREE.Vector3(...orbit.current.target),
      k,
    )
    camera.lookAt(lastTarget.current)
    useWalkStore.getState().setTransition('leaving', raw)
    if (raw >= 1) useWalkStore.getState().finishTransition('orbit')
  }

  /** Standing on the porch at eye height, looking at the front door. */
  function porchStance() {
    if (!frontDoor) {
      return {
        position: new THREE.Vector3(...orbitPosition(orbit.current)),
        target: new THREE.Vector3(...limits.centre),
      }
    }
    // Two metres outside the door, along the line from the building's centre
    // through the door — which is, by construction, the way it faces.
    const nx = frontDoor.centre[0] - limits.centre[0]
    const nz = frontDoor.centre[2] - limits.centre[2]
    const length = Math.hypot(nx, nz) || 1
    return {
      position: new THREE.Vector3(
        frontDoor.centre[0] + (nx / length) * 2,
        frontDoor.centre[1] + WALK_EYE,
        frontDoor.centre[2] + (nz / length) * 2,
      ),
      target: new THREE.Vector3(
        frontDoor.centre[0],
        frontDoor.centre[1] + WALK_EYE,
        frontDoor.centre[2],
      ),
    }
  }

  return null
}

const WALK_KEYS = new Set(['w', 'a', 's', 'd', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'])

function axis(keys: Record<string, boolean>, positive: string[], negative: string[]): number {
  const p = positive.some((k) => keys[k]) ? 1 : 0
  const n = negative.some((k) => keys[k]) ? 1 : 0
  return p - n
}
