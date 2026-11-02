/**
 * THE FURNITURE, drawn rather than loaded.
 *
 * Every renderer here is parametric: it is handed the variant's box in metres
 * and fills it. A 43" TV and a 65" TV are the same eight lines of code with
 * different numbers, which is exactly what makes swapping variants cheap and
 * what keeps a two-storey furnished house inside the LOW tier's draw-call
 * budget.
 *
 * WHY NOT VENDORED GLB MODELS. Nothing in this repo ships one: LOTO and
 * fire-response are procedural top to bottom, the single-file build inlines
 * every byte as a data URI against a 40 MB budget, and there is no Draco or
 * KTX2 pipeline installed to compress a downloaded pack with. Procedural
 * furniture costs zero bytes and degrades by tier for free.
 *
 * The engine does not care either way: `VariantDef.model` takes a renderer key
 * OR a .glb URL, so a real CC0 model drops in behind the same variant id the
 * day one is vendored, and no other file changes.
 *
 * Local axes: the piece is centred on the origin, its FRONT is local +Z, and
 * `size` is [width, height, depth]. The engine has already placed and turned
 * the group; these only fill the box.
 */

import { useLayoutEffect, useRef } from 'react'
import * as THREE from 'three'
import type { FurnitureProps } from '@engine/types/module'
import { boxGeometry, cylinderGeometry } from '@engine/scene/geometry'

// A restrained palette: this is a house being sold, not a showroom of colour.
const C = {
  fabric: '#8C8579',
  fabricDark: '#6E6A61',
  wood: '#8A6A47',
  woodDark: '#5E4630',
  panel: '#3A3B3E',
  screen: '#14161A',
  metal: '#9AA0A6',
  white: '#E8E6E1',
  steel: '#B9BEC3',
  linen: '#D9D3C7',
  glassTop: '#9FB6C4',
}

/** A box in local space: centre offset from the piece's own centre. */
function Slab({
  at,
  size,
  color,
  roughness = 0.85,
  metalness = 0,
  shadows = true,
}: {
  at: [number, number, number]
  size: [number, number, number]
  color: string
  roughness?: number
  metalness?: number
  shadows?: boolean
}) {
  return (
    <mesh
      geometry={boxGeometry()}
      position={at}
      scale={size}
      castShadow={shadows}
      receiveShadow={shadows}
    >
      <meshStandardMaterial color={color} roughness={roughness} metalness={metalness} />
    </mesh>
  )
}

/**
 * Four legs at the corners of a footprint, as ONE instanced draw.
 *
 * Four separate meshes is the obvious way and it is what pushed a six-seat
 * dining set to forty-one draw calls on its own — six chairs and a table, at
 * four legs each. Instanced, the same set costs twenty, and a fully furnished
 * two-storey house lands inside the LOW tier's budget rather than the MEDIUM
 * one's.
 */
function Legs({
  w,
  d,
  h,
  yBase,
  inset = 0.06,
  radius = 0.022,
  color = C.woodDark,
}: {
  w: number
  d: number
  h: number
  yBase: number
  inset?: number
  radius?: number
  color?: string
}) {
  const ref = useRef<THREE.InstancedMesh>(null)
  const x = w / 2 - inset
  const z = d / 2 - inset
  const y = yBase + h / 2

  useLayoutEffect(() => {
    const mesh = ref.current
    if (!mesh) return
    const m = new THREE.Matrix4()
    const corners: Array<[number, number]> = [
      [x, z],
      [-x, z],
      [x, -z],
      [-x, -z],
    ]
    corners.forEach(([lx, lz], i) => {
      m.compose(
        new THREE.Vector3(lx, y, lz),
        new THREE.Quaternion(),
        new THREE.Vector3(radius, h, radius),
      )
      mesh.setMatrixAt(i, m)
    })
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingSphere()
  }, [x, z, y, h, radius])

  return (
    <instancedMesh ref={ref} args={[cylinderGeometry(8), undefined, 4]} castShadow>
      <meshStandardMaterial color={color} roughness={0.7} />
    </instancedMesh>
  )
}

