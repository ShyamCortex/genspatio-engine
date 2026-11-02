/**
 * The machine being worked on: push-button station, proving unit, motor and the
 * belt-driven load.
 *
 * The motor turning is the strongest signal in the scene that the job is not
 * safe yet, so it spins, and the belt with it.
 */

import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import type { RendererProps } from '@engine/types/module'
import { flag } from '@engine/types/world'
import { cylinderGeometry, roundedBoxGeometry, torusGeometry } from '@engine/scene/geometry'
import { sceneColors, SAFETY } from './colors'
import { heroSurfacesFor, lamp, paint, surfacesFor, tint } from './surfaces'
import { Decal } from './decals'
import { W } from '../config/ids'

export function ButtonStation({ world, teachView, quality, highlighted }: RendererProps) {
  const c = sceneColors(teachView)
  const S = surfacesFor(c)
  const H = heroSurfacesFor(c)
  const detailed = quality !== 'low'
  const cyl = cylinderGeometry(detailed ? 16 : 8)
  const running = flag(world, W.motorRunning)

  const legend = tint('#f2efe6', { roughness: 0.85 })

  return (
    <group>
      {/* Buttons stay exactly on their authored interaction points:
          START at [-0.14, 0.04], STOP at [0.14, 0.04]. */}
      <mesh geometry={roundedBoxGeometry(0.56, 0.36, 0.14, 0.02)} material={H.stationBody} castShadow receiveShadow />

      {/* START, green, left — collar ring, recessed button, lit while running. */}
      <group position={[-0.14, 0.04, 0.07]}>
        <mesh geometry={torusGeometry(detailed ? 18 : 10, 8)} material={S.hardware} scale={0.08} />
        <mesh geometry={cyl} material={lamp(SAFETY.start, running)} rotation={[Math.PI / 2, 0, 0]} scale={[0.12, 0.05, 0.12]} castShadow />
      </group>

      {/* STOP, red mushroom in its guard ring, right. The guard is why a
          shoulder cannot press it and a flat palm can. */}
      <group position={[0.14, 0.04, 0.07]}>
        <mesh geometry={torusGeometry(detailed ? 20 : 10, 8)} material={tint('#c9ced2', { roughness: 0.4, metalness: 0.8 })} scale={0.12} />
        <mesh geometry={cyl} material={paint(SAFETY.stop, { roughness: 0.35, repeat: 6 })} rotation={[Math.PI / 2, 0, 0]} scale={[0.15, 0.055, 0.15]} castShadow />
        <mesh geometry={cyl} material={paint(SAFETY.stop, { roughness: 0.3, repeat: 6 })} position={[0, 0, 0.035]} rotation={[Math.PI / 2, 0, 0]} scale={[0.1, 0.025, 0.1]} />
      </group>

      {/* Legend strip under the pair, gland at the base. */}
      {detailed && (
        <>
          <mesh geometry={roundedBoxGeometry(0.4, 0.05, 0.008, 0.003)} material={legend} position={[0, -0.11, 0.072]} />
          <mesh geometry={cylinderGeometry(10)} material={S.hardware} position={[0, -0.21, 0.02]} scale={[0.045, 0.06, 0.045]} />
        </>
      )}

      {highlighted && (
        <mesh position={[0, 0, -0.08]}>
          <boxGeometry args={[0.75, 0.55, 0.02]} />
          <meshBasicMaterial color={c.accent} transparent opacity={0.3} />
        </mesh>
      )}
    </group>
  )
}

/**
 * The proving unit. Its lamp is always on, because it is a *known* live source —
 * that is the entire reason it exists.
 */
