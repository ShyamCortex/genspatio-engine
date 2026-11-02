/**
 * Non-interactive dressing, rendered from config.environment.
 *
 * Separate from ObjectLayer on purpose: no interaction points ride these, no
 * world state reaches them, and a failed asset is skipped with a console
 * warning rather than taking the procedure down. Primitives render as one
 * InstancedMesh per prop — the authored transform is instance zero and every
 * entry in `instances` follows — so repetition costs one draw call.
 */

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js'
import type { EnvironmentProp, ModuleConfig } from '../types/module'
import { useAppStore } from '../state/appStore'
import { TIERS } from './tiers'
import { catenaryGeometry } from './geometry'

export function EnvironmentLayer({
  config,
  visibleSet,
}: {
  config: ModuleConfig
  /** Per-standpoint visibility (visibility.ts). Null = render everything. */
  visibleSet?: Set<string> | null
}) {
  // Dressing carries no interaction points, so unlike ObjectLayer nothing
  // here needs protecting from an over-eager set.
  const props = (config.environment ?? []).filter((p) => !visibleSet || visibleSet.has(p.id))
  if (props.length === 0) return null

  return (
    <group>
      {props.map((prop) =>
        prop.url ? (
          <GltfProp key={prop.id} prop={prop} />
        ) : prop.primitive ? (
          <PrimitiveProp key={prop.id} prop={prop} />
        ) : null,
      )}
    </group>
  )
}

// ---------------------------------------------------------------------------

/** Authored transform + declared instances, as matrices. */
function allTransforms(prop: EnvironmentProp): THREE.Matrix4[] {
  const entries = [
    { position: prop.position, rotationY: prop.rotationY, rotation: prop.rotation, scale: prop.scale },
    ...(prop.instances ?? []),
  ]
  return entries.map((e) => {
    const euler = e.rotation
      ? new THREE.Euler(e.rotation[0], e.rotation[1], e.rotation[2])
      : new THREE.Euler(0, e.rotationY ?? 0, 0)
    const m = new THREE.Matrix4()
    m.compose(
      new THREE.Vector3(...e.position),
      new THREE.Quaternion().setFromEuler(euler),
      new THREE.Vector3().setScalar(e.scale ?? 1),
    )
    return m
  })
}

// ---------------------------------------------------------------------------

/** Deterministic per-instance wear in [0,1) — never Math.random. */
const wearAt = (i: number): number => {
  const v = Math.sin(i * 78.233 + 12.9898) * 43758.5453
  return v - Math.floor(v)
}

/**
 * Scatter roughness and grime across the instances of one prop.
 *
 * A patch rather than extra materials: one instanced float attribute, and
 * four lines injected into the standard shader. Uniform roughness across
 * twenty copies is one of the strongest "this is a 3D model" signals there
 * is, and this is the cheapest possible cure.
 */
function applyWearPatch(material: THREE.MeshStandardMaterial, amount: number): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWearAmount = { value: amount }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aWear;\nvarying float vWear;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWear = aWear;')
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying float vWear;\nuniform float uWearAmount;',
      )
      // Dirt darkens and roughens together, which is what dirt does.
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + (vWear - 0.5) * uWearAmount, 0.04, 1.0);',
      )
      .replace(
        '#include <color_fragment>',
        '#include <color_fragment>\ndiffuseColor.rgb *= 1.0 - vWear * uWearAmount * 0.55;',
      )
  }
  material.needsUpdate = true
}