// ---------------------------------------------------------------------------
// Living
// ---------------------------------------------------------------------------

/** A wall-hung flat panel. `size` is the whole thing including the bezel. */
export function Television({ size }: FurnitureProps) {
  const [w, h, d] = size
  return (
    <group>
      <Slab at={[0, 0, -d / 4]} size={[w, h, d / 2]} color={C.panel} roughness={0.6} />
      {/* The screen itself, a hair proud of the bezel so it never z-fights. */}
      <Slab
        at={[0, 0, d / 4 + 0.004]}
        size={[w * 0.965, h * 0.94, d / 2]}
        color={C.screen}
        roughness={0.22}
        metalness={0.1}
        shadows={false}
      />
    </group>
  )
}

/** A low console under the TV, with a shadow gap at the floor. */
export function Console({ size }: FurnitureProps) {
  const [w, h, d] = size
  return (
    <group>
      <Slab at={[0, h * 0.15, 0]} size={[w, h * 0.7, d]} color={C.woodDark} roughness={0.6} />
      <Slab at={[0, h * 0.5 - h * 0.04, 0]} size={[w * 1.02, h * 0.08, d * 1.04]} color={C.wood} />
      <Legs w={w} d={d} h={h * 0.2} yBase={-h / 2} radius={0.018} color={C.metal} />
    </group>
  )
}

/**
 * A sofa. `params.seats` decides how many cushions; `params.shape: 'l'` adds
 * the return arm that makes an L-shaped one read as an L from across a room.
 */
export function Sofa({ variant, size }: FurnitureProps) {
  const [w, h, d] = size
  const seats = Number(variant.params?.seats ?? 3)
  const isL = variant.params?.shape === 'l'
  const seatH = h * 0.42
  const armW = w * 0.08

  const cushionW = (w - armW * 2) / seats
  return (
    <group>
      {/* Base, back and two arms. */}
      <Slab at={[0, -h / 2 + seatH / 2, 0]} size={[w, seatH, d]} color={C.fabricDark} />
      <Slab at={[0, 0, -d / 2 + d * 0.1]} size={[w, h, d * 0.2]} color={C.fabric} />
      {[-1, 1].map((s) => (
        <Slab
          key={s}
          at={[s * (w / 2 - armW / 2), -h / 2 + h * 0.35, 0]}
          size={[armW, h * 0.7, d]}
          color={C.fabric}
        />
      ))}
      {/* Seat cushions, so the width reads as a number of places to sit. */}
      {Array.from({ length: seats }, (_, i) => (
        <Slab
          key={i}
          at={[
            -w / 2 + armW + cushionW * (i + 0.5),
            -h / 2 + seatH + h * 0.06,
            d * 0.06,
          ]}
          size={[cushionW * 0.94, h * 0.13, d * 0.78]}
          color={C.fabric}
          roughness={0.95}
        />
      ))}
      {isL && (
        <Slab
          at={[w / 2 - d * 0.45, -h / 2 + seatH / 2, d * 0.85]}
          size={[d * 0.9, seatH, d * 0.9]}
          color={C.fabricDark}
        />
      )}
      <Legs w={w} d={d} h={h * 0.1} yBase={-h / 2 - h * 0.02} radius={0.02} />
    </group>
  )
}

/** A coffee table: a top, and either legs or a glass shelf under it. */
export function CoffeeTable({ variant, size }: FurnitureProps) {
  const [w, h, d] = size
  const glass = variant.params?.top === 'glass'
  return (
    <group>
      <Slab
        at={[0, h / 2 - h * 0.06, 0]}
        size={[w, h * 0.12, d]}
        color={glass ? C.glassTop : C.wood}
        roughness={glass ? 0.15 : 0.6}
        metalness={glass ? 0.2 : 0}
      />
      <Slab at={[0, -h * 0.1, 0]} size={[w * 0.8, h * 0.06, d * 0.8]} color={C.woodDark} />
      <Legs w={w} d={d} h={h * 0.9} yBase={-h / 2} radius={0.02} />
    </group>
  )
}

