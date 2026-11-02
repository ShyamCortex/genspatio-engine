/**
 * Ambient life, rendered from config.ambient.
 *
 * One useFrame drives every element off the shared clock. The pure maths
 * lives in ambient.ts; this layer owns the impure work: resolving meshId →
 * Object3D by name (EnvironmentLayer names its props automatically), storing
 * base transforms, cloning materials so flicker and scroll never leak through
 * the pbr cache into unrelated surfaces, and instancing particle fields.
 *
 * Cost model: transform types are matrix writes (microseconds); each
 * 'particles' element is exactly one draw call. Elements below their tier
 * are skipped and restored to their authored pose.
 */

import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import type { AmbientElement, AmbientParticlesParams, ModuleConfig } from '../types/module'
import type { World } from '../types/world'
import { useAppStore } from '../state/appStore'
import {
  ambientRunsAtTier,
  flickerScalar,
  instancePhase,
  jitterOffset,
  oscillateAngle,
  rampStep,
  rotateAngle,
  scrollOffset,
  valueNoise,
} from './ambient'

export function AmbientLayer({ config, world }: { config: ModuleConfig; world: World }) {
  const elements = config.ambient ?? []
  if (elements.length === 0) return null
  return <AmbientRunner elements={elements} world={world} />
}

// ---------------------------------------------------------------------------

const AXIS: Record<'x' | 'y' | 'z', THREE.Vector3> = {
  x: new THREE.Vector3(1, 0, 0),
  y: new THREE.Vector3(0, 1, 0),
  z: new THREE.Vector3(0, 0, 1),
}

interface Resolved {
  object: THREE.Object3D
  /** Snapshot of every instance matrix (instanced), or pose (plain). */
  baseArray?: Float32Array
  basePosition?: THREE.Vector3
  baseQuaternion?: THREE.Quaternion
  /** Cloned material for flicker/scroll — never the shared cached one. */
  material?: THREE.MeshStandardMaterial
  baseEmissive?: number
  lights?: Array<{ light: THREE.Light; base: number }>
  /** Textures whose offset the scroll driver owns. */
  scrollTextures?: THREE.Texture[]
  /** Whether this element has written anything since its base snapshot. */
  moved: boolean
}