export function ProvingUnit({ world, teachView, quality, highlighted }: RendererProps) {
  const c = sceneColors(teachView)
  const S = surfacesFor(c)
  const detailed = quality !== 'low'
  const cyl = cylinderGeometry(detailed ? 14 : 8)

  // A small contact spark each time the tester proves against this — the
  // LIVE source, and only it, sparks. Driven by the world flags flipping,
  // shown for a quarter second off the shared clock.
  const proved = flag(world, W.testerProvedBefore)
  const provedAfter = flag(world, W.testerProvedAfter)
  const sparkUntil = useRef(-1)
  const lastSeen = useRef({ before: proved, after: provedAfter })
  const spark = useRef<THREE.Sprite>(null)
  const sparkMaterial = useMemo(
    () =>
      new THREE.SpriteMaterial({
        color: '#dceaff',
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    [],
  )

  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    if (proved !== lastSeen.current.before || provedAfter !== lastSeen.current.after) {
      if ((proved && !lastSeen.current.before) || (provedAfter && !lastSeen.current.after)) {
        sparkUntil.current = t + 0.28
      }
      lastSeen.current = { before: proved, after: provedAfter }
    }
    const visible = t < sparkUntil.current
    if (spark.current) {
      spark.current.visible = visible
      if (visible) {
        const k = (sparkUntil.current - t) / 0.28
        spark.current.scale.setScalar(0.06 + 0.12 * (1 - k))
        sparkMaterial.opacity = k * (Math.sin(t * 90) > 0 ? 1 : 0.5)
      }
    }
  })

  return (
    <group>
      <mesh
        geometry={roundedBoxGeometry(0.5, 0.44, 0.2, 0.02)}
        material={paint(c.steel, { roughness: 0.4 })}
        castShadow
        receiveShadow
      />
      {/* The always-lit lamp in its bezel: a KNOWN live source, by design. */}
      <group position={[0, 0.13, 0.105]}>
        {detailed && <mesh geometry={torusGeometry(16, 8)} material={S.hardware} scale={0.075} />}
        <mesh geometry={cyl} material={lamp(c.live, true)} rotation={[Math.PI / 2, 0, 0]} scale={[0.12, 0.04, 0.12]} />
      </group>
      {/* Probe sockets in recessed collars. */}
      {[-0.11, 0.11].map((x) => (
        <group key={x} position={[x, -0.05, 0.105]}>
          {detailed && <mesh geometry={torusGeometry(12, 6)} material={S.steelDark} scale={0.05} />}
          <mesh
            geometry={cyl}
            material={tint(SAFETY.brass, { roughness: 0.28, metalness: 1 })}
            rotation={[Math.PI / 2, 0, 0]}
            scale={[0.07, 0.08, 0.07]}
            castShadow
          />
        </group>
      ))}
      {detailed && (
        <Decal kind="nameplate" position={[0, -0.15, 0.105]} size={[0.2, 0.1]} />
      )}
      <sprite ref={spark} visible={false} material={sparkMaterial} position={[0, -0.05, 0.16]} raycast={() => null} />
      {highlighted && (
        <mesh position={[0, 0, -0.12]}>
          <boxGeometry args={[0.72, 0.66, 0.02]} />
          <meshBasicMaterial color={c.accent} transparent opacity={0.3} />
        </mesh>
      )}
      <mesh geometry={roundedBoxGeometry(0.5, 0.06, 0.2, 0.01)} material={S.steelDark} position={[0, -0.25, 0]} />
    </group>
  )
}

export function Motor({ world, teachView, quality }: RendererProps) {
  const c = sceneColors(teachView)
  const S = surfacesFor(c)
  const H = heroSurfacesFor(c)
  const detailed = quality !== 'low'
  const segments = detailed ? 22 : 10
  const cyl = cylinderGeometry(segments)
  const running = flag(world, W.motorRunning)
  const speed = useRef(0)

  const shaftRef = useRef<THREE.Group>(null)
  const finsRef = useRef<THREE.Group>(null)

  useFrame((_, delta) => {
    // Starts brisk (~1.2s to speed), coasts DOWN over ~3s — a mass shedding
    // energy, not a switch. The audio bed's pitch ramp matches this fall.
    const target = running ? 6.5 : 0
    const ease = running ? 2.5 : 1.0
    speed.current += (target - speed.current) * Math.min(1, delta * ease)
    const step = speed.current * delta
    if (shaftRef.current) shaftRef.current.rotation.x += step
    if (finsRef.current) finsRef.current.rotation.x += step
  })

  return (
    // Named for the ambient system: vibration jitter rides the whole machine
    // (motor AND plinth) while it runs.
    <group name="loto-motor">
      {/* Concrete plinth, cast into the slab — it must MEET the floor, not
          hover over it; a floating plinth un-grounds the whole machine. */}
      <mesh
        geometry={roundedBoxGeometry(1.3, 0.3, 1.05, 0.02)}
        material={H.plinth}
        position={[0, -0.42, 0]}
        castShadow
        receiveShadow
      />
      {/* Foot mounts bolted down — the machine is FIXED to its plinth. */}
      {detailed &&
        ([[-0.42, -0.3], [0.42, -0.3], [-0.42, 0.3], [0.42, 0.3]] as Array<[number, number]>).map(([x, z]) => (
          <group key={`${x},${z}`} position={[x, -0.26, z]}>
            <mesh geometry={roundedBoxGeometry(0.16, 0.05, 0.14, 0.012)} material={S.steelDark} castShadow />
            <mesh geometry={cylinderGeometry(6)} material={S.hardware} position={[0, 0.035, 0]} scale={[0.045, 0.025, 0.045]} />
          </group>
        ))}
      {/* Body */}
      <mesh
        geometry={cyl}
        material={H.motorBody}
        rotation={[0, 0, Math.PI / 2]}
        scale={[0.62, 1.0, 0.62]}
        castShadow
        receiveShadow
      />
      {/* Cooling fins */}
      <group ref={finsRef} rotation={[0, 0, Math.PI / 2]}>
        {[-0.3, -0.1, 0.1, 0.3].map((y) => (
          <mesh key={y} geometry={cyl} material={S.machineWorn} position={[0, y, 0]} scale={[0.68, 0.04, 0.68]} castShadow />
        ))}
      </group>
      {/* Lifting eye on top: how it got onto the plinth. */}
      {detailed && (
        <mesh geometry={torusGeometry(14, 8)} material={S.steelDark} position={[-0.2, 0.34, 0]} scale={0.06} rotation={[0, Math.PI / 2, 0]} castShadow />
      )}
      {/* Terminal box, its gland, and the stub that meets the wall conduit. */}
      <mesh
        geometry={roundedBoxGeometry(0.34, 0.2, 0.34, 0.018)}
        material={S.steelDark}
        position={[0, 0.36, 0]}
        castShadow
      />
      {detailed && (
        <>
          <mesh geometry={cylinderGeometry(10)} material={S.hardware} position={[0, 0.33, -0.19]} rotation={[Math.PI / 2, 0, 0]} scale={[0.04, 0.05, 0.04]} />
          <mesh geometry={cylinderGeometry(10)} material={S.hardware} position={[0, 0.33, -0.26]} rotation={[Math.PI / 2, 0, 0]} scale={[0.03, 0.1, 0.03]} />
        </>
      )}
      {/* Riveted nameplate — the printed face every real motor carries. */}
      <Decal kind="nameplate" position={[0, 0.12, 0.625]} size={[0.28, 0.14]} />
      {/* Shaft and drive pulley, with the grooves the belt actually rides. */}
      <group ref={shaftRef} position={[0.62, 0, 0]}>
        <mesh
          geometry={cyl}
          material={tint(c.metal, { roughness: 0.22, metalness: 1 })}
          rotation={[0, 0, Math.PI / 2]}
          scale={[0.09, 0.36, 0.09]}
          castShadow
        />
        <mesh
          geometry={cyl}
          material={S.machineWorn}
          position={[0.22, 0, 0]}
          rotation={[0, 0, Math.PI / 2]}
          scale={[0.34, 0.11, 0.34]}
          castShadow
        />
        {detailed &&
          [0.185, 0.255].map((x) => (
            <mesh key={x} geometry={torusGeometry(22, 6)} material={tint('#1d1f21', { roughness: 0.9 })} position={[x, 0, 0]} scale={0.34} rotation={[0, Math.PI / 2, 0]} />
          ))}
      </group>
    </group>
  )
}