// ---------------------------------------------------------------------------
// Dining and kitchen
// ---------------------------------------------------------------------------

/** A dining table with `params.seats` chairs pulled up around it. */
export function DiningSet({ variant, size }: FurnitureProps) {
  const [w, h, d] = size
  const seats = Number(variant.params?.seats ?? 4)
  const perSide = Math.ceil(seats / 2)
  const chairH = h * 0.95
  const tableW = w * 0.62
  const tableD = d * 0.55

  return (
    <group>
      <Slab at={[0, h / 2 - h * 0.04, 0]} size={[tableW, h * 0.08, tableD]} color={C.wood} />
      <Legs w={tableW} d={tableD} h={h * 0.9} yBase={-h / 2} radius={0.03} />
      {Array.from({ length: perSide * 2 }, (_, i) => {
        const side = i < perSide ? 1 : -1
        const j = i % perSide
        const x = -tableW / 2 + (tableW / perSide) * (j + 0.5)
        const z = side * (tableD / 2 + d * 0.13)
        return (
          <group key={i} position={[x, 0, z]}>
            <Slab
              at={[0, -h / 2 + chairH * 0.45, 0]}
              size={[w * 0.11, h * 0.05, d * 0.11]}
              color={C.fabricDark}
            />
            <Slab
              at={[0, -h / 2 + chairH * 0.72, side * d * 0.05]}
              size={[w * 0.11, chairH * 0.5, d * 0.02]}
              color={C.woodDark}
            />
            <Legs w={w * 0.11} d={d * 0.11} h={chairH * 0.45} yBase={-h / 2} inset={0.012} radius={0.012} />
          </group>
        )
      })}
    </group>
  )
}

/** A fridge: a body, a door split, and a handle. */
export function Fridge({ variant, size }: FurnitureProps) {
  const [w, h, d] = size
  const doors = Number(variant.params?.doors ?? 2)
  const splitY = doors > 1 ? h * 0.18 : -h / 2
  return (
    <group>
      <Slab at={[0, 0, 0]} size={[w, h, d]} color={C.steel} roughness={0.35} metalness={0.55} />
      {/* The door gap, drawn as a dark inset line rather than a real gap. */}
      {doors > 1 && (
        <Slab
          at={[0, splitY, d / 2]}
          size={[w * 0.98, h * 0.012, 0.006]}
          color={C.panel}
          shadows={false}
        />
      )}
      <mesh
        geometry={cylinderGeometry(8)}
        position={[w * 0.34, h * 0.28, d / 2 + 0.02]}
        rotation={[Math.PI / 2, 0, 0]}
        scale={[0.014, h * 0.3, 0.014]}
        castShadow
      >
        <meshStandardMaterial color={C.metal} roughness={0.3} metalness={0.8} />
      </mesh>
    </group>
  )
}

/** A run of counter with a splashback and, optionally, appliances on it. */
/**
 * The kitchen counter: carcass, stone top, splashback — and, when the variant
 * asks for appliances, the two things the plan actually draws on it.
 *
 * A HOB AND A SINK, not `n` grey boxes. The sheet draws a four-burner hob at
 * one end and a sink under the window at the other, and those are the two
 * objects anybody looks for when they are deciding whether a kitchen works.
 */