function AmbientRunner({ elements, world }: { elements: AmbientElement[]; world: World }) {
  const scene = useThree((s) => s.scene)
  const quality = useAppStore((s) => s.quality)
  const reducedMotion = useAppStore((s) => s.reducedMotion)
  const worldRef = useRef(world)
  worldRef.current = world

  const targets = useRef(new Map<string, Resolved>())
  const frame = useRef(0)
  const fields = useRef(new Map<string, THREE.InstancedMesh>())
  /**
   * FSM gating (`when` + `ramp`): eased activity 0..1 per element, plus the
   * integrators that make ramped rotation and scroll decelerate instead of
   * jumping — a spun-down angle is the integral of its easing speed, not a
   * function of the clock.
   */
  const gates = useRef(new Map<string, { activity: number; angle: number; u: number; v: number }>())

  const scratch = useMemo(
    () => ({
      m: new THREE.Matrix4(),
      r: new THREE.Matrix4(),
      t: new THREE.Matrix4(),
      q: new THREE.Quaternion(),
      v: new THREE.Vector3(),
      w: new THREE.Vector3(),
      s: new THREE.Vector3(),
    }),
    [],
  )

  useFrame(({ clock, camera }, delta) => {
    const t = clock.elapsedTime
    const dt = Math.min(delta, 0.1)
    frame.current++

    for (const element of elements) {
      // The FSM gate: is this element ASKED to run right now, and how far
      // through its ramp is it? An untouched default is a constant 1.
      let gate = gates.current.get(element.id)
      if (!gate) {
        gate = { activity: element.when ? 0 : 1, angle: 0, u: 0, v: 0 }
        gates.current.set(element.id, gate)
      }
      const asked = element.when ? (element.when(worldRef.current) ? 1 : 0) : 1
      gate.activity = element.ramp
        ? rampStep(gate.activity, asked, dt, element.ramp.up ?? 0, element.ramp.down ?? 0)
        : asked

      if (element.type === 'particles') {
        const mesh = fields.current.get(element.id)
        if (mesh) {
          mesh.visible = gate.activity > 0.01
          if (mesh.visible) updateParticles(mesh, element.params, t, camera, scratch)
        }
        continue
      }

      const runs = ambientRunsAtTier(element, quality)
      let target = targets.current.get(element.id)

      // Per-standpoint culling unmounts meshes; a cached handle to a detached
      // object would keep animating nothing forever. Drop it and let the
      // once-a-second retry find the remounted mesh. (Checked to the root —
      // an unmounted ANCESTOR detaches a mesh whose own parent survives.)
      if (target) {
        let root: THREE.Object3D = target.object
        while (root.parent) root = root.parent
        if (!(root as THREE.Scene).isScene) {
          targets.current.delete(element.id)
          target = undefined
        }
      }

      if (!target) {
        // Meshes mount asynchronously (glbs, suspense); retry once a second
        // rather than traversing the scene every frame forever.
        if (!runs || frame.current % 60 !== 1) continue
        const resolved = resolve(scene, element)
        if (!resolved) continue
        targets.current.set(element.id, resolved)
        target = resolved
      }

      if (!runs || gate.activity <= 0.001) {
        // Below tier, or the FSM has wound it fully down: exactly as authored.
        if (target.moved) restoreBase(target)
        continue
      }

      // Ramped rotate/scroll INTEGRATE — position is accumulated speed.
      if (element.type === 'rotate' && (element.when || element.ramp)) {
        gate.angle += element.params.radPerSec * gate.activity * dt
      }
      if (element.type === 'scroll') {
        gate.u += (element.params.u ?? 0) * gate.activity * dt
        gate.v += (element.params.v ?? 0) * gate.activity * dt
        gate.u -= Math.floor(gate.u)
        gate.v -= Math.floor(gate.v)
      }

      applyElement(element, target, t, reducedMotion, scratch, gate)
    }
  })

  // Particle fields are declarative children; the single loop above animates them.
  return (
    <>
      {elements.map((element) =>
        element.type === 'particles' && ambientRunsAtTier(element, quality) ? (
          <ParticleField
            key={element.id}
            params={element.params}
            onMesh={(mesh) => {
              if (mesh) fields.current.set(element.id, mesh)
              else fields.current.delete(element.id)
            }}
          />
        ) : null,
      )}
    </>
  )
}

// ---------------------------------------------------------------------------
// Resolution
// ---------------------------------------------------------------------------

function firstMeshOf(object: THREE.Object3D): THREE.Mesh | null {
  if ((object as THREE.Mesh).isMesh) return object as THREE.Mesh
  let found: THREE.Mesh | null = null
  object.traverse((child) => {
    if (!found && (child as THREE.Mesh).isMesh) found = child as THREE.Mesh
  })
  return found
}

function resolve(scene: THREE.Scene, element: AmbientElement): Resolved | null {
  if (!element.meshId) return null
  const object = scene.getObjectByName(element.meshId)
  if (!object) return null

  const resolved: Resolved = { object, moved: false }

  const instanced = (object as THREE.InstancedMesh).isInstancedMesh
    ? (object as THREE.InstancedMesh)
    : null
  if (instanced) {
    resolved.baseArray = new Float32Array(instanced.instanceMatrix.array)
    // The bounding sphere no longer matches once instances move.
    instanced.frustumCulled = false
  } else {
    resolved.basePosition = object.position.clone()
    resolved.baseQuaternion = object.quaternion.clone()
  }

  if (element.type === 'flicker' || element.type === 'scroll') {
    const mesh = firstMeshOf(object)
    const source = mesh?.material
    if (mesh && source && !Array.isArray(source)) {
      // Clone: the pbr cache shares materials aggressively, and an ambient
      // element must never scroll or dim a surface it was not aimed at.
      // The clone replaces the source on EVERY mesh under the target that
      // carried it — a belt's two runs must scroll together, not one.
      const material = (source as THREE.MeshStandardMaterial).clone()
      object.traverse((child) => {
        const m = child as THREE.Mesh
        if (m.isMesh && m.material === source) m.material = material
      })
      resolved.material = material
      resolved.baseEmissive = material.emissiveIntensity

      if (element.type === 'scroll') {
        const textures: THREE.Texture[] = []
        const slots = ['map', 'normalMap', 'roughnessMap', 'metalnessMap'] as const
        for (const slot of slots) {
          const texture = material[slot]
          if (texture) {
            const clone = texture.clone()
            clone.needsUpdate = true
            material[slot] = clone
            textures.push(clone)
          }
        }
        if (textures.length === 0) {
          // Untextured target (environment primitives): a generated pattern,
          // or the scroll would be invisible.
          const pattern = getPatternTexture(element.params.pattern ?? 'treads')
          if (pattern) {
            const clone = pattern.clone()
            clone.needsUpdate = true
            material.map = clone
            textures.push(clone)
          }
        }
        resolved.scrollTextures = textures
      }
    }
  }

  // Flicker also drives any lights parented under the target.
  if (element.type === 'flicker') {
    const lights: Resolved['lights'] = []
    object.traverse((child) => {
      if ((child as THREE.Light).isLight) {
        const light = child as THREE.Light
        lights.push({ light, base: light.intensity })
      }
    })
    resolved.lights = lights
  }

  return resolved
}

