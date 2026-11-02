/**
 * THE THINGS THAT MOVE — curtains at the windows and fans on the ceilings.
 *
 * Motion beats texture resolution. A still room at 4K reads as a photograph of
 * a model; the same room at half the resolution with one curtain breathing at
 * an open window reads as a place with air in it. These are four of the
 * cheapest draw calls in the scene and they do more than any map here.
 *
 * Every mesh is INSTANCED and NAMED, because that is the ambient layer's
 * contract: it looks an Object3D up by name and, finding an instanced mesh,
 * drives every instance phase-offset by its index. Twelve curtains sway out of
 * step with each other for one draw call and one line of config.
 *
 * ONE INSTANCE PER FAN, not per blade. The ambient layer post-multiplies its
 * rotation in the instance's own frame, so three separate blade instances
 * would each spin about their own centre — and, being phase-offset, out of
 * step with each other. Merging a fan's three blades into one geometry makes
 * the instance the whole rotor, which is the thing that actually turns.
 */

import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { RendererProps } from '@engine/types/module'
import { boxGeometry, cylinderGeometry } from '@engine/scene/geometry'
import { surface } from '@engine/scene/pbr'
import { ft } from '../config/units'
import {
  CEILING_FT,
  CURTAIN,
  CURTAINS_X,
  CURTAINS_Z,
  FANS,
  FIRST_LEVEL_FT,
  PLANTERS,
  POTS,
  SITOUT,
} from '../config/dressing'

export function Dressing({ quality }: RendererProps) {
  const shadows = quality !== 'low'
  const cloth = useMemo(() => surface(null, { color: '#E8DFCE', roughness: 0.98 }), [])
  const clothWarm = useMemo(() => surface(null, { color: '#DED2BA', roughness: 0.98 }), [])
  const metal = useMemo(() => surface(null, { color: '#8E9398', roughness: 0.35, metalness: 0.8 }), [])
  const blade = useMemo(() => surface(null, { color: '#6E5B44', roughness: 0.6, metalness: 0.05 }), [])

  return (
    <group name="dressing">
      {/* Thin along X, running along Z: east and west walls. Swings about Z. */}
      <CurtainSet
        name="curtains-x"
        panels={CURTAINS_X}
        scale={[CURTAIN.thickFt, CURTAIN.heightFt, CURTAIN.widthFt]}
        material={cloth}
        shadows={shadows}
      />
      {/* Thin along Z, running along X: north walls. Swings about X. */}
      <CurtainSet
        name="curtains-z"
        panels={CURTAINS_Z}
        scale={[CURTAIN.widthFt, CURTAIN.heightFt, CURTAIN.thickFt]}
        material={clothWarm}
        shadows={shadows}
      />
      <Fans metal={metal} blade={blade} shadows={shadows} />
      <Pots shadows={shadows} />
      <Planters shadows={shadows} />
      <SitoutScreen shadows={shadows} />
    </group>
  )
}

/**
 * The potted plants the plan dots round the hall and a bedroom corner: a
 * tapered terracotta pot, soil, and a handful of leaf blades on a stem.
 *
 * Not instanced. There are three of them, they are at different scales, and
 * three draw calls is cheaper than the code to avoid three draw calls.
 */