export function CounterRun({ variant, size }: FurnitureProps) {
  const [w, h, d] = size
  const fitted = Number(variant.params?.appliances ?? 0) > 0
  const topY = h / 2 - h * 0.03
  return (
    <group>
      <Slab at={[0, -h * 0.08, 0]} size={[w, h * 0.84, d]} color={C.linen} roughness={0.7} />
      <Slab at={[0, topY, 0]} size={[w * 1.02, h * 0.06, d * 1.04]} color={C.panel} roughness={0.45} />
      <Slab at={[0, h * 0.2, -d / 2 + 0.01]} size={[w, h * 0.5, 0.02]} color={C.white} roughness={0.4} />
      {fitted && (
        <>
          {/* Hob: a dark plate with four burners, toward one end. */}
          <Slab
            at={[-w * 0.28, topY + h * 0.035, 0]}
            size={[w * 0.3, h * 0.012, d * 0.62]}
            color={C.screen}
            roughness={0.28}
            metalness={0.35}
          />
          {[
            [-1, -1],
            [-1, 1],
            [1, -1],
            [1, 1],
          ].map(([bx, bz], i) => (
            <Ring
              key={i}
              at={[-w * 0.28 + bx * w * 0.075, topY + h * 0.05, bz * d * 0.15]}
              radius={Math.min(w * 0.05, d * 0.11)}
            />
          ))}
          {/* Sink: a recessed basin at the other end, with a tap behind it. */}
          <Slab
            at={[w * 0.27, topY + h * 0.005, 0]}
            size={[w * 0.24, h * 0.06, d * 0.6]}
            color={C.steel}
            roughness={0.22}
            metalness={0.85}
          />
          <Slab
            at={[w * 0.27, topY - h * 0.03, 0]}
            size={[w * 0.2, h * 0.06, d * 0.48]}
            color={C.panel}
            roughness={0.3}
            metalness={0.6}
          />
          <Slab
            at={[w * 0.27, topY + h * 0.14, -d * 0.24]}
            size={[0.022, h * 0.26, 0.022]}
            color={C.steel}
            roughness={0.2}
            metalness={0.9}
          />
          <Slab
            at={[w * 0.27, topY + h * 0.26, -d * 0.16]}
            size={[0.022, 0.02, d * 0.18]}
            color={C.steel}
            roughness={0.2}
            metalness={0.9}
          />
        </>
      )}
    </group>
  )
}

/** One hob burner: a shallow metal ring. */
function Ring({ at, radius }: { at: [number, number, number]; radius: number }) {
  return (
    <mesh geometry={cylinderGeometry(12)} position={at} scale={[radius, 0.006, radius]}>
      <meshStandardMaterial color={C.metal} roughness={0.4} metalness={0.7} />
    </mesh>
  )
}

// ---------------------------------------------------------------------------
// Bedrooms and storage
// ---------------------------------------------------------------------------

/** A bed: base, mattress, pillows scaled to the width. */
export function Bed({ variant, size }: FurnitureProps) {
  const [w, h, d] = size
  const pillows = Number(variant.params?.pillows ?? 2)
  const baseH = h * 0.34
  return (
    <group>
      <Slab at={[0, -h / 2 + baseH / 2, 0]} size={[w * 0.98, baseH, d]} color={C.woodDark} />
      <Slab at={[0, -h / 2 + baseH + h * 0.2, 0]} size={[w, h * 0.4, d * 0.98]} color={C.linen} roughness={0.95} />
      {/* Headboard at the BACK, which is local -Z: the bed faces into the room. */}
      <Slab at={[0, 0, -d / 2 + 0.03]} size={[w, h, 0.06]} color={C.wood} />
      {Array.from({ length: pillows }, (_, i) => (
        <Slab
          key={i}
          at={[
            pillows === 1 ? 0 : -w / 4 + (w / 2) * i,
            -h / 2 + baseH + h * 0.46,
            -d / 2 + d * 0.14,
          ]}
          size={[w * (pillows === 1 ? 0.5 : 0.42), h * 0.12, d * 0.18]}
          color={C.white}
          roughness={0.98}
        />
      ))}
      <Slab
        at={[0, -h / 2 + baseH + h * 0.41, d * 0.16]}
        size={[w * 0.99, h * 0.03, d * 0.6]}
        color={C.fabric}
        roughness={0.95}
      />
      {/**
       * THE TWO SIDE TABLES, one either side of the headboard.
       *
       * Part of the bed rather than anchors of their own: the plan draws a bed
       * WITH its nightstands, nobody chooses them separately, and two more
       * entries in the furnish panel for a thing that has one sensible answer
       * is noise. They sit outside the mattress, level with the headboard.
       */}
      {[-1, 1].map((side) => (
        <group key={side}>
          <Slab
            at={[side * (w / 2 + w * 0.19), -h / 2 + h * 0.26, -d / 2 + d * 0.16]}
            size={[w * 0.32, h * 0.52, d * 0.26]}
            color={C.wood}
            roughness={0.6}
          />
          <Slab
            at={[side * (w / 2 + w * 0.19), -h / 2 + h * 0.53, -d / 2 + d * 0.16]}
            size={[w * 0.34, h * 0.04, d * 0.28]}
            color={C.woodDark}
            roughness={0.45}
          />
        </group>
      ))}
    </group>
  )
}