function restoreBase(target: Resolved): void {
  const instanced = target.object as THREE.InstancedMesh
  if (target.baseArray && instanced.isInstancedMesh) {
    ;(instanced.instanceMatrix.array as Float32Array).set(target.baseArray)
    instanced.instanceMatrix.needsUpdate = true
  }
  if (target.basePosition) target.object.position.copy(target.basePosition)
  if (target.baseQuaternion) target.object.quaternion.copy(target.baseQuaternion)
  if (target.material && target.baseEmissive !== undefined) {
    target.material.emissiveIntensity = target.baseEmissive
  }
  for (const { light, base } of target.lights ?? []) light.intensity = base
  target.moved = false
}

// ---------------------------------------------------------------------------
// Application
// ---------------------------------------------------------------------------

type Scratch = {
  m: THREE.Matrix4
  r: THREE.Matrix4
  t: THREE.Matrix4
  q: THREE.Quaternion
  v: THREE.Vector3
  w: THREE.Vector3
  s: THREE.Vector3
}

function applyElement(
  element: AmbientElement,
  target: Resolved,
  t: number,
  reducedMotion: boolean,
  scratch: Scratch,
  gate: { activity: number; angle: number; u: number; v: number },
): void {
  const activity = gate.activity
  switch (element.type) {
    case 'rotate': {
      const { axis, radPerSec, pivotOffset } = element.params
      // Gated spin uses the integrated angle (it decelerates); an ungated
      // one stays a pure function of the clock, deterministic forever.
      const gated = Boolean(element.when || element.ramp)
      applyAngular(
        target,
        axis,
        pivotOffset,
        (phase) => (gated ? gate.angle + phase : rotateAngle(t, radPerSec, phase)),
        scratch,
      )
      break
    }
    case 'oscillate': {
      const scale = (reducedMotion ? 0.5 : 1) * activity
      const params = { ...element.params, amplitudeRad: element.params.amplitudeRad * scale }
      applyAngular(
        target,
        params.axis,
        params.pivotOffset,
        (phase) => oscillateAngle(t, params, phase),
        scratch,
      )
      break
    }
    case 'jitter': {
      const amplitude = element.params.amplitude * (reducedMotion ? 0.5 : 1) * activity
      const { axis, hz } = element.params
      applyTranslation(
        target,
        axis,
        (phase) => jitterOffset(t, { amplitude, hz }, phase),
        scratch,
      )
      break
    }
    case 'flicker': {
      // Under reduced motion the tube steadies rather than strobes; under a
      // partial gate it blends back toward the authored intensity.
      const k = flickerScalar(t, element.params, 0)
      const steadied = reducedMotion ? element.params.max * 0.85 : k
      const blended = 1 + (steadied - 1) * activity
      if (target.material && target.baseEmissive !== undefined) {
        target.material.emissiveIntensity = target.baseEmissive * blended
      }
      for (const { light, base } of target.lights ?? []) light.intensity = base * blended
      target.moved = true
      break
    }
    case 'scroll': {
      // Gated offsets integrate — a stopping belt coasts, it does not blink.
      // Ungated ones stay pure functions of the clock, as ever.
      const gated = Boolean(element.when || element.ramp)
      for (const texture of target.scrollTextures ?? []) {
        if (element.params.u) {
          texture.offset.x = gated ? gate.u : scrollOffset(t, element.params.u)
        }
        if (element.params.v) {
          texture.offset.y = gated ? gate.v : scrollOffset(t, element.params.v)
        }
      }
      target.moved = true
      break
    }
  }
}