function Pots({ shadows }: { shadows: boolean }) {
  const clay = useMemo(() => surface(null, { color: '#A56B4C', roughness: 0.85 }), [])
  const soil = useMemo(() => surface(null, { color: '#3A2E24', roughness: 1 }), [])
  const leaf = useMemo(
    () => surface(null, { color: '#48703C', roughness: 0.72, flatShading: true }),
    [],
  )
  const blades = 9

  return (
    <group name="pots">
      {POTS.map(([x, z, levelFt, k], i) => (
        <group key={i} position={[ft(x), ft(levelFt), ft(z)]} scale={k}>
          <mesh
            geometry={cylinderGeometry(10)}
            position={[0, ft(0.62), 0]}
            scale={[ft(0.72), ft(1.25), ft(0.72)]}
            material={clay}
            castShadow={shadows}
            receiveShadow={shadows}
          />
          <mesh
            geometry={cylinderGeometry(10)}
            position={[0, ft(1.2), 0]}
            scale={[ft(0.66), ft(0.1), ft(0.66)]}
            material={soil}
          />
          {Array.from({ length: blades }, (_, b) => {
            const a = (b / blades) * Math.PI * 2
            const lean = 0.55 + (b % 3) * 0.13
            return (
              <mesh
                key={b}
                geometry={boxGeometry()}
                position={[
                  Math.cos(a) * ft(0.5),
                  ft(1.25) + ft(1.05) * Math.cos(lean),
                  Math.sin(a) * ft(0.5),
                ]}
                rotation={[0, -a, lean]}
                scale={[ft(2.1), ft(0.05), ft(0.34)]}
                material={leaf}
                castShadow={shadows}
              />
            )
          })}
        </group>
      ))}
    </group>
  )
}

/** Planter boxes standing on the terrace against the parapet, as drawn. */
function Planters({ shadows }: { shadows: boolean }) {
  const box = useMemo(() => surface(null, { color: '#B9AC96', roughness: 0.92 }), [])
  const shrub = useMemo(
    () => surface(null, { color: '#4F6B3D', roughness: 0.9, flatShading: true }),
    [],
  )
  return (
    <group name="terrace-planters">
      {PLANTERS.map(([x, z, len, alongX], i) => {
        const size: [number, number, number] = alongX
          ? [ft(len), ft(1.5), ft(1.3)]
          : [ft(1.3), ft(1.5), ft(len)]
        return (
          <group key={i} position={[ft(x), ft(FIRST_LEVEL_FT), ft(z)]}>
            <mesh
              geometry={boxGeometry()}
              position={[0, ft(0.75), 0]}
              scale={size}
              material={box}
              castShadow={shadows}
              receiveShadow={shadows}
            />
            <mesh
              geometry={boxGeometry()}
              position={[0, ft(1.75), 0]}
              scale={[size[0] * 0.86, ft(0.9), size[2] * 0.86]}
              material={shrub}
              castShadow={shadows}
            />
          </group>
        )
      })}
    </group>
  )
}

/**
 * THE SIT-OUT SCREEN: vertical battens across the front-south edge of the
 * first floor, standing on the parapet, with a pergola head over them.
 *
 * The sheet draws this as a row of bars and two lounge chairs behind it. The
 * chairs are a placement variant; the screen is architecture that no wall or
 * slab could express, so it lives here.
 */
function SitoutScreen({ shadows }: { shadows: boolean }) {
  const timber = useMemo(() => surface(null, { color: '#7A5B3E', roughness: 0.78 }), [])
  const count = Math.max(2, Math.round((SITOUT.x1Ft - SITOUT.x0Ft) / SITOUT.spacingFt))
  const step = (SITOUT.x1Ft - SITOUT.x0Ft) / (count - 1)
  const height = SITOUT.topFt - SITOUT.baseFt

  return (
    <group name="sitout-screen">
      {Array.from({ length: count }, (_, i) => (
        <mesh
          key={i}
          geometry={boxGeometry()}
          position={[
            ft(SITOUT.x0Ft + step * i),
            ft(SITOUT.baseFt + height / 2),
            ft(SITOUT.zFt),
          ]}
          scale={[ft(SITOUT.battenFt), ft(height), ft(SITOUT.battenFt)]}
          material={timber}
          castShadow={shadows}
          receiveShadow={shadows}
        />
      ))}
      {/* The pergola head the battens carry. */}
      <mesh
        geometry={boxGeometry()}
        position={[
          ft((SITOUT.x0Ft + SITOUT.x1Ft) / 2),
          ft(SITOUT.topFt + 0.2),
          ft(SITOUT.zFt),
        ]}
        scale={[ft(SITOUT.x1Ft - SITOUT.x0Ft + 0.6), ft(0.4), ft(0.7)]}
        material={timber}
        castShadow={shadows}
      />
    </group>
  )
}

