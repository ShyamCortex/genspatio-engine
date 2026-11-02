/**
 * THE SITE — everything on and around the plot that is not the building.
 *
 * Ground, the plinth, the front garden with its palm and stepping stones, the
 * compound wall and gate, the footpath and the road. The house itself is
 * declared in config/architecture.ts and built by the engine.
 *
 * NO NEIGHBOURS, and nothing beyond the road. An earlier version put four dull
 * boxes across the street so the east windows had something to look at. They
 * are gone: a block of massing due east of an east-facing house stands in the
 * one shot the whole walkthrough opens on, which is a high price for a
 * window's backdrop. What is left is this plot, its compound, the road strip,
 * and a ground plane that runs out to the haze.
 *
 * WHAT THE SHEET DRAWS, and what it does not. The lawn, the palm, the four
 * stepping stones, the boundary planting, the paved apron, the footpath with
 * its rounded kerb returns and the road are all on `EAST VILLA - FLOOR PLAN`.
 * The compound wall is NOT: the sheet shows the boundary as a line. It is here
 * because the brief asks for one, built low and plain so it reads as a plot
 * boundary rather than as an architectural gesture nobody drew.
 *
 * GRADE IS NEGATIVE. The architecture's ground floor is Y = 0, because a plan
 * is dimensioned from the finished floor. So the garden sits a plinth below
 * zero and everything here stands on that line.
 *
 * Named meshes — `garden-shrubs` — are driven by the ambient layer from
 * config. AmbientLayer looks Object3D names up by string, so naming a mesh
 * here is the whole opt-in.
 */

import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { RendererProps } from '@engine/types/module'
import { boxGeometry, cylinderGeometry, sphereGeometry } from '@engine/scene/geometry'
import { surface } from '@engine/scene/pbr'
import { MAPS } from './surfaces'
import { PLOT, PLOT_M } from '../config/plot'
import { ft } from '../config/units'

const COMPOUND_HEIGHT_FT = 4.5
const COMPOUND_THICK_FT = 0.75

/**
 * The porch and the paved apron, in line with the main door at the NORTH end
 * of the front wall. Feet, and taken off the CAD sheet: the apron runs the
 * full 9 ft of the setback and is 5 ft 11 wide. The porch slab itself is
 * building and is declared in config/architecture.ts; what is here is the
 * ground it stands on, the steps down off it, and the paving beyond.
 */
const PORCH = { x1: 33, z0: 2.5, z1: 8.4 }
/** Two treads between the 1 ft 6 plinth and grade, so three risers of 6 in. */
const STEPS = [
  { x0: 33, x1: 33.9, topFt: 1 },
  { x0: 33.9, x1: 34.8, topFt: 0.5 },
]
const APRON_X0 = 34.8

/** Footpath between the compound line and the carriageway, feet. */
const PATH_W = 4
const KERB_H = 0.5

/**
 * The four square stepping stones the plan lays across the lawn, and the palm.
 * Both are read off the coloured sheet: the stones run north-south at mid
 * garden, and the palm stands in the southern half of the front garden.
 */
const PAVERS: Array<[number, number]> = [
  [35, 11.5],
  [35, 15],
  [35, 18.5],
  [35, 22],
]
const PAVER_FT = 2.2
const PALM: [number, number] = [34, 25]

/**
 * Boundary planting: [x, z] in feet, and a size multiplier. Along the north
 * and south compound lines and into the corners, which is where the sheet
 * dots them.
 */
const SHRUBS: Array<[number, number, number]> = [
  [32.5, 1.4, 0.85],
  [36.2, 1.4, 0.7],
  [32.2, 28.6, 0.95],
  [35.6, 28.6, 0.8],
  [38.6, 28.4, 0.7],
  [32.6, 12.6, 0.6],
  [32.4, 20.2, 0.65],
  [1.4, 6, 0.8],
  [1.4, 17, 0.9],
  [1.5, 25, 0.75],
]