/** Rotation about a local axis (optionally about a local pivot point). */
function applyAngular(
  target: Resolved,
  axis: 'x' | 'y' | 'z',
  pivotOffset: [number, number, number] | undefined,
  angleAt: (phase: number) => number,
  scratch: Scratch,
): void {
  const instanced = target.object as THREE.InstancedMesh
  if (target.baseArray && instanced.isInstancedMesh) {
    const live = instanced.instanceMatrix.array as Float32Array
    const count = instanced.instanceMatrix.count
    for (let i = 0; i < count; i++) {
      const angle = angleAt(instancePhase(i))
      scratch.r.makeRotationAxis(AXIS[axis], angle)
      if (pivotOffset) {
        scratch.t.makeTranslation(pivotOffset[0], pivotOffset[1], pivotOffset[2])
        scratch.r.premultiply(scratch.t)
        scratch.t.makeTranslation(-pivotOffset[0], -pivotOffset[1], -pivotOffset[2])
        scratch.r.multiply(scratch.t)
      }
      scratch.m.fromArray(target.baseArray, i * 16).multiply(scratch.r)
      scratch.m.toArray(live, i * 16)
    }
    instanced.instanceMatrix.needsUpdate = true
  } else if (target.baseQuaternion && target.basePosition) {
    const angle = angleAt(0)
    scratch.q.setFromAxisAngle(AXIS[axis], angle)
    target.object.quaternion.multiplyQuaternions(target.baseQuaternion, scratch.q)
    if (pivotOffset) {
      // position = base + baseQuat * (pivot − R·pivot)
      scratch.v.set(pivotOffset[0], pivotOffset[1], pivotOffset[2])
      scratch.w.copy(scratch.v).applyQuaternion(scratch.q)
      scratch.v.sub(scratch.w).applyQuaternion(target.baseQuaternion)
      target.object.position.copy(target.basePosition).add(scratch.v)
    }
  }
  target.moved = true
}

/** Small translation along a world axis. */
function applyTranslation(
  target: Resolved,
  axis: 'x' | 'y' | 'z',
  offsetAt: (phase: number) => number,
  scratch: Scratch,
): void {
  const instanced = target.object as THREE.InstancedMesh
  if (target.baseArray && instanced.isInstancedMesh) {
    const live = instanced.instanceMatrix.array as Float32Array
    const count = instanced.instanceMatrix.count
    for (let i = 0; i < count; i++) {
      const offset = offsetAt(instancePhase(i))
      scratch.v.copy(AXIS[axis]).multiplyScalar(offset)
      scratch.t.makeTranslation(scratch.v.x, scratch.v.y, scratch.v.z)
      scratch.m.fromArray(target.baseArray, i * 16).premultiply(scratch.t)
      scratch.m.toArray(live, i * 16)
    }
    instanced.instanceMatrix.needsUpdate = true
  } else if (target.basePosition) {
    const offset = offsetAt(0)
    target.object.position.copy(target.basePosition)
    target.object.position[axis] += offset
  }
  target.moved = true
}

// ---------------------------------------------------------------------------
// Scroll pattern — for untextured targets (environment primitives)
// ---------------------------------------------------------------------------

const patternCache = new Map<string, THREE.CanvasTexture>()

function getPatternTexture(kind: 'treads' | 'stripes'): THREE.CanvasTexture | null {
  const hit = patternCache.get(kind)
  if (hit) return hit
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 64
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, 64, 64)
  if (kind === 'treads') {
    // Fine cross-bands with a notch, like a belt surface catching the light.
    ctx.fillStyle = 'rgba(0,0,0,0.28)'
    for (let y = 0; y < 64; y += 8) ctx.fillRect(0, y, 64, 2)
    ctx.fillStyle = 'rgba(0,0,0,0.14)'
    for (let y = 4; y < 64; y += 8) ctx.fillRect(18, y, 28, 1)
  } else {
    ctx.fillStyle = 'rgba(0,0,0,0.22)'
    for (let y = 0; y < 64; y += 16) ctx.fillRect(0, y, 64, 8)
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  patternCache.set(kind, texture)
  return texture
}

