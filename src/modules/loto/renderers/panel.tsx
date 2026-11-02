/**
 * The control panel wall: enclosure with its door swung open, isolator,
 * incoming terminals and the contactor — the hero objects of the module,
 * built to the bevel-everything standard. No naked 90° arris anywhere here:
 * every part is a rounded box or a turned cylinder, carrying construction
 * detail (hinges, latches, glands, gaskets, screws, phase markers) at hero
 * texel density with layered weathering.
 *
 * Detail meshes that only read close-up sit behind `quality !== 'low'` so the
 * LOW tier keeps its draw-call budget; the forms that carry the lesson are
 * unconditional.
 *
 * The isolator still carries the most state: the handle swings, and the
 * hasp, padlock and tag appear on its lock bracket as they are fitted.
 */

import { useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import type { RendererProps } from '@engine/types/module'
import type { World } from '@engine/types/world'
import { flag } from '@engine/types/world'
import { cylinderGeometry, roundedBoxGeometry, torusGeometry } from '@engine/scene/geometry'
import { sceneColors, SAFETY } from './colors'
import { heroSurfacesFor, lamp, surfacesFor, tint } from './surfaces'
import { Decal } from './decals'
import { W } from '../config/ids'

/** How far the door stands open: pushed nearly flat, the working position. */
const DOOR_OPEN_RAD = -2.4

/** A slotted pan-head screw — the detail that says "assembled, not extruded". */
function Screw({
  position,
  material,
  scale = 1,
}: {
  position: [number, number, number]
  material: THREE.Material
  scale?: number
}) {
  return (
    <group position={position} scale={scale}>
      <mesh geometry={cylinderGeometry(10)} material={material} rotation={[Math.PI / 2, 0, 0]} scale={[0.028, 0.012, 0.028]} />
      <mesh material={material} position={[0, 0, 0.007]} rotation={[0, 0, 0.6]}>
        <boxGeometry args={[0.024, 0.004, 0.003]} />
      </mesh>
    </group>
  )
}

export function Panel({ world, teachView, quality }: RendererProps) {
  const c = sceneColors(teachView)
  const S = surfacesFor(c)
  const H = heroSurfacesFor(c)
  const detailed = quality !== 'low'
  const energized = flag(world, W.energized)
  const running = flag(world, W.motorRunning)

  const gasket = tint('#1d1f22', { roughness: 0.9 })
  const wireColors = ['#c62828', '#f2b705', '#2f6db3']

  return (
    <group>
      {/* Carcass with return flanges around the opening. */}
      <mesh geometry={roundedBoxGeometry(1.2, 1.8, 0.36, 0.02)} material={H.panelBody} castShadow receiveShadow />
      {[
        { p: [0, 0.855, 0.185] as const, s: [1.2, 0.09, 0.05] as const },
        { p: [0, -0.855, 0.185] as const, s: [1.2, 0.09, 0.05] as const },
        { p: [-0.5625, 0, 0.185] as const, s: [0.075, 1.8, 0.05] as const },
        { p: [0.5625, 0, 0.185] as const, s: [0.075, 1.8, 0.05] as const },
      ].map(({ p, s }, i) => (
        <mesh key={i} geometry={roundedBoxGeometry(s[0], s[1], s[2], 0.012)} material={H.panelBody} position={[p[0], p[1], p[2]]} castShadow />
      ))}
      {/* Gasket seam just inside the flange — the dark line that says "sealed". */}
      {detailed &&
        [
          { p: [0, 0.8, 0.175] as const, s: [1.04, 0.03, 0.02] as const },
          { p: [0, -0.8, 0.175] as const, s: [1.04, 0.03, 0.02] as const },
          { p: [-0.51, 0, 0.175] as const, s: [0.03, 1.64, 0.02] as const },
          { p: [0.51, 0, 0.175] as const, s: [0.03, 1.64, 0.02] as const },
        ].map(({ p, s }, i) => (
          <mesh key={i} material={gasket} position={[p[0], p[1], p[2]]}>
            <boxGeometry args={[s[0], s[1], s[2]]} />
          </mesh>
        ))}

      {/* Recessed interior: the plate the terminals and contactor mount on. */}
      <mesh geometry={roundedBoxGeometry(1.06, 1.66, 0.02, 0.008)} material={H.panelInterior} position={[0, 0, 0.05]} receiveShadow />
      {/* Phase loom dropping to the incoming terminals. */}
      {detailed &&
        wireColors.map((color, i) => (
          <mesh
            key={color}
            geometry={cylinderGeometry(8)}
            material={tint(color, { roughness: 0.6 })}
            position={[-0.58 + i * 0.035, 0.42, 0.075]}
            scale={[0.024, 0.62, 0.024]}
          />
        ))}

      {/* The door, hinged at the left edge, pushed open toward the wall. */}
      <group position={[-0.6, 0, 0.19]} rotation={[0, DOOR_OPEN_RAD, 0]}>
        <mesh
          geometry={roundedBoxGeometry(1.14, 1.7, 0.045, 0.015)}
          material={H.panelDoor}
          position={[0.585, 0, 0.028]}
          castShadow
          receiveShadow
        />
        {/* What the camera sees is the door's outer face: louvres low,
            latches at the free edge, the schedule pocket mid-face. */}
        {detailed &&
          [0, 1, 2, 3, 4].map((i) => (
            <mesh
              key={i}
              geometry={roundedBoxGeometry(0.42, 0.022, 0.018, 0.006)}
              material={H.panelDoor}
              position={[0.585, -0.44 - i * 0.055, 0.002]}
              rotation={[0.55, 0, 0]}
            />
          ))}
        {[0.55, -0.55].map((y) => (
          <group key={y} position={[1.09, y, 0.028]}>
            <mesh geometry={cylinderGeometry(10)} material={S.hardware} rotation={[Math.PI / 2, 0, 0]} scale={[0.05, 0.05, 0.05]} castShadow />
            <mesh geometry={roundedBoxGeometry(0.09, 0.024, 0.02, 0.006)} material={S.hardware} position={[0, 0, 0.032]} rotation={[0, 0, 0.5]} />
          </group>
        ))}
        <Decal kind="schedule" position={[0.585, 0.18, -0.002]} rotation={[0, Math.PI, 0]} size={[0.36, 0.48]} />
        {detailed && (
          <mesh geometry={roundedBoxGeometry(0.4, 0.14, 0.02, 0.008)} material={H.panelDoor} position={[0.585, -0.14, -0.012]} />
        )}
        {/* Hinge knuckles on the pivot line. */}
        {[-0.6, 0, 0.6].map((y) => (
          <mesh key={y} geometry={cylinderGeometry(10)} material={S.hardware} position={[0, y, 0.028]} scale={[0.036, 0.1, 0.036]} castShadow />
        ))}
      </group>

      {/* Fascia lamps above the opening: SUPPLY red, RUN green. The pair is
          Part C's whole story — stopped is not isolated. */}
      {[
        { x: 0.32, color: c.live, on: energized },
        { x: 0.1, color: SAFETY.start, on: running },
      ].map(({ x, color, on }) => (
        <group key={x} position={[x, 0.855, 0.21]}>
          <mesh geometry={torusGeometry(16, 8)} material={S.hardware} scale={0.055} />
          <mesh geometry={cylinderGeometry(12)} material={lamp(color, on)} rotation={[Math.PI / 2, 0, 0]} scale={[0.075, 0.03, 0.075]} />
        </group>
      ))}

      {/* Gland plate on top: three glands, the middle one feeding the wall
          conduit directly above. */}
      {[-0.15, 0, 0.15].map((x, i) => (
        <group key={x} position={[x, 0.915, 0]}>
          <mesh geometry={cylinderGeometry(12)} material={S.hardware} scale={[0.058, 0.07, 0.058]} castShadow />
          {detailed && i === 1 && (
            <mesh geometry={torusGeometry(14, 8)} material={S.hardware} position={[0, 0.028, 0]} rotation={[Math.PI / 2, 0, 0]} scale={0.052} />
          )}
        </group>
      ))}

      <Decal kind="nameplate" position={[-0.33, 0.855, 0.215]} size={[0.22, 0.11]} />
      {detailed && (
        <>
          <Screw position={[-0.56, 0.85, 0.215]} material={S.hardware} />
          <Screw position={[0.56, 0.85, 0.215]} material={S.hardware} />
          <Screw position={[-0.56, -0.85, 0.215]} material={S.hardware} />
          <Screw position={[0.56, -0.85, 0.215]} material={S.hardware} />
        </>
      )}

      <Ammeter world={world} />
    </group>
  )
}

/**
 * The load ammeter on the fascia: swings to its running deflection when the
 * motor draws current, falls to zero when it stops. The renderer owns the
 * DEFLECTION (an outer group eased toward the world's answer); the ambient
 * system owns the FLUTTER (a named inner group it jitters while running) —
 * two nested groups so neither fights the other.
 */
function Ammeter({ world }: { world: World }) {
  const running = flag(world, W.motorRunning)
  const deflect = useRef<THREE.Group>(null)

  useFrame((_, delta) => {
    const group = deflect.current
    if (!group) return
    // Rest points the needle to the left stop; load swings it past centre.
    const target = running ? -0.55 : 0.55
    group.rotation.z += (target - group.rotation.z) * Math.min(1, delta * 3)
  })

  return (
    <group position={[-0.08, 0.855, 0.205]}>
      <mesh geometry={torusGeometry(18, 8)} material={tint('#3a4046', { roughness: 0.45, metalness: 0.8 })} scale={0.068} />
      <mesh geometry={cylinderGeometry(16)} material={tint('#f2efe6', { roughness: 0.85 })} rotation={[Math.PI / 2, 0, 0]} scale={[0.12, 0.016, 0.12]} />
      <group ref={deflect} position={[0, -0.015, 0.012]} rotation={[0, 0, 0.55]}>
        <group name="loto-ammeter-needle">
          <mesh material={tint('#c62828', { roughness: 0.7 })} position={[0, 0.03, 0]}>
            <boxGeometry args={[0.006, 0.06, 0.003]} />
          </mesh>
        </group>
      </group>
      <mesh geometry={cylinderGeometry(10)} material={tint('#22262a', { roughness: 0.6 })} position={[0, -0.015, 0.014]} rotation={[Math.PI / 2, 0, 0]} scale={[0.014, 0.008, 0.014]} />
    </group>
  )
}

// ---------------------------------------------------------------------------

export function Isolator({ world, teachView, quality, highlighted }: RendererProps) {
  const c = sceneColors(teachView)
  const S = surfacesFor(c)
  const H = heroSurfacesFor(c)
  const detailed = quality !== 'low'
  const open = flag(world, W.isolatorOpen)
  const hasp = flag(world, W.haspFitted)
  const locked = flag(world, W.lockApplied)
  const tagged = flag(world, W.tagged)

  const legend = tint('#f2efe6', { roughness: 0.85 })
  const legendInk = tint('#22262a', { roughness: 0.85 })

  const handleRef = useRef<THREE.Group>(null)

  useFrame((_, delta) => {
    const handle = handleRef.current
    if (!handle) return
    // ON is vertical, OFF a quarter turn anticlockwise — as on the real thing.
    const target = open ? Math.PI / 2 : 0
    handle.rotation.z += (target - handle.rotation.z) * Math.min(1, delta * 12)
  })

  return (
    <group>
      {/* Wall standoff, enclosure, face detail. */}
      <mesh geometry={roundedBoxGeometry(0.46, 0.62, 0.05, 0.012)} material={S.steelDark} position={[0, -0.02, 0.025]} receiveShadow />
      <mesh geometry={roundedBoxGeometry(0.4, 0.5, 0.18, 0.022)} material={H.isolatorBody} position={[0, 0.02, 0.14]} castShadow receiveShadow />

      {/* Rotary mechanism: boss, then the handle that swings. */}
      <mesh geometry={cylinderGeometry(18)} material={S.steelDark} position={[0, 0.06, 0.235]} rotation={[Math.PI / 2, 0, 0]} scale={[0.15, 0.03, 0.15]} />
      <group ref={handleRef} position={[0, 0.06, 0.26]}>
        <mesh geometry={cylinderGeometry(16)} material={H.isolatorHandle} rotation={[Math.PI / 2, 0, 0]} scale={[0.1, 0.045, 0.1]} castShadow />
        <mesh geometry={roundedBoxGeometry(0.09, 0.32, 0.06, 0.018)} material={H.isolatorHandle} position={[0, 0.13, 0]} castShadow />
        {detailed &&
          [0.06, 0.13, 0.2].map((y) => (
            <mesh key={y} material={legendInk} position={[0, y, 0.031]}>
              <boxGeometry args={[0.07, 0.012, 0.004]} />
            </mesh>
          ))}
      </group>

      {/* I / O legends beside the boss. */}
      {detailed && (
        <>
          <group position={[0.15, 0.2, 0.232]}>
            <mesh geometry={roundedBoxGeometry(0.08, 0.05, 0.008, 0.003)} material={legend} />
            <mesh material={legendInk} position={[0, 0, 0.005]}>
              <boxGeometry args={[0.008, 0.028, 0.003]} />
            </mesh>
          </group>
          <group position={[0.15, -0.08, 0.232]}>
            <mesh geometry={roundedBoxGeometry(0.08, 0.05, 0.008, 0.003)} material={legend} />
            <mesh geometry={torusGeometry(12, 6)} material={legendInk} position={[0, 0, 0.005]} scale={0.018} />
          </group>
          <Screw position={[-0.16, 0.23, 0.232]} material={S.hardware} scale={0.8} />
          <Screw position={[0.16, 0.23, 0.232]} material={S.hardware} scale={0.8} />
          <Screw position={[-0.16, -0.19, 0.232]} material={S.hardware} scale={0.8} />
        </>
      )}

      {/* Lock bracket: the plate the hasp, padlock and tag all live on. */}
      <mesh geometry={roundedBoxGeometry(0.16, 0.42, 0.03, 0.01)} material={S.steelDark} position={[0, -0.41, 0.15]} castShadow />
      <mesh geometry={torusGeometry(16, 8)} material={S.hardware} position={[0, -0.3, 0.17]} rotation={[0, Math.PI / 2, 0]} scale={0.045} />
      {/* Tag rail out to the side. */}
      <mesh geometry={roundedBoxGeometry(0.3, 0.03, 0.03, 0.01)} material={S.steelDark} position={[0.15, -0.38, 0.15]} />

      {hasp && (
        <group position={[0, -0.3, 0.16]}>
          <mesh geometry={roundedBoxGeometry(0.24, 0.09, 0.045, 0.014)} material={S.hardware} castShadow />
          <mesh geometry={roundedBoxGeometry(0.2, 0.07, 0.03, 0.012)} material={S.hardware} position={[0.02, 0.015, 0.012]} rotation={[0, 0, 0.12]} />
          <mesh geometry={torusGeometry(18, 8)} material={S.hardware} scale={0.15} rotation={[0, Math.PI / 2, 0]} castShadow />
        </group>
      )}

      {locked && (
        <group position={[0, -0.48, 0.16]}>
          <mesh geometry={roundedBoxGeometry(0.16, 0.19, 0.08, 0.025)} material={heroSurfacesFor(c).padlockBody} castShadow />
          <mesh geometry={shackleGeometry()} material={S.hardware} position={[0, 0.095, 0]} scale={0.115} rotation={[0, Math.PI / 2, 0]} castShadow />
          <mesh geometry={cylinderGeometry(10)} material={S.hardware} position={[0, -0.03, 0.045]} rotation={[Math.PI / 2, 0, 0]} scale={[0.04, 0.01, 0.04]} />
        </group>
      )}

      {tagged && (
        // Named: the ambient system sways the hanging tag while it is fitted.
        <group name="loto-tag" position={[0.3, -0.38, 0.16]} rotation={[0, 0, -0.12]}>
          <mesh geometry={torusGeometry(12, 6)} material={S.hardware} position={[0, 0.19, 0]} scale={0.025} />
          <mesh material={tint(c.inkFaint, { roughness: 0.9 })} position={[0, 0.13, 0]}>
            <boxGeometry args={[0.01, 0.1, 0.01]} />
          </mesh>
          <mesh geometry={roundedBoxGeometry(0.22, 0.32, 0.012, 0.006)} material={tint(SAFETY.tagWhite, { roughness: 0.92 })} castShadow />
          <Decal kind="dangerTag" position={[0, 0, 0.009]} size={[0.21, 0.31]} />
        </group>
      )}

      {highlighted && (
        <mesh position={[0, -0.1, 0.02]}>
          <boxGeometry args={[0.7, 1.15, 0.02]} />
          <meshBasicMaterial color={c.accent} transparent opacity={0.28} />
        </mesh>
      )}
    </group>
  )
}

/** Half-torus padlock shackle, cached. */
let shackle: THREE.TorusGeometry | null = null
function shackleGeometry(): THREE.TorusGeometry {
  if (!shackle) shackle = new THREE.TorusGeometry(0.5, 0.13, 10, 20, Math.PI)
  return shackle
}

// ---------------------------------------------------------------------------

export function Terminals({ world, teachView, quality }: RendererProps) {
  const c = sceneColors(teachView)
  const S = surfacesFor(c)
  const detailed = quality !== 'low'
  const cyl = cylinderGeometry(detailed ? 14 : 8)
  const hex = cylinderGeometry(6)
  const proven = flag(world, W.provenDead)

  const brass = tint(SAFETY.brass, { roughness: 0.28, metalness: 1 })
  const copper = tint(SAFETY.copper, { roughness: 0.34, metalness: 1 })
  const bakelite = tint('#2b2320', { roughness: 0.55, metalness: 0.05 })
  const phase = ['#c62828', '#f2b705', '#2f6db3']

  return (
    <group>
      {/* Standoff back to the interior plate, then the moulded block. */}
      <mesh geometry={roundedBoxGeometry(0.74, 0.4, 0.18, 0.015)} material={S.steelDark} position={[0, 0, -0.08]} castShadow receiveShadow />
      <mesh geometry={roundedBoxGeometry(0.66, 0.3, 0.1, 0.014)} material={bakelite} position={[0, 0, 0.02]} castShadow />

      {/* Three studs, bare and inviting — that is the point. Each one is a
          turned stud, washer and hex nut, with its phase mark above. */}
      {[-0.22, 0, 0.22].map((x, i) => (
        <group key={x} position={[x, 0, 0.07]}>
          <mesh geometry={cyl} material={brass} rotation={[Math.PI / 2, 0, 0]} scale={[0.075, 0.09, 0.075]} castShadow />
          {detailed && (
            <mesh geometry={cyl} material={brass} position={[0, 0, 0.02]} rotation={[Math.PI / 2, 0, 0]} scale={[0.1, 0.012, 0.1]} />
          )}
          <mesh geometry={hex} material={brass} position={[0, 0, 0.045]} rotation={[Math.PI / 2, 0, 0]} scale={[0.06, 0.035, 0.06]} castShadow />
          <mesh geometry={roundedBoxGeometry(0.05, 0.26, 0.045, 0.012)} material={copper} position={[0, 0.2, -0.03]} />
          {detailed && (
            <mesh geometry={roundedBoxGeometry(0.05, 0.03, 0.008, 0.003)} material={tint(phase[i], { roughness: 0.7 })} position={[0, 0.13, 0.04]} />
          )}
        </group>
      ))}

      {/*
        A "proved dead" marker, and only that. There is deliberately no live
        indicator: if the scene told you the terminals were live, the trainee
        would never need the tester, and the lesson would be gone.
      */}
      {proven && (
        <mesh geometry={roundedBoxGeometry(0.42, 0.12, 0.03, 0.01)} material={lamp(c.dead, true)} position={[0, -0.26, 0.05]} />
      )}
    </group>
  )
}

// ---------------------------------------------------------------------------

export function Contactor({ world, teachView, quality, highlighted }: RendererProps) {
  const c = sceneColors(teachView)
  const S = surfacesFor(c)
  const detailed = quality !== 'low'
  const hex = cylinderGeometry(6)
  const replaced = flag(world, W.workDone)

  const body = replaced ? tint(c.dead, { roughness: 0.5 }) : S.steelDark
  const brass = tint(SAFETY.brass, { roughness: 0.3, metalness: 1 })

  return (
    <group>
      {/* DIN plate standoff, then the block itself. */}
      <mesh geometry={roundedBoxGeometry(0.56, 0.7, 0.14, 0.014)} material={S.steelDark} position={[0, 0, -0.07]} receiveShadow />
      <mesh geometry={roundedBoxGeometry(0.5, 0.6, 0.24, 0.02)} material={body} castShadow receiveShadow />
      <mesh geometry={roundedBoxGeometry(0.4, 0.2, 0.04, 0.01)} material={S.hardware} position={[0, 0.16, 0.13]} />

      {/* Terminal screws top and bottom — wired both ends, like the real one. */}
      {[-0.14, 0, 0.14].map((x) => (
        <group key={x}>
          <mesh geometry={hex} material={brass} position={[x, 0.26, 0.12]} rotation={[Math.PI / 2, 0, 0]} scale={[0.045, 0.03, 0.045]} castShadow />
          <mesh geometry={roundedBoxGeometry(0.07, 0.14, 0.04, 0.008)} material={brass} position={[x, -0.22, 0.13]} />
        </group>
      ))}
      {detailed && (
        <>
          <mesh geometry={roundedBoxGeometry(0.05, 0.6, 0.03, 0.01)} material={S.hardware} position={[-0.27, 0, -0.02]} />
          <Decal kind="nameplate" position={[0, -0.05, 0.125]} size={[0.15, 0.075]} />
        </>
      )}

      {highlighted && (
        <mesh position={[0, 0, -0.15]}>
          <boxGeometry args={[0.78, 0.88, 0.02]} />
          <meshBasicMaterial color={c.accent} transparent opacity={0.3} />
        </mesh>
      )}
    </group>
  )
}
