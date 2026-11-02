/**
 * The electrical panel, and the fire it feeds — the hero element.
 *
 * Three layers, all driven by the same `fireIntensity` the machine reasons
 * about, so what the trainee sees IS the hazard state:
 *
 *   flames — three crossed planes running a small fbm shader, output in HDR
 *            (×~3) so the bloom threshold sees them and nothing else;
 *   light  — the scene's one point light, flickering in intensity AND colour
 *            temperature, so the whole bay dances the way firelight does;
 *   smoke  — a small instanced billboard system, per-particle opacity, rising
 *            faster and darker once the fire is past incipient.
 *
 * Everything animates from clock time (visual only — the deterministic state
 * lives in the tick); particle seeds are index-derived, never random.
 */

import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import type { RendererProps } from '@engine/types/module'
import { flag, num } from '@engine/types/world'
import { useAppStore } from '@engine/state/appStore'
import {
  boxGeometry,
  circleGeometry,
  roundedBoxGeometry,
  sphereGeometry,
} from '@engine/scene/geometry'
import { FIRE_SAFETY, lamp, sceneColors, surfacesFor, tint } from './surfaces'
import { W } from '../config/ids'

export function Panel({ world, teachView, highlighted }: RendererProps) {
  const c = sceneColors(teachView)
  const S = surfacesFor(c)
  const energized = flag(world, W.energized)

  return (
    <group>
      <mesh
        geometry={roundedBoxGeometry(0.9, 1.15, 0.3, 0.02)}
        material={S.panelBody}
        castShadow
        receiveShadow
      />
      <mesh geometry={roundedBoxGeometry(0.78, 1.0, 0.03, 0.01)} material={S.panelFace} position={[0, 0, 0.15]} />
      {[-0.28, -0.12, 0.04].map((y) => (
        <mesh key={y} geometry={boxGeometry()} material={S.steelDark} position={[0, y, 0.17]} scale={[0.5, 0.03, 0.01]} />
      ))}
      {/* Supply lamp: red while the panel is live — the isolate step's cue. */}
      <mesh
        geometry={sphereGeometry(10)}
        material={lamp('#D33', energized)}
        position={[0.28, 0.4, 0.17]}
        scale={0.05}
      />
      <FirePlume world={world} />
      {highlighted && (
        <mesh position={[0, 0, -0.17]}>
          <boxGeometry args={[1.1, 1.35, 0.02]} />
          <meshBasicMaterial color={c.accent} transparent opacity={0.3} />
        </mesh>
      )}
    </group>
  )
}

// ---------------------------------------------------------------------------
// Flames — fbm shader on three crossed planes, HDR output for the bloom.
// ---------------------------------------------------------------------------

const FLAME_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const FLAME_FRAG = /* glsl */ `
  varying vec2 vUv;
  uniform float uTime;
  uniform float uIntensity;
  uniform float uPhase;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }
  float fbm(vec2 p) { return 0.6 * noise(p) + 0.3 * noise(p * 2.3) + 0.15 * noise(p * 4.7); }

  void main() {
    vec2 uv = vUv;
    float t = uTime * 1.4 + uPhase;
    // Rising noise bends the flame more the higher it gets.
    float n = fbm(vec2(uv.x * 3.0 + uPhase * 7.0, uv.y * 4.0 - t * 2.2));
    float x = abs(uv.x - 0.5 + (n - 0.5) * 0.55 * uv.y);
    float width = mix(0.42, 0.06, pow(uv.y, 1.25));
    float body = smoothstep(width, width * 0.35, x);
    float erode = smoothstep(0.25 + 0.75 * n, 0.0, uv.y);
    float a = body * erode * smoothstep(0.0, 0.12, uv.y);
    if (a < 0.015) discard;

    float core = smoothstep(width * 0.9, 0.0, x) * (1.0 - uv.y);
    vec3 col = mix(vec3(1.0, 0.32, 0.05), vec3(1.0, 0.75, 0.25), clamp(uv.y * 1.4, 0.0, 1.0));
    col = mix(col, vec3(1.0, 0.95, 0.8), core * 0.8);
    // HDR on purpose: only values past the bloom threshold glow.
    gl_FragColor = vec4(col * (1.6 + 1.8 * uIntensity), a);
  }
`

