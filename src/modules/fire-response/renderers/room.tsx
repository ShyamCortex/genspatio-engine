/**
 * The hall, and everything the trainee holds.
 *
 * The work bay sits in the corner of an industrial hall: real back and right
 * walls, a 9m steel truss roof with skylight strips, and twenty-eight metres
 * of hall receding into the fog to the left. The gameplay geometry is exactly
 * where it always was — the bay's stations, points, bounds and colliders are
 * untouched; the hall is depth, not play space.
 *
 * Repetition is instanced: all truss chords are one draw call, all diagonals
 * another, purlins a third. Placeholder materials — the PBR pass is Step 4.
 */

import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { RendererProps } from '@engine/types/module'
import { flag, text } from '@engine/types/world'
import {
  boxGeometry,
  coneGeometry,
  cylinderGeometry,
  roundedBoxGeometry,
  torusGeometry,
} from '@engine/scene/geometry'
import { FIRE_SAFETY, sceneColors, surfacesFor, paint, tint } from './surfaces'
import { BAND_BY_AGENT } from './equipment'
import { W } from '../config/ids'

// Hall envelope: x -28..4, z -3..20, eaves at 9m.
const HALL = { minX: -28, maxX: 4, minZ: -3, maxZ: 20, height: 9 }
const CX = (HALL.minX + HALL.maxX) / 2 // -12
const CZ = (HALL.minZ + HALL.maxZ) / 2 // 8.5
const SX = HALL.maxX - HALL.minX // 32
const SZ = HALL.maxZ - HALL.minZ // 23

const TRUSS_XS = [-24, -18, -12, -6, 0]
const PURLIN_ZS = [-2, 1, 4, 7, 10, 13, 16, 19]
const SKYLIGHT_XS = [-21, -15, -9, -3]
const SKYLIGHT_ZS = [3, 9, 15]

const HELD_AT: [number, number, number] = [-0.85, 1.15, -0.5]
/** Base of the fire, where the jet lands. */
const JET_TARGET: [number, number, number] = [-2.2, 0.6, -2.45]

// ---------------------------------------------------------------------------

/** One instanced mesh from a list of matrices — one draw call per prop kind. */
function Instanced({
  geometry,
  material,
  matrices,
}: {
  geometry: THREE.BufferGeometry
  material: THREE.Material
  matrices: THREE.Matrix4[]
}) {
  const ref = useRef<THREE.InstancedMesh>(null)
  useLayoutEffect(() => {
    const mesh = ref.current
    if (!mesh) return
    matrices.forEach((m, i) => mesh.setMatrixAt(i, m))
    mesh.instanceMatrix.needsUpdate = true
  }, [matrices])
  return <instancedMesh ref={ref} args={[geometry, material, matrices.length]} />
}

const mat = (
  position: [number, number, number],
  scale: [number, number, number],
  rotation: [number, number, number] = [0, 0, 0],
): THREE.Matrix4 =>
  new THREE.Matrix4().compose(
    new THREE.Vector3(...position),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)),
    new THREE.Vector3(...scale),
  )

// ---------------------------------------------------------------------------