function PrimitiveProp({ prop }: { prop: EnvironmentProp }) {
  const ref = useRef<THREE.InstancedMesh>(null)
  const quality = useAppStore((s) => s.quality)
  const primitive = prop.primitive!
  const transforms = allTransforms(prop)

  // The LOW tier draws a fraction of each prop's instances — the hall thins
  // out rather than any prop kind vanishing entirely.
  const visible = Math.max(1, Math.ceil(transforms.length * TIERS[quality].instanceScale))

  const catenary = useMemo(
    () =>
      primitive.kind === 'catenary'
        ? catenaryGeometry(primitive.size[0], primitive.size[1], primitive.size[2])
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [primitive.kind, primitive.size[0], primitive.size[1], primitive.size[2]],
  )

  // Dispose the tube we built ourselves; the JSX primitives are r3f's to free.
  useEffect(() => () => catenary?.dispose(), [catenary])

  useLayoutEffect(() => {
    const mesh = ref.current
    if (!mesh) return
    transforms.forEach((m, i) => mesh.setMatrixAt(i, m))
    mesh.count = visible
    mesh.instanceMatrix.needsUpdate = true

    // Per-instance wear rides on the geometry as an instanced attribute, set
    // here rather than in JSX so every primitive kind is handled one way.
    if (prop.wear) {
      const values = new Float32Array(transforms.length)
      for (let i = 0; i < values.length; i++) values[i] = wearAt(i)
      mesh.geometry.setAttribute('aWear', new THREE.InstancedBufferAttribute(values, 1))
      const material = mesh.material as THREE.MeshStandardMaterial
      if (material) applyWearPatch(material, prop.wear)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prop, visible, catenary])

  const [sx, sy, sz] = primitive.size

  return (
    <>
      <instancedMesh
        ref={ref}
        args={[undefined, undefined, transforms.length]}
        // Named so config.ambient can drive this prop by id — the whole
        // reason dressing gets ambient motion with zero module code.
        name={prop.id}
        castShadow={prop.shadows ?? false}
        receiveShadow={prop.shadows ?? false}
      >
        {primitive.kind === 'box' ? (
          <boxGeometry args={[sx, sy, sz]} />
        ) : primitive.kind === 'cylinder' ? (
          <cylinderGeometry args={[sx / 2, sx / 2, sy, 14]} />
        ) : catenary ? (
          <primitive object={catenary} attach="geometry" />
        ) : (
          <planeGeometry args={[sx, sy]} />
        )}
        {/* Standard, not Lambert: dressing sits in the same IBL as the props
            the trainee handles, and mismatched shading models read as a
            composite. Painted industrial kit by default. */}
        <meshStandardMaterial
          color={primitive.color}
          roughness={primitive.roughness ?? 0.8}
          metalness={primitive.metalness ?? 0.1}
          emissive={primitive.emissive ?? '#000000'}
          emissiveIntensity={primitive.emissiveIntensity ?? (primitive.emissive ? 1 : 0)}
        />
      </instancedMesh>
      {prop.blobShadow && <BlobShadows prop={prop} />}
    </>
  )
}

// ---------------------------------------------------------------------------

/** One cached radial-gradient sprite serves every blob in the scene. */
let blobTexture: THREE.CanvasTexture | null = null

function getBlobTexture(): THREE.CanvasTexture | null {
  if (blobTexture) return blobTexture
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const ctx = canvas.getContext('2d')!
  const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 62)
  g.addColorStop(0, 'rgba(0,0,0,0.55)')
  g.addColorStop(0.6, 'rgba(0,0,0,0.28)')
  g.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 128, 128)
  blobTexture = new THREE.CanvasTexture(canvas)
  return blobTexture
}

/** Soft contact blobs under every instance of a prop — grounding without a shadow map. */
function BlobShadows({ prop }: { prop: EnvironmentProp }) {
  const ref = useRef<THREE.InstancedMesh>(null)
  const texture = getBlobTexture()
  const primitive = prop.primitive

  const matrices = useMemo(() => {
    const footprint = primitive
      ? Math.max(primitive.size[0], primitive.size[2]) * 1.5
      : 1
    const entries = [
      { position: prop.position, scale: prop.scale },
      ...(prop.instances ?? []),
    ]
    return entries.map((e) =>
      new THREE.Matrix4().compose(
        new THREE.Vector3(e.position[0], 0.015, e.position[2]),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)),
        new THREE.Vector3(footprint * (e.scale ?? 1), footprint * (e.scale ?? 1), 1),
      ),
    )
  }, [prop, primitive])

  useLayoutEffect(() => {
    const mesh = ref.current
    if (!mesh) return
    matrices.forEach((m, i) => mesh.setMatrixAt(i, m))
    mesh.instanceMatrix.needsUpdate = true
  }, [matrices])

  if (!texture) return null

  return (
    <instancedMesh ref={ref} args={[undefined, undefined, matrices.length]} renderOrder={1}>
      <planeGeometry args={[1, 1]} />
      <meshBasicMaterial map={texture} transparent depthWrite={false} />
    </instancedMesh>
  )
}

// ---------------------------------------------------------------------------

/** One loader pair for the whole app; decoders are vendored, never fetched. */
let loader: GLTFLoader | null = null

function gltfLoader(): GLTFLoader {
  if (!loader) {
    loader = new GLTFLoader()
    const draco = new DRACOLoader()
    draco.setDecoderPath('assets/draco/')
    loader.setDRACOLoader(draco)
  }
  return loader
}

function GltfProp({ prop }: { prop: EnvironmentProp }) {
  const [scene, setScene] = useState<THREE.Group | null>(null)

  useEffect(() => {
    let cancelled = false
    gltfLoader().load(
      prop.url!,
      (gltf) => {
        if (!cancelled) setScene(gltf.scene)
      },
      undefined,
      (error) => {
        // Dressing must never take the procedure down — skip it, loudly.
        console.warn(`[environment] failed to load ${prop.id}: ${prop.url}`, error)
      },
    )
    return () => {
      cancelled = true
    }
  }, [prop.id, prop.url])

  if (!scene) return null

  return (
    <>
      {allTransforms(prop).map((matrix, i) => (
        <primitive
          key={i}
          object={i === 0 ? scene : scene.clone(true)}
          name={prop.id}
          matrixAutoUpdate={false}
          matrix={matrix}
        />
      ))}
    </>
  )
}