export function Plot({ quality }: RendererProps) {
  const shadows = quality !== 'low'
  const grade = -PLOT_M.plinth
  const depth = PLOT.depthFt
  const width = PLOT.widthFt

  const grass = useMemo(
    () => surface(MAPS.grass, { color: '#7E8F5E', repeat: [14, 10], roughness: 1, metalness: 0 }),
    [],
  )
  const lawn = useMemo(
    () => surface(MAPS.grass, { color: '#6F8A4C', repeat: [6, 5], roughness: 1, metalness: 0 }),
    [],
  )
  const road = useMemo(
    () => surface(MAPS.asphalt, { color: '#9A9A9C', repeat: [4, 18], roughness: 1, metalness: 0 }),
    [],
  )
  const plinth = useMemo(
    () => surface(MAPS.exterior, { color: '#B4A88F', repeat: [8, 6], roughness: 1, metalness: 0 }),
    [],
  )
  const compound = useMemo(
    () => surface(MAPS.exterior, { color: '#D8CCB6', repeat: [8, 1], roughness: 0.95, metalness: 0 }),
    [],
  )
  const cap = useMemo(
    () => surface(null, { color: '#8E887C', roughness: 0.9, metalness: 0 }),
    [],
  )
  const paving = useMemo(
    () => surface(MAPS.tile, { color: '#D9CDB6', repeat: [3, 3], roughness: 0.75, metalness: 0 }),
    [],
  )
  const footpath = useMemo(
    () => surface(MAPS.tile, { color: '#CFCFCB', repeat: [2, 12], roughness: 0.85, metalness: 0 }),
    [],
  )

  /** A ground-level slab: [x0, x1, z0, z1] in feet, at `top` above grade. */
  const slab = (
    key: string,
    x0: number,
    x1: number,
    z0: number,
    z1: number,
    material: THREE.Material,
    top = 0.02,
  ) => (
    <mesh
      key={key}
      geometry={boxGeometry()}
      position={[ft((x0 + x1) / 2), grade + ft(top) - ft(0.1), ft((z0 + z1) / 2)]}
      scale={[ft(x1 - x0), ft(0.2), ft(z1 - z0)]}
      material={material}
      receiveShadow={shadows}
    />
  )

  return (
    <group name="site">
      {/* Ground: well beyond the plot, so the horizon is grass and not a seam. */}
      <mesh
        geometry={boxGeometry()}
        position={[ft(depth / 2), grade - 0.06, ft(width / 2)]}
        scale={[ft(depth) * 6, 0.1, ft(width) * 8]}
        material={grass}
        receiveShadow={shadows}
      />

      {/* The lawn: the plot, minus what is built or paved. Four strips rather
          than one slab with holes, because a hole needs a triangulator and a
          strip needs arithmetic. */}
      {slab('lawn.w', 0, PLOT.builtWestFt, 0, width, lawn)}
      {slab('lawn.n', PLOT.builtWestFt, depth, 0, PLOT.builtNorthFt, lawn)}
      {slab('lawn.s', PLOT.builtWestFt, depth, PLOT.builtSouthFt, width, lawn)}
      {slab('lawn.e', PLOT.builtEastFt, depth, PLOT.builtNorthFt, PORCH.z0, lawn)}
      {slab('lawn.e2', PLOT.builtEastFt, depth, PORCH.z1, PLOT.builtSouthFt, lawn)}

      {/**
       * PLINTH: the house stands 1 ft 6 above the garden, which is the three
       * risers the plan draws outside the main door. Its top face is at Y = 0,
       * the finished floor, and it hangs BELOW.
       */}
      {[
        {
          id: 'house',
          x0: PLOT.builtWestFt - 0.75,
          x1: PLOT.builtEastFt + 0.75,
          z0: PLOT.builtNorthFt - 0.75,
          z1: PLOT.builtSouthFt + 0.75,
        },
        { id: 'porch', x0: PLOT.builtEastFt, x1: PORCH.x1, z0: PORCH.z0, z1: PORCH.z1 },
      ].map((p) => (
        <mesh
          key={p.id}
          geometry={boxGeometry()}
          position={[ft((p.x0 + p.x1) / 2), -PLOT_M.plinth / 2, ft((p.z0 + p.z1) / 2)]}
          scale={[ft(p.x1 - p.x0), PLOT_M.plinth, ft(p.z1 - p.z0)]}
          material={plinth}
          receiveShadow={shadows}
        />
      ))}

      {/* Three risers down from the porch, then the paved apron to the gate. */}
      {STEPS.map((s, i) => (
        <mesh
          key={i}
          geometry={boxGeometry()}
          position={[ft((s.x0 + s.x1) / 2), grade + ft(s.topFt) / 2, ft((PORCH.z0 + PORCH.z1) / 2)]}
          scale={[ft(s.x1 - s.x0), ft(s.topFt), ft(PORCH.z1 - PORCH.z0)]}
          material={plinth}
          castShadow={shadows}
          receiveShadow={shadows}
        />
      ))}
      {slab('apron', APRON_X0, depth, PORCH.z0, PORCH.z1, paving, 0.04)}

      <Compound
        grade={grade}
        depthFt={depth}
        widthFt={width}
        gapZ={[PORCH.z0, PORCH.z1]}
        material={compound}
        capMaterial={cap}
        shadows={shadows}
      />
      <Gate
        x={ft(depth)}
        y={grade}
        z0={ft(PORCH.z0)}
        z1={ft(PORCH.z1)}
        height={ft(COMPOUND_HEIGHT_FT)}
        shadows={shadows}
      />

      <Palm at={PALM} base={grade} shadows={shadows} />
      {PAVERS.map(([x, z], i) =>
        slab(`paver${i}`, x - PAVER_FT / 2, x + PAVER_FT / 2, z - PAVER_FT / 2, z + PAVER_FT / 2, paving, 0.06),
      )}
      <Shrubs base={grade} shadows={shadows} />

      {/* Footpath, kerb and carriageway. The kerb is dropped across the apron,
          which is the crossing the plan draws with a rounded return. */}
      {slab('path', depth, depth + PATH_W, -width, width * 2, footpath, 0.08)}
      {[
        { id: 'kerb.n', z0: -width, z1: PORCH.z0 },
        { id: 'kerb.s', z0: PORCH.z1, z1: width * 2 },
      ].map((k) => (
        <mesh
          key={k.id}
          geometry={boxGeometry()}
          position={[
            ft(depth + PATH_W),
            grade + ft(KERB_H) / 2,
            ft((k.z0 + k.z1) / 2),
          ]}
          scale={[ft(0.6), ft(KERB_H), ft(k.z1 - k.z0)]}
          material={cap}
          castShadow={shadows}
          receiveShadow={shadows}
        />
      ))}
      <mesh
        geometry={boxGeometry()}
        position={[ft(depth + PATH_W + 11), grade - 0.02, ft(width / 2)]}
        scale={[ft(22), 0.1, ft(width) * 7]}
        material={road}
        receiveShadow={shadows}
      />
    </group>
  )
}

