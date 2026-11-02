/**
 * Shafts of daylight through roof glazing — config.scene.lightShafts.
 *
 * A hall without visible air reads as a diorama: the light arrives but has no
 * volume, and near, middle and far all sit in the same flat haze. A shaft
 * fixes that for almost nothing, provided it is done as GEOMETRY.
 *
 * So: each opening is projected along the sun direction into a four-sided
 * prism, skinned with a slow fbm and blended additively. No raymarching, no
 * depth prepass, no second read of the frame — the deal that keeps integrated
 * graphics at 60fps. One shaft is one draw call; the whole roof is typically
 * three or four.
 *
 * The shafts are built from the SAME sun the shadows use, so they can never
 * disagree with the lighting they are supposed to be part of.
 */

import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import type { LightShaft, ModuleConfig, Vec3 } from '../types/module'
import { useAppStore } from '../state/appStore'
import { shaftCorners, shaftsForTier } from './lightShafts'

const VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const FRAG = /* glsl */ `
  varying vec2 vUv;
  uniform float uTime;
  uniform float uOpacity;
  uniform vec3 uColor;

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
  float fbm(vec2 p) { return 0.6 * noise(p) + 0.3 * noise(p * 2.1) + 0.15 * noise(p * 4.3); }

  void main() {
    // Density drifts slowly; the shaft is brightest at the glazing and gone
    // before it reaches the floor, which is how a real one behaves once the
    // dust it is lighting has thinned out.
    float n = fbm(vec2(vUv.x * 3.0 + uTime * 0.02, vUv.y * 2.5 - uTime * 0.045));
    float fade = 1.0 - vUv.y * 0.72;
    // Feather the vertical seams so the prism has no visible corners.
    float edge = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);
    float a = uOpacity * fade * (0.5 + 0.5 * n) * edge;
    gl_FragColor = vec4(uColor * a, a);
  }
`

/** Skin the prism from the pure resolver's eight corners. */
function shaftGeometry(shaft: LightShaft, sun: Vec3): THREE.BufferGeometry {
  const { top, bottom } = shaftCorners(shaft, sun)

  const positions: number[] = []
  const uvs: number[] = []
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4
    const quad = [top[i], top[j], bottom[j], bottom[i]]
    const quadUv = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]
    for (const k of [0, 1, 2, 0, 2, 3]) {
      positions.push(quad[k][0], quad[k][1], quad[k][2])
      uvs.push(quadUv[k][0], quadUv[k][1])
    }
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  return geometry
}

export function LightShaftLayer({ config }: { config: ModuleConfig }) {
  const shafts = config.scene.lightShafts ?? []
  const quality = useAppStore((s) => s.quality)
  const sunPosition = config.scene.sun?.position ?? [4, 12, 5]

  const built = useMemo(() => {
    const sun: Vec3 = [sunPosition[0], sunPosition[1], sunPosition[2]]
    return shafts.map((shaft) => ({
      shaft,
      geometry: shaftGeometry(shaft, sun),
      material: new THREE.ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: FRAG,
        uniforms: {
          uTime: { value: 0 },
          uOpacity: { value: shaft.opacity ?? 0.14 },
          uColor: { value: new THREE.Color(shaft.color ?? '#fff4e0') },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shafts, sunPosition[0], sunPosition[1], sunPosition[2]])

  const materials = useRef(built)
  materials.current = built

  // Rebuilding on a sun or config change strands the old GPU buffers.
  useEffect(
    () => () => {
      for (const entry of built) {
        entry.geometry.dispose()
        entry.material.dispose()
      }
    },
    [built],
  )

  useFrame(({ clock }) => {
    for (const entry of materials.current) {
      entry.material.uniforms.uTime.value = clock.elapsedTime
    }
  })

  if (shafts.length === 0) return null

  const drawn = new Set(shaftsForTier(shafts, quality).map((s) => s.id))

  return (
    // Shafts are light, not matter: never collide with one.
    <group name="light-shafts" userData={{ noCollide: true }}>
      {built
        .filter(({ shaft }) => drawn.has(shaft.id))
        .map(({ shaft, geometry, material }) => (
          <mesh key={shaft.id} geometry={geometry} material={material} renderOrder={3} />
        ))}
    </group>
  )
}