// ---------------------------------------------------------------------------
// Particles
// ---------------------------------------------------------------------------

/** Index-derived pseudo-random in [0,1) — deterministic, no Math.random. */
const seed = (i: number, salt: number): number => {
  const v = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453
  return v - Math.floor(v)
}

let spriteTexture: THREE.CanvasTexture | null = null

function getSpriteTexture(): THREE.CanvasTexture | null {
  if (spriteTexture) return spriteTexture
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = 32
  canvas.height = 32
  const ctx = canvas.getContext('2d')!
  const g = ctx.createRadialGradient(16, 16, 1, 16, 16, 15)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.45, 'rgba(255,255,255,0.45)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 32, 32)
  spriteTexture = new THREE.CanvasTexture(canvas)
  return spriteTexture
}

const KIND_DEFAULTS: Record<
  AmbientParticlesParams['kind'],
  { size: number; opacity: number; color: string; additive: boolean }
> = {
  dust: { size: 0.02, opacity: 0.35, color: '#fff6e2', additive: true },
  steam: { size: 0.34, opacity: 0.2, color: '#ccd1d5', additive: false },
  shimmer: { size: 0.06, opacity: 0.12, color: '#ffd9a0', additive: true },
}

function ParticleField({
  params,
  onMesh,
}: {
  params: AmbientParticlesParams
  onMesh: (mesh: THREE.InstancedMesh | null) => void
}) {
  const texture = getSpriteTexture()
  const defaults = KIND_DEFAULTS[params.kind]
  if (!texture) return null

  return (
    <instancedMesh
      ref={onMesh}
      args={[undefined, undefined, params.count]}
      frustumCulled={false}
      renderOrder={2}
    >
      <planeGeometry args={[1, 1]} />
      <meshBasicMaterial
        map={texture}
        color={params.color ?? defaults.color}
        transparent
        opacity={params.opacity ?? defaults.opacity}
        depthWrite={false}
        blending={defaults.additive ? THREE.AdditiveBlending : THREE.NormalBlending}
      />
    </instancedMesh>
  )
}

function updateParticles(
  mesh: THREE.InstancedMesh,
  params: AmbientParticlesParams,
  t: number,
  camera: THREE.Camera,
  scratch: Scratch,
): void {
  const [cx, cy, cz] = params.position
  const [ax, ay, az] = params.area
  const speed = params.speed ?? 1
  const size = params.size ?? KIND_DEFAULTS[params.kind].size

  for (let i = 0; i < params.count; i++) {
    let x: number
    let y: number
    let z: number
    let scale: number

    if (params.kind === 'dust') {
      // Slow 3D wander around a fixed home point.
      x = cx + (seed(i, 1) * 2 - 1) * ax + valueNoise(t * 0.11 * speed, i * 1.7) * 0.2
      y = cy + (seed(i, 2) * 2 - 1) * ay + valueNoise(t * 0.07 * speed, i * 2.3) * 0.25
      z = cz + (seed(i, 3) * 2 - 1) * az + valueNoise(t * 0.09 * speed, i * 3.1) * 0.2
      scale = size * (0.7 + 0.6 * seed(i, 4))
    } else {
      // steam / shimmer: rise through the box, swell, and die at the top.
      const rate = params.kind === 'steam' ? 0.05 : 0.11
      const cycle = (t * rate * speed * (0.7 + 0.6 * seed(i, 5)) + seed(i, 6)) % 1
      x = cx + (seed(i, 1) * 2 - 1) * ax + Math.sin(t * 0.6 + i * 1.9) * 0.08 * cycle
      y = cy - ay + cycle * 2 * ay
      z = cz + (seed(i, 3) * 2 - 1) * az + Math.cos(t * 0.5 + i * 2.7) * 0.08 * cycle
      const grow = params.kind === 'steam' ? 1 + cycle * 1.6 : 1
      scale = size * grow * Math.sin(cycle * Math.PI)
    }

    scratch.v.set(x, y, z)
    scratch.s.setScalar(Math.max(scale, 1e-4))
    scratch.q.copy(camera.quaternion)
    scratch.m.compose(scratch.v, scratch.q, scratch.s)
    mesh.setMatrixAt(i, scratch.m)
  }
  mesh.instanceMatrix.needsUpdate = true
}