/**
 * The compound wall: all four boundaries, with one gap on the east where the
 * apron meets the road. Each run is a masonry panel with a flat grey cap,
 * which is what a boundary wall on a plot this size is.
 */
function Compound({
  grade,
  depthFt,
  widthFt,
  gapZ,
  material,
  capMaterial,
  shadows,
}: {
  grade: number
  depthFt: number
  widthFt: number
  gapZ: [number, number]
  material: THREE.Material
  capMaterial: THREE.Material
  shadows: boolean
}) {
  const h = ft(COMPOUND_HEIGHT_FT)
  const t = ft(COMPOUND_THICK_FT)
  const capH = ft(0.25)

  /** [x0, x1, z0, z1] in feet, as the wall's footprint. */
  const runs: Array<[string, number, number, number, number]> = [
    ['n', 0, depthFt, 0, COMPOUND_THICK_FT],
    ['s', 0, depthFt, widthFt - COMPOUND_THICK_FT, widthFt],
    ['w', 0, COMPOUND_THICK_FT, 0, widthFt],
    // East, split either side of the gate.
    ['e1', depthFt - COMPOUND_THICK_FT, depthFt, 0, gapZ[0]],
    ['e2', depthFt - COMPOUND_THICK_FT, depthFt, gapZ[1], widthFt],
  ]

  return (
    <group name="compound">
      {runs.map(([id, x0, x1, z0, z1]) => (
        <group key={id}>
          <mesh
            geometry={boxGeometry()}
            position={[ft((x0 + x1) / 2), grade + h / 2, ft((z0 + z1) / 2)]}
            scale={[ft(x1 - x0), h, ft(z1 - z0)]}
            material={material}
            castShadow={shadows}
            receiveShadow={shadows}
          />
          <mesh
            geometry={boxGeometry()}
            position={[ft((x0 + x1) / 2), grade + h + capH / 2, ft((z0 + z1) / 2)]}
            scale={[ft(x1 - x0) + t * 0.35, capH, ft(z1 - z0) + t * 0.35]}
            material={capMaterial}
            castShadow={shadows}
          />
        </group>
      ))}
    </group>
  )
}

/** A simple barred gate filling the opening in the compound wall. */
function Gate({
  x,
  y,
  z0,
  z1,
  height,
  shadows,
}: {
  x: number
  y: number
  z0: number
  z1: number
  height: number
  shadows: boolean
}) {
  const metal = useMemo(
    () => surface(null, { color: '#4A5058', roughness: 0.45, metalness: 0.75 }),
    [],
  )
  const span = z1 - z0
  const bars = Math.max(6, Math.round(span / 0.19))

  return (
    <group name="gate" position={[x, y, (z0 + z1) / 2]}>
      {[-1, 1].map((s) => (
        <mesh
          key={s}
          geometry={boxGeometry()}
          position={[0, height * 0.55, (s * span) / 2]}
          scale={[0.12, height * 1.1, 0.12]}
          material={metal}
          castShadow={shadows}
        />
      ))}
      {Array.from({ length: bars }, (_, i) => (
        <mesh
          key={i}
          geometry={cylinderGeometry(6)}
          position={[0, height * 0.42, -span / 2 + (span / (bars - 1)) * i]}
          scale={[0.022, height * 0.84, 0.022]}
          material={metal}
          castShadow={shadows}
        />
      ))}
      {[0.84, 0.16].map((f) => (
        <mesh
          key={f}
          geometry={boxGeometry()}
          position={[0, height * f, 0]}
          scale={[0.05, 0.07, span]}
          material={metal}
          castShadow={shadows}
        />
      ))}
    </group>
  )
}