export function Room({ world, teachView, quality }: RendererProps) {
  const c = sceneColors(teachView)
  const S = surfacesFor(c)

  const structure = useMemo(() => {
    // Chords: top and bottom of every truss, spanning the hall depth.
    const chords: THREE.Matrix4[] = []
    for (const x of TRUSS_XS) {
      chords.push(mat([x, 8.15, CZ], [0.24, 0.24, SZ - 0.6]))
      chords.push(mat([x, 8.9, CZ], [0.2, 0.2, SZ - 0.6]))
    }
    // Diagonals zig-zag between the chords; the LOW tier keeps every other
    // one — the rhythm survives, the instance count halves.
    const diagonalStep = quality === 'low' ? 4 : 2
    const diagonals: THREE.Matrix4[] = []
    for (const x of TRUSS_XS) {
      for (let z = -2, i = 0; z <= 18; z += diagonalStep, i++) {
        diagonals.push(mat([x, 8.52, z], [0.09, 0.86, 0.09], [(i % 2 === 0 ? 1 : -1) * 0.72, 0, 0]))
      }
    }
    // Purlins across the trusses carry the deck.
    const purlins = PURLIN_ZS.map((z) => mat([CX, 9.04, z], [SX - 0.4, 0.12, 0.12]))
    // Skylight strips between trusses.
    const skylights: THREE.Matrix4[] = []
    for (const x of SKYLIGHT_XS) {
      for (const z of SKYLIGHT_ZS) {
        skylights.push(mat([x, 9.14, z], [5.1, 0.06, 2.4]))
      }
    }
    return { chords, diagonals, purlins, skylights }
  }, [quality])

  const skylight = tint('#e8f0f4', { roughness: 0.4, emissive: '#dfe9ee', emissiveIntensity: 0.7 })

  return (
    <group>
      {/* Slab, walls, deck. */}
      <mesh geometry={boxGeometry()} material={S.floor} position={[CX, -0.06, CZ]} scale={[SX + 0.4, 0.12, SZ + 0.4]} receiveShadow />
      <mesh geometry={boxGeometry()} material={S.wall} position={[CX, HALL.height / 2, HALL.minZ - 0.08]} scale={[SX, HALL.height, 0.16]} receiveShadow />
      {/* Inner face at x=3.8, exactly where the call point and door mount.
          Its own tiling: this face is 23m wide, not 32m. */}
      <mesh geometry={boxGeometry()} material={S.wallSide} position={[3.88, HALL.height / 2, CZ]} scale={[0.16, HALL.height, SZ]} receiveShadow />
      <mesh geometry={boxGeometry()} material={S.deck} position={[CX, 9.32, CZ]} scale={[SX, 0.14, SZ + 0.4]} />

      {/* Roof structure, instanced: 4 draw calls for the whole ceiling. */}
      <Instanced geometry={boxGeometry()} material={S.galv} matrices={structure.chords} />
      <Instanced geometry={boxGeometry()} material={S.galv} matrices={structure.diagonals} />
      <Instanced geometry={boxGeometry()} material={S.galv} matrices={structure.purlins} />
      <Instanced geometry={boxGeometry()} material={skylight} matrices={structure.skylights} />

      {/* Roller shutter in the back wall, far enough to read as "the way goods come in". */}
      <group position={[-12, 0, HALL.minZ + 0.02]}>
        <mesh geometry={boxGeometry()} material={S.shutter} position={[0, 2.3, 0]} scale={[4.4, 4.6, 0.12]} />
        {[-2.35, 2.35].map((x) => (
          <mesh key={x} geometry={boxGeometry()} material={tint('#3f474d')} position={[x, 2.4, 0.04]} scale={[0.16, 4.8, 0.18]} />
        ))}
        <mesh geometry={boxGeometry()} material={tint('#3f474d')} position={[0, 4.85, 0.04]} scale={[4.9, 0.3, 0.2]} />
      </group>

      {/* Floor story: rubber matting at the bench, painted walkway to the
          exit, the safe-distance ring, and the hall's working grime. The
          painted lines are laid as worn SEGMENTS rather than continuous
          strips — a safety line that survived ten years of forklifts intact
          is the least believable thing a workshop floor can have. */}
      <mesh geometry={boxGeometry()} material={S.rubberMat} position={[-2.2, 0.011, -1.85]} scale={[3.0, 0.022, 1.5]} receiveShadow />
      <ScuffedLines material={S.lineYellow} />
      <mesh geometry={cylinderGeometry(24)} position={[-0.4, 0.006, 0.2]} scale={[0.9, 0.01, 0.9]}>
        <meshBasicMaterial color={FIRE_SAFETY.switchYellow} transparent opacity={0.35} />
      </mesh>
      <FloorPatches />
      <OilStains />

      <HeldExtinguisher world={world} quality={quality} />
    </group>
  )
}

// ---------------------------------------------------------------------------

/**
 * The painted floor markings, worn.
 *
 * Each run is broken into segments with gaps where the paint has gone, and
 * each segment is a hair off the line and a hair off square. All instanced
 * into one draw call per run direction.
 */
const LINE_RUNS: Array<{
  /** Along x or along z. */
  axis: 'x' | 'z'
  from: number
  to: number
  /** The fixed coordinate on the other axis. */
  at: number
  /** Fractions of the run where the paint has worn away entirely. */
  gaps: Array<[number, number]>
}> = [
  { axis: 'x', from: 0.5, to: 3.7, at: 2.55, gaps: [[0.28, 0.36], [0.71, 0.79]] },
  { axis: 'x', from: 0.5, to: 3.7, at: 3.38, gaps: [[0.46, 0.58]] },
  { axis: 'z', from: -2.8, to: 3.4, at: -3.55, gaps: [[0.19, 0.25], [0.62, 0.73]] },
]