/** A wardrobe with `params.doors` leaves and a handle on each. */
export function Wardrobe({ variant, size }: FurnitureProps) {
  const [w, h, d] = size
  const doors = Number(variant.params?.doors ?? 2)
  const leaf = w / doors
  return (
    <group>
      <Slab at={[0, 0, 0]} size={[w, h, d]} color={C.wood} roughness={0.7} />
      {Array.from({ length: doors }, (_, i) => (
        <group key={i}>
          <Slab
            at={[-w / 2 + leaf * (i + 0.5), 0, d / 2 + 0.008]}
            size={[leaf * 0.94, h * 0.96, 0.018]}
            color={C.woodDark}
            roughness={0.6}
          />
          <mesh
            geometry={cylinderGeometry(8)}
            position={[-w / 2 + leaf * (i + 0.5) + leaf * 0.36, 0, d / 2 + 0.03]}
            scale={[0.012, h * 0.16, 0.012]}
            castShadow
          >
            <meshStandardMaterial color={C.metal} roughness={0.3} metalness={0.8} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

/** Open shelving: `params.shelves` boards between two uprights. */
export function Shelving({ variant, size }: FurnitureProps) {
  const [w, h, d] = size
  const shelves = Number(variant.params?.shelves ?? 4)
  return (
    <group>
      {[-1, 1].map((s) => (
        <Slab key={s} at={[s * (w / 2 - 0.012), 0, 0]} size={[0.024, h, d]} color={C.wood} />
      ))}
      {Array.from({ length: shelves }, (_, i) => (
        <Slab
          key={i}
          at={[0, -h / 2 + (h / (shelves - 1 || 1)) * i, 0]}
          size={[w * 0.96, 0.022, d * 0.94]}
          color={C.linen}
          roughness={0.8}
        />
      ))}
    </group>
  )
}

/** Outdoor seating: a bench or a pair of chairs with a small table. */
export function TerraceSeating({ variant, size }: FurnitureProps) {
  const [w, h, d] = size
  const pair = variant.params?.style === 'pair'
  if (!pair) {
    return (
      <group>
        <Slab at={[0, -h * 0.05, 0]} size={[w, h * 0.08, d * 0.7]} color={C.wood} />
        <Slab at={[0, h * 0.22, -d * 0.28]} size={[w, h * 0.45, 0.05]} color={C.wood} />
        <Legs w={w} d={d * 0.7} h={h * 0.45} yBase={-h / 2} radius={0.018} color={C.metal} />
      </group>
    )
  }
  return (
    <group>
      {[-1, 1].map((s) => (
        <group key={s} position={[s * w * 0.3, 0, 0]}>
          <Slab at={[0, -h * 0.05, 0]} size={[w * 0.3, h * 0.08, d * 0.6]} color={C.fabric} />
          <Slab at={[0, h * 0.2, -d * 0.24]} size={[w * 0.3, h * 0.42, 0.05]} color={C.fabric} />
          <Legs w={w * 0.3} d={d * 0.6} h={h * 0.45} yBase={-h / 2} inset={0.02} radius={0.014} color={C.metal} />
        </group>
      ))}
      <Slab at={[0, -h * 0.02, 0]} size={[w * 0.22, h * 0.05, d * 0.4]} color={C.glassTop} roughness={0.2} />
    </group>
  )
}