function CurtainSet({
  name,
  panels,
  scale,
  material,
  shadows,
}: {
  name: string
  panels: Array<[number, number, number]>
  scale: [number, number, number]
  material: THREE.Material
  shadows: boolean
}) {
  const ref = useRef<THREE.InstancedMesh>(null)

  useLayoutEffect(() => {
    const mesh = ref.current
    if (!mesh) return
    const m = new THREE.Matrix4()
    const identity = new THREE.Quaternion()
    const size = new THREE.Vector3(ft(scale[0]), ft(scale[1]), ft(scale[2]))
    panels.forEach(([x, z, levelFt], i) => {
      m.compose(
        new THREE.Vector3(ft(x), ft(levelFt + CURTAIN.centreFt), ft(z)),
        identity,
        size,
      )
      mesh.setMatrixAt(i, m)
    })
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingSphere()
  }, [panels, scale])

  if (panels.length === 0) return null

  return (
    <instancedMesh
      ref={ref}
      name={name}
      args={[boxGeometry(), material, panels.length]}
      castShadow={shadows}
    />
  )
}

/** Three blades around a hub, merged into one geometry centred on the hub. */
function rotorGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  for (let b = 0; b < 3; b++) {
    const angle = (b / 3) * Math.PI * 2
    const g = new THREE.BoxGeometry(ft(0.55), 0.014, ft(3.4))
    g.translate(0, 0, ft(1.9))
    g.rotateY(angle)
    parts.push(g)
  }
  // The hub itself, so the blades meet something.
  const hub = new THREE.CylinderGeometry(ft(0.35), ft(0.35), ft(0.28), 10)
  parts.push(hub)
  const merged = mergeGeometries(parts, false)
  for (const p of parts) p.dispose()
  return merged ?? new THREE.BufferGeometry()
}

function Fans({
  metal,
  blade,
  shadows,
}: {
  metal: THREE.Material
  blade: THREE.Material
  shadows: boolean
}) {
  const rods = useRef<THREE.InstancedMesh>(null)
  const rotors = useRef<THREE.InstancedMesh>(null)
  const rotor = useMemo(rotorGeometry, [])
  useEffect(() => () => rotor.dispose(), [rotor])

  useLayoutEffect(() => {
    const m = new THREE.Matrix4()
    const identity = new THREE.Quaternion()
    const unit = new THREE.Vector3(1, 1, 1)

    FANS.forEach(([x, z, levelFt], i) => {
      const rodTop = levelFt + CEILING_FT
      const rodLength = 0.9
      m.compose(
        new THREE.Vector3(ft(x), ft(rodTop - rodLength / 2), ft(z)),
        identity,
        new THREE.Vector3(0.045, ft(rodLength), 0.045),
      )
      rods.current?.setMatrixAt(i, m)

      // The rotor's origin IS the hub, so the ambient rotation about local Y
      // is the fan turning.
      m.compose(new THREE.Vector3(ft(x), ft(rodTop - rodLength), ft(z)), identity, unit)
      rotors.current?.setMatrixAt(i, m)
    })
    for (const mesh of [rods.current, rotors.current]) {
      if (!mesh) continue
      mesh.instanceMatrix.needsUpdate = true
      mesh.computeBoundingSphere()
    }
  }, [])

  return (
    <group>
      <instancedMesh
        ref={rods}
        args={[cylinderGeometry(6), metal, FANS.length]}
        castShadow={shadows}
      />
      <instancedMesh
        ref={rotors}
        name="ceiling-fans"
        args={[rotor, blade, FANS.length]}
        castShadow={shadows}
      />
    </group>
  )
}