function ScuffedLines({ material }: { material: THREE.Material }) {
  const matrices = useMemo(() => {
    const out: THREE.Matrix4[] = []
    let n = 0
    for (const run of LINE_RUNS) {
      const span = run.to - run.from
      // Walk the run, emitting a segment for every stretch between gaps.
      const edges = [0, ...run.gaps.flat(), 1]
      for (let i = 0; i < edges.length - 1; i += 2) {
        const a = run.from + edges[i] * span
        const b = run.from + edges[i + 1] * span
        const length = b - a
        if (length <= 0.02) continue
        const mid = (a + b) / 2
        // Sub-centimetre drift off the line, sub-degree off square.
        const drift = (Math.sin(n * 78.2 + 3.1) * 0.5 + 0.5) * 0.03 - 0.015
        const skew = (Math.sin(n * 41.7 + 1.7) * 0.5 + 0.5) * 0.02 - 0.01
        n++
        out.push(
          run.axis === 'x'
            ? mat([mid, 0.007, run.at + drift], [length, 0.012, 0.12], [0, skew, 0])
            : mat([run.at + drift, 0.007, mid], [0.12, 0.012, length], [0, skew, 0]),
        )
      }
    }
    return out
  }, [])

  return <Instanced geometry={boxGeometry()} material={material} matrices={matrices} />
}

// ---------------------------------------------------------------------------

/**
 * Patch repairs: places where the slab was cut out and re-poured, and the new
 * concrete never matched. Flat quads a millimetre above the slab, deliberately
 * not rectangular to the hall grid.
 */
const PATCHES: Array<{ position: [number, number, number]; size: [number, number]; spin: number; color: string; opacity: number }> = [
  { position: [-7.8, 0.005, 6.4], size: [2.2, 1.6], spin: 0.24, color: '#9a9c98', opacity: 0.55 },
  { position: [-13.4, 0.005, 10.8], size: [1.7, 2.4], spin: -0.4, color: '#8f918c', opacity: 0.45 },
  { position: [-3.2, 0.005, 2.2], size: [1.3, 1.1], spin: 0.62, color: '#a3a49f', opacity: 0.5 },
  { position: [-18.6, 0.005, 7.2], size: [2.8, 2.0], spin: 0.14, color: '#93958f', opacity: 0.4 },
]

function FloorPatches() {
  return (
    <group>
      {PATCHES.map((patch, i) => (
        <mesh
          key={i}
          position={patch.position}
          rotation={[-Math.PI / 2, 0, patch.spin]}
          scale={[patch.size[0], patch.size[1], 1]}
          renderOrder={1}
        >
          <planeGeometry args={[1, 1]} />
          <meshBasicMaterial color={patch.color} transparent opacity={patch.opacity} depthWrite={false} />
        </mesh>
      ))}
    </group>
  )
}

// ---------------------------------------------------------------------------

/** One cached blotchy stain texture; a workshop floor has a history. */
let stainTexture: THREE.CanvasTexture | null = null