/**
 * The driven load and the belt.
 *
 * The belt spans back to the motor, so this renderer knows the gap between the
 * two. They are placed as a pair in objects.ts; if one moves, the other and this
 * constant move with it.
 */
const BELT_SPAN = 1.2

export function Load({ world, teachView, quality }: RendererProps) {
  const c = sceneColors(teachView)
  const segments = quality !== 'low' ? 22 : 10
  const cyl = cylinderGeometry(segments)
  const running = flag(world, W.motorRunning)
  const speed = useRef(0)

  const pulleyRef = useRef<THREE.Group>(null)
  // The belt gets its OWN material instance, never the shared tint cache:
  // the ambient scroll element clones whatever it finds on 'loto-belt', and
  // it must find something no other surface in the scene is using.
  const belt = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#23262A', roughness: 0.95, metalness: 0 }),
    [],
  )

  useFrame((_, delta) => {
    const target = running ? 4.2 : 0
    const ease = running ? 2.5 : 1.0
    speed.current += (target - speed.current) * Math.min(1, delta * ease)
    if (pulleyRef.current) pulleyRef.current.rotation.x += speed.current * delta
  })

  return (
    <group>
      <mesh
        geometry={roundedBoxGeometry(0.95, 0.28, 0.95, 0.02)}
        material={heroSurfacesFor(c).plinth}
        position={[0, -0.37, 0]}
        castShadow
        receiveShadow
      />
      <group ref={pulleyRef} position={[-0.38, 0.05, 0]}>
        <mesh
          geometry={cyl}
          material={tint(c.metal, { roughness: 0.3, metalness: 1 })}
          rotation={[0, 0, Math.PI / 2]}
          scale={[0.46, 0.11, 0.46]}
          castShadow
        />
        <mesh
          geometry={torusGeometry(segments, 8)}
          material={belt}
          rotation={[0, Math.PI / 2, 0]}
          scale={0.48}
          castShadow
        />
      </group>
      {/* Belt: two straight runs between the pulleys. Named — the ambient
          system UV-scrolls this group's material while the motor runs. */}
      <group name="loto-belt">
        {[0.2, -0.2].map((y) => (
          <mesh
            key={y}
            geometry={roundedBoxGeometry(BELT_SPAN, 0.06, 0.09, 0.01)}
            material={belt}
            position={[-0.38 - BELT_SPAN / 2, 0.05 + y, 0]}
            castShadow
          />
        ))}
      </group>
      {/* Driven load housing, vented — something is inside, working. */}
      <mesh
        geometry={roundedBoxGeometry(0.6, 0.6, 0.6, 0.03)}
        material={heroSurfacesFor(c).loadBody}
        position={[0.35, 0.05, 0]}
        castShadow
        receiveShadow
      />
      {segments > 10 &&
        [0, 1, 2].map((i) => (
          <mesh
            key={i}
            geometry={roundedBoxGeometry(0.4, 0.025, 0.02, 0.006)}
            material={tint('#22262a', { roughness: 0.8 })}
            position={[0.35, 0.2 - i * 0.07, 0.3]}
            rotation={[0.5, 0, 0]}
          />
        ))}
    </group>
  )
}