/** One material per crossed plane, cached for the module's lifetime. */
let flameMaterials: THREE.ShaderMaterial[] | null = null

function getFlameMaterials(): THREE.ShaderMaterial[] {
  if (flameMaterials) return flameMaterials
  flameMaterials = [0, 1, 2].map(
    (i) =>
      new THREE.ShaderMaterial({
        vertexShader: FLAME_VERT,
        fragmentShader: FLAME_FRAG,
        uniforms: {
          uTime: { value: 0 },
          uIntensity: { value: 0 },
          uPhase: { value: i * 2.39 },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
  )
  return flameMaterials
}

// ---------------------------------------------------------------------------
// Smoke — instanced billboards with per-particle opacity.
// ---------------------------------------------------------------------------

const SMOKE_COUNT = 22

let smokeTexture: THREE.CanvasTexture | null = null

function getSmokeTexture(): THREE.CanvasTexture | null {
  if (smokeTexture) return smokeTexture
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const ctx = canvas.getContext('2d')!
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 62)
  g.addColorStop(0, 'rgba(255,255,255,0.85)')
  g.addColorStop(0.5, 'rgba(255,255,255,0.4)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 128, 128)
  smokeTexture = new THREE.CanvasTexture(canvas)
  return smokeTexture
}

/** Index-derived pseudo-random in [0,1) — deterministic, no Math.random. */
const seed = (i: number, salt: number): number => {
  const v = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453
  return v - Math.floor(v)
}

function SmokeParticles({ intensity, heavy }: { intensity: number; heavy: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null)
  const texture = getSmokeTexture()

  const { opacityAttr, material } = useMemo(() => {
    const opacityAttr = new THREE.InstancedBufferAttribute(new Float32Array(SMOKE_COUNT), 1)
    const material = new THREE.MeshBasicMaterial({
      map: texture ?? undefined,
      transparent: true,
      depthWrite: false,
    })
    // Basic material has no per-instance opacity; patch the one multiply in.
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aOpacity;\nvarying float vOpacity;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOpacity = aOpacity;')
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vOpacity;')
        .replace(
          'vec4 diffuseColor = vec4( diffuse, opacity );',
          'vec4 diffuseColor = vec4( diffuse, opacity * vOpacity );',
        )
    }
    return { opacityAttr, material }
  }, [texture])

  const scratch = useMemo(
    () => ({ m: new THREE.Matrix4(), p: new THREE.Vector3(), q: new THREE.Quaternion(), s: new THREE.Vector3() }),
    [],
  )

  useFrame(({ camera, clock }) => {
    const mesh = ref.current
    if (!mesh) return
    const t = clock.elapsedTime
    const rise = 1.8 + 2.4 * intensity
    material.color.set(heavy ? '#2c2c2e' : '#63656a')

    for (let i = 0; i < SMOKE_COUNT; i++) {
      const speed = 0.09 + 0.06 * seed(i, 1)
      const cycle = (t * speed + seed(i, 2)) % 1
      const sway = Math.sin(t * 0.9 + i * 1.7) * 0.12 * cycle
      scratch.p.set(
        (seed(i, 3) - 0.5) * 0.5 + (seed(i, 4) - 0.5) * 1.1 * cycle + sway,
        0.55 + cycle * rise,
        (seed(i, 5) - 0.5) * 0.35 * cycle,
      )
      const grow = (0.4 + cycle * 1.9) * (0.55 + intensity * 0.9)
      scratch.s.setScalar(grow)
      scratch.q.copy(camera.quaternion)
      scratch.m.compose(scratch.p, scratch.q, scratch.s)
      mesh.setMatrixAt(i, scratch.m)
      // Born faint, thickest mid-rise, gone at the top.
      const life = Math.sin(cycle * Math.PI)
      opacityAttr.setX(i, life * (heavy ? 0.5 : 0.26) * Math.min(1, intensity * 3))
    }
    mesh.instanceMatrix.needsUpdate = true
    opacityAttr.needsUpdate = true
  })

  if (!texture) return null

  return (
    <instancedMesh ref={ref} args={[undefined, material, SMOKE_COUNT]} renderOrder={2}>
      <planeGeometry args={[1, 1]}>
        {/* The SAME attribute object the frame loop mutates — not a copy. */}
        <primitive object={opacityAttr} attach="attributes-aOpacity" />
      </planeGeometry>
    </instancedMesh>
  )
}

// ---------------------------------------------------------------------------
// The light — the one point light in the scene, and it misbehaves like fire.
// ---------------------------------------------------------------------------

function FireLight({ intensity }: { intensity: number }) {
  const ref = useRef<THREE.PointLight>(null)
  const reducedMotion = useAppStore((s) => s.reducedMotion)
  const warm = useMemo(() => new THREE.Color('#ffa64d'), [])
  const hot = useMemo(() => new THREE.Color('#ff5a1e'), [])

  useFrame(({ clock }) => {
    const light = ref.current
    if (!light) return
    const t = clock.elapsedTime
    const amplitude = reducedMotion ? 0.08 : 0.28
    const flicker =
      1 -
      amplitude +
      amplitude *
        (0.5 * Math.sin(t * 11.3) + 0.3 * Math.sin(t * 23.7 + 1.7) + 0.2 * Math.sin(t * 5.1 + 0.6) + 1) *
        0.5
    light.intensity = intensity * 7 * flicker
    light.color.copy(hot).lerp(warm, flicker)
    light.position.y = 0.7 + Math.sin(t * 13.1) * 0.04
  })

  return <pointLight ref={ref} position={[0, 0.7, 0.35]} distance={10} decay={2} />
}

// ---------------------------------------------------------------------------

function FirePlume({ world }: { world: RendererProps['world'] }) {
  const intensity = num(world, W.fireIntensity)
  const out = flag(world, W.fireOut)
  const heavy = flag(world, W.beyondIncipient)
  const k = Math.min(1, Math.max(0.12, intensity / 100))

  const materials = getFlameMaterials()
  useFrame(({ clock }) => {
    for (const material of materials) {
      material.uniforms.uTime.value = clock.elapsedTime
      material.uniforms.uIntensity.value = k
    }
  })

  // The scorch stays after the fire dies — evidence, and a place to look at.
  if (out) {
    return (
      <group position={[0, -0.55, 0.18]}>
        <mesh geometry={circleGeometry(20)} material={tint(FIRE_SAFETY.scorch, { roughness: 1 })} scale={0.65} position={[0, 0.25, 0.01]} />
        <mesh position={[0, 0.7, 0]} geometry={sphereGeometry(8)} scale={0.12}>
          <meshBasicMaterial color={FIRE_SAFETY.smoke} transparent opacity={0.12} depthWrite={false} />
        </mesh>
      </group>
    )
  }

  const width = 0.7 + 0.9 * k
  const height = 0.9 + 2.3 * k

  return (
    <group position={[0, -0.55, 0.18]}>
      {materials.map((material, i) => (
        <mesh
          key={i}
          material={material}
          position={[0, height / 2 + 0.05, 0]}
          rotation={[0, i * (Math.PI / 3), 0]}
        >
          <planeGeometry args={[width, height]} />
        </mesh>
      ))}
      <FireLight intensity={k} />
      <SmokeParticles intensity={k} heavy={heavy} />
      {/* Ember glow on the panel behind the flames — cheap and grounding. */}
      <mesh geometry={circleGeometry(16)} position={[0, 0.15, -0.02]} scale={0.5 + k * 0.4}>
        <meshBasicMaterial color="#ff6a20" transparent opacity={0.22} blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
    </group>
  )
}