/**
 * The one palm the plan puts in the front garden, built rather than imported:
 * a tapered trunk and eight fronds on a ring. It is the tallest thing on the
 * plot after the house and the only planting anybody will look at directly,
 * so it gets geometry instead of a green sphere.
 */
function Palm({
  at,
  base,
  shadows,
}: {
  at: [number, number]
  base: number
  shadows: boolean
}) {
  const bark = useMemo(() => surface(null, { color: '#7A6448', roughness: 0.95 }), [])
  const frond = useMemo(
    () => surface(null, { color: '#3F6B33', roughness: 0.9, flatShading: true }),
    [],
  )
  const trunkFt = 9
  const fronds = 8

  return (
    <group name="garden-palm" position={[ft(at[0]), base, ft(at[1])]}>
      {Array.from({ length: 5 }, (_, i) => (
        <mesh
          key={i}
          geometry={cylinderGeometry(8)}
          position={[0, ft((trunkFt / 5) * (i + 0.5)), 0]}
          scale={[ft(0.62 - i * 0.06), ft(trunkFt / 5), ft(0.62 - i * 0.06)]}
          material={bark}
          castShadow={shadows}
        />
      ))}
      {Array.from({ length: fronds }, (_, i) => {
        const a = (i / fronds) * Math.PI * 2
        const droop = i % 2 === 0 ? -0.42 : -0.26
        return (
          <mesh
            key={i}
            geometry={boxGeometry()}
            position={[
              Math.cos(a) * ft(2.1),
              ft(trunkFt) + Math.sin(droop) * ft(1.6),
              Math.sin(a) * ft(2.1),
            ]}
            rotation={[0, -a, droop]}
            scale={[ft(4.6), ft(0.08), ft(0.95)]}
            material={frond}
            castShadow={shadows}
          />
        )
      })}
    </group>
  )
}

/**
 * The boundary planting, as two instanced meshes: a canopy and a trunk.
 *
 * Named `garden-shrubs` so the ambient layer can sway the whole set from
 * config, phase-offset per instance — which is the cheapest life in the scene
 * and the thing that stops the garden reading as a photograph.
 */
function Shrubs({ base, shadows }: { base: number; shadows: boolean }) {
  const canopy = useRef<THREE.InstancedMesh>(null)
  const trunks = useRef<THREE.InstancedMesh>(null)

  const leaf = useMemo(
    () => surface(null, { color: '#4E6B3A', roughness: 0.95, flatShading: true }),
    [],
  )
  const bark = useMemo(() => surface(null, { color: '#5A4A38', roughness: 0.9 }), [])

  useLayoutEffect(() => {
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    SHRUBS.forEach(([x, z, scale], i) => {
      const r = ft(1.6) * scale
      m.compose(
        new THREE.Vector3(ft(x), base + ft(1.5) * scale, ft(z)),
        q,
        new THREE.Vector3(r, r * 0.85, r),
      )
      canopy.current?.setMatrixAt(i, m)
      m.compose(
        new THREE.Vector3(ft(x), base + ft(0.6) * scale, ft(z)),
        q,
        new THREE.Vector3(0.05, ft(1.4) * scale, 0.05),
      )
      trunks.current?.setMatrixAt(i, m)
    })
    if (canopy.current) {
      canopy.current.instanceMatrix.needsUpdate = true
      canopy.current.computeBoundingSphere()
    }
    if (trunks.current) {
      trunks.current.instanceMatrix.needsUpdate = true
      trunks.current.computeBoundingSphere()
    }
  }, [base])

  return (
    <group>
      <instancedMesh
        ref={canopy}
        name="garden-shrubs"
        args={[sphereGeometry(8), leaf, SHRUBS.length]}
        castShadow={shadows}
      />
      <instancedMesh
        ref={trunks}
        args={[cylinderGeometry(6), bark, SHRUBS.length]}
        castShadow={shadows}
      />
    </group>
  )
}