function getStainTexture(): THREE.CanvasTexture | null {
  if (stainTexture) return stainTexture
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const ctx = canvas.getContext('2d')!
  // A few overlapping soft blobs at fixed offsets — deterministic, no Math.random.
  const blobs: Array<[number, number, number, number]> = [
    [128, 128, 88, 0.5],
    [96, 150, 52, 0.42],
    [168, 108, 44, 0.38],
    [140, 180, 30, 0.3],
    [82, 96, 24, 0.26],
  ]
  for (const [x, y, r, a] of blobs) {
    const g = ctx.createRadialGradient(x, y, r * 0.15, x, y, r)
    g.addColorStop(0, `rgba(18,16,12,${a})`)
    g.addColorStop(0.75, `rgba(18,16,12,${a * 0.45})`)
    g.addColorStop(1, 'rgba(18,16,12,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 256, 256)
  }
  stainTexture = new THREE.CanvasTexture(canvas)
  return stainTexture
}

const STAINS: Array<{ position: [number, number, number]; size: number; spin: number }> = [
  { position: [-6.4, 0.009, 9.2], size: 2.6, spin: 0.7 },
  { position: [-14.5, 0.009, 12.6], size: 3.4, spin: 2.1 },
  { position: [-9.8, 0.009, 5.6], size: 1.9, spin: 4.0 },
  { position: [-2.9, 0.009, -1.2], size: 1.2, spin: 5.3 },
  // Under the machines, where the drips actually land.
  { position: [-10.2, 0.009, 7.4], size: 2.1, spin: 1.4 },
  { position: [-16.3, 0.009, 6.6], size: 1.6, spin: 3.2 },
  { position: [-22.1, 0.009, 7.6], size: 1.8, spin: 0.3 },
  // A long smear where something leaked and got walked through.
  { position: [-12.6, 0.009, 9.9], size: 2.9, spin: 2.7 },
  { position: [-5.4, 0.009, 16.7], size: 2.2, spin: 5.9 },
  { position: [-19.4, 0.009, 11.2], size: 1.4, spin: 4.6 },
]

function OilStains() {
  const texture = getStainTexture()
  if (!texture) return null
  return (
    <group>
      {STAINS.map((stain, i) => (
        <mesh
          key={i}
          position={stain.position}
          rotation={[-Math.PI / 2, 0, stain.spin]}
          scale={stain.size}
          renderOrder={1}
        >
          <planeGeometry args={[1, 1]} />
          <meshBasicMaterial map={texture} transparent depthWrite={false} />
        </mesh>
      ))}
    </group>
  )
}

export function Workbench({ teachView }: RendererProps) {
  const c = sceneColors(teachView)
  const S = surfacesFor(c)

  return (
    <group>
      <mesh
        geometry={roundedBoxGeometry(2.4, 0.08, 0.9, 0.015)}
        material={S.benchTop}
        position={[0, 0.92, 0]}
        castShadow
        receiveShadow
      />
      {[-1.05, 1.05].map((x) => (
        <group key={x}>
          <mesh geometry={boxGeometry()} material={S.bench} position={[x, 0.45, -0.32]} scale={[0.08, 0.9, 0.08]} />
          <mesh geometry={boxGeometry()} material={S.bench} position={[x, 0.45, 0.32]} scale={[0.08, 0.9, 0.08]} />
        </group>
      ))}
      <mesh geometry={boxGeometry()} material={S.bench} position={[0, 0.35, 0]} scale={[2.2, 0.06, 0.7]} />
    </group>
  )
}

// ---------------------------------------------------------------------------

function HeldExtinguisher({
  world,
  quality,
}: {
  world: RendererProps['world']
  quality: RendererProps['quality']
}) {
  const agent = text(world, W.carrying)
  const atAttack = text(world, W.location) === 'attack'
  const segments = quality !== 'low' ? 18 : 10

  // Point the jet from the nozzle at the base of the fire.
  const jetTransform = useMemo(() => {
    const from = new THREE.Vector3(...HELD_AT).add(new THREE.Vector3(-0.15, 0.05, -0.1))
    const to = new THREE.Vector3(...JET_TARGET)
    const dir = to.clone().sub(from)
    const length = dir.length()
    const mid = from.clone().add(dir.clone().multiplyScalar(0.5))
    const quat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, -1, 0),
      dir.normalize(),
    )
    return { mid, quat, length }
  }, [])

  if (!agent || !atAttack) return null

  const band = BAND_BY_AGENT[agent] ?? FIRE_SAFETY.bandPowder
  const discharging = flag(world, W.discharging)
  const pinPulled = flag(world, W.pinPulled)

  return (
    <group>
      <group position={HELD_AT}>
        <mesh
          geometry={cylinderGeometry(segments)}
          material={paint(FIRE_SAFETY.extinguisherRed, { roughness: 0.35 })}
          scale={[0.16, 0.5, 0.16]}
          castShadow
        />
        <mesh geometry={cylinderGeometry(segments)} material={tint(band)} position={[0, 0.14, 0]} scale={[0.165, 0.1, 0.165]} />
        <mesh geometry={cylinderGeometry(10)} material={tint(FIRE_SAFETY.brass, { metalness: 1, roughness: 0.3 })} position={[0, 0.3, 0]} scale={[0.05, 0.1, 0.05]} />
        <mesh geometry={boxGeometry()} material={tint('#2b2b2b')} position={[0.02, 0.36, 0]} rotation={[0, 0, -0.25]} scale={[0.2, 0.03, 0.04]} />
        {!pinPulled && (
          <mesh
            geometry={torusGeometry(16, 6)}
            material={tint(FIRE_SAFETY.switchYellow, { metalness: 0.6, roughness: 0.4 })}
            position={[0.09, 0.32, 0]}
            rotation={[0, 0, Math.PI / 2]}
            scale={0.09}
          />
        )}
        <mesh geometry={cylinderGeometry(8)} material={tint('#1c1c1c')} position={[-0.12, 0.12, -0.05]} rotation={[0.4, 0, 1.1]} scale={[0.025, 0.3, 0.025]} />
      </group>

      {discharging && (
        <mesh
          geometry={coneGeometry(12)}
          position={jetTransform.mid}
          quaternion={jetTransform.quat}
          scale={[0.5, jetTransform.length, 0.5]}
        >
          <meshBasicMaterial
            color={FIRE_SAFETY.agentJet}
            transparent
            opacity={0.4}
            depthWrite={false}
          />
        </mesh>
      )}
    </group>
  )
}
