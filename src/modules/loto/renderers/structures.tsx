/**
 * The room: wall, floor, shelf, notice board and the co-worker.
 *
 * Geometry is still primitives — boxes, cylinders, spheres — because triangles
 * are not what makes this look real. What does is bevelled edges, PBR surfaces
 * with real roughness variation, and an environment to reflect. All three are
 * nearly free on integrated graphics; a downloaded mesh would not be.
 */

import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import type { RendererProps } from '@engine/types/module'
import { flag } from '@engine/types/world'
import {
  boxGeometry,
  cylinderGeometry,
  roundedBoxGeometry,
  sphereGeometry,
  torusGeometry,
} from '@engine/scene/geometry'
import { sceneColors, SAFETY } from './colors'
import { paint, surfacesFor, tint } from './surfaces'
import { W } from '../config/ids'

/**
 * The room: an electrical bay on the edge of a plant floor.
 *
 * Authored in WORLD coordinates — the inner group cancels the object's
 * anchor, because a room is easier to reason about in the same numbers the
 * layout, bounds and colliders use. Everything through this renderer is a
 * fixed dimension a person can check against their own body: the door is
 * 2.1m, the wall band ends at shoulder height, the tray runs at 3.5m.
 *
 * The mesh partition's translucent panel lives here (environment primitives
 * cannot be transparent); its posts and everything beyond are instanced
 * environment props in config/environment.ts.
 */
export function Wall({ teachView, quality }: RendererProps) {
  const c = sceneColors(teachView)
  const S = surfacesFor(c)

  return (
    // The 'wall' object anchors at [0, 2, -3.3]; cancel it.
    <group position={[0, -2, 3.3]}>
      {/* Slab: x -8.5..12 (the plant floor continues past the partition). */}
      <mesh geometry={boxGeometry()} material={S.floor} position={[1.75, -0.06, 2.0]} scale={[20.5, 0.12, 11.4]} receiveShadow />

      {/* Back wall with the painted band and skirting of a working plant. */}
      <mesh geometry={boxGeometry()} material={S.wall} position={[1.75, 2.1, -3.3]} scale={[20.5, 4.2, 0.3]} receiveShadow />
      <mesh geometry={boxGeometry()} material={S.wallBand} position={[1.75, 0.7, -3.14]} scale={[20.5, 1.4, 0.02]} receiveShadow />
      <mesh geometry={roundedBoxGeometry(20.5, 0.18, 0.1, 0.02)} material={S.skirting} position={[1.75, 0.09, -3.1]} />

      {/* Return walls, far enough out that the bounds never reach them. */}
      <mesh geometry={boxGeometry()} material={S.wallSide} position={[-8.5, 2.1, 2.0]} scale={[0.3, 4.2, 11.4]} receiveShadow />
      <mesh geometry={boxGeometry()} material={S.wallSide} position={[12.0, 2.1, 2.0]} scale={[0.3, 4.2, 11.4]} receiveShadow />

      {/* Ceiling: deck over beams. Visible at full up-pitch, cheap to draw. */}
      <mesh geometry={boxGeometry()} material={S.ceiling} position={[1.75, 4.32, 2.0]} scale={[20.5, 0.12, 11.4]} />
      {[-1.2, 1.9, 5.0].map((z) => (
        <mesh key={z} geometry={boxGeometry()} material={S.beam} position={[1.75, 4.12, z]} scale={[20.5, 0.3, 0.16]} />
      ))}

      {/* Rooflights: what the sun and the shafts come THROUGH. Flush panes
          under the deck with a galvanised kerb; the emissive crosses the
          bloom threshold exactly like the benchmark's skylight. One over the
          bay (feeding shaft-bay), one over the plant (shaft-plant). */}
      {([[0.5, 0.6], [8.6, 1.4]] as Array<[number, number]>).map(([x, z]) => (
        <group key={x} position={[x, 4.26, z]}>
          <mesh
            geometry={boxGeometry()}
            material={tint('#e8f0f4', { roughness: 0.35, emissive: '#dfe9ee', emissiveIntensity: 1.5 })}
            scale={[2.6, 0.04, 1.2]}
          />
          <mesh geometry={roundedBoxGeometry(2.76, 0.1, 0.08, 0.015)} material={S.tray} position={[0, -0.02, -0.64]} />
          <mesh geometry={roundedBoxGeometry(2.76, 0.1, 0.08, 0.015)} material={S.tray} position={[0, -0.02, 0.64]} />
          <mesh geometry={roundedBoxGeometry(0.08, 0.1, 1.28, 0.015)} material={S.tray} position={[-1.34, -0.02, 0]} />
          <mesh geometry={roundedBoxGeometry(0.08, 0.1, 1.28, 0.015)} material={S.tray} position={[1.34, -0.02, 0]} />
        </group>
      ))}

      {/* Personnel door, 2.1m in its frame — the room's scale ruler. */}
      <group position={[3.3, 0, -3.08]}>
        <mesh geometry={roundedBoxGeometry(0.95, 2.05, 0.06, 0.012)} material={S.doorLeaf} position={[0, 1.03, 0]} castShadow />
        <mesh geometry={roundedBoxGeometry(1.11, 0.06, 0.1, 0.012)} material={S.skirting} position={[0, 2.12, 0]} />
        {[-0.53, 0.53].map((x) => (
          <mesh key={x} geometry={roundedBoxGeometry(0.06, 2.15, 0.1, 0.012)} material={S.skirting} position={[x, 1.07, 0]} />
        ))}
        <mesh geometry={roundedBoxGeometry(0.3, 0.04, 0.05, 0.01)} material={S.tray} position={[-0.28, 1.02, 0.05]} />
      </group>

      {/* THE ELECTRICAL PATH — pedagogically required to be legible:
          panel → up the wall → tray at 3.5m → drop at the plinth line →
          floor duct → up into the motor's terminal box. */}
      {/* Starts at the panel's centre gland (top of panel = 2.45). */}
      <mesh geometry={cylinderGeometry(12)} material={S.tray} position={[-2.0, 3.0, -3.05]} scale={[0.06, 1.0, 0.06]} />
      <mesh geometry={roundedBoxGeometry(3.9, 0.09, 0.34, 0.015)} material={S.tray} position={[-0.15, 3.5, -3.02]} castShadow />
      {[-1.7, 1.3].map((x) => (
        <mesh key={x} geometry={roundedBoxGeometry(0.05, 0.12, 0.38, 0.012)} material={S.skirting} position={[x, 3.56, -3.02]} />
      ))}
      <mesh geometry={cylinderGeometry(12)} material={S.tray} position={[1.7, 1.82, -3.05]} scale={[0.06, 3.36, 0.06]} />
      <mesh geometry={roundedBoxGeometry(0.3, 0.12, 1.5, 0.02)} material={S.duct} position={[1.66, 0.06, -2.4]} castShadow receiveShadow />
      <mesh geometry={cylinderGeometry(12)} material={S.tray} position={[1.62, 0.45, -1.62]} scale={[0.05, 0.86, 0.05]} />
      <mesh geometry={cylinderGeometry(12)} material={S.tray} position={[1.61, 0.86, -1.44]} rotation={[Math.PI / 2, 0, 0]} scale={[0.05, 0.4, 0.05]} />

      {/* Mesh partition panel: the plant is visibly THERE and visibly not
          yours to walk into. Posts are environment props; this is the mesh. */}
      <mesh position={[5.6, 1.28, 0.7]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[7.35, 2.2]} />
        <meshStandardMaterial
          color="#aeb6bc"
          roughness={0.55}
          metalness={0.6}
          transparent
          opacity={0.22}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      <Signage S={S} />
      <BackgroundLife S={S} detailed={quality !== 'low'} />
    </group>
  )
}

/**
 * Part D: the room's own life and history — the exhaust fan and the bad tube
 * (named, ambient-driven), sagging cable catenaries, oil stains, and the
 * scuffed walkway to the door. All mid/far ground: the readability audit
 * holds every sightline to every step target clear of it.
 */
function BackgroundLife({ S, detailed }: { S: ReturnType<typeof surfacesFor>; detailed: boolean }) {
  const catenaries = useMemo(() => {
    const sag = (a: THREE.Vector3, b: THREE.Vector3, drop: number): THREE.TubeGeometry => {
      const mid = a.clone().add(b).multiplyScalar(0.5)
      mid.y -= drop
      return new THREE.TubeGeometry(new THREE.CatmullRomCurve3([a, mid, b]), 24, 0.016, 6)
    }
    return [
      // Along the back wall past the tray's end, waiting to be terminated.
      sag(new THREE.Vector3(2.3, 3.45, -3.06), new THREE.Vector3(5.3, 3.28, -3.04), 0.45),
      // Across the plant side.
      sag(new THREE.Vector3(6.1, 3.5, -0.6), new THREE.Vector3(9.2, 3.42, -0.4), 0.6),
    ]
  }, [])
  const cableMaterial = tint('#1d1f21', { roughness: 0.9 })

  return (
    <group>
      {/* Exhaust fan high on the back wall, always turning (ambient rotate
          on the named blade group). */}
      <group position={[-6.2, 3.4, -3.12]}>
        <mesh geometry={boxGeometry()} material={S.tray} position={[0, 0, -0.03]} scale={[0.78, 0.78, 0.08]} />
        <mesh geometry={torusGeometry(20, 8)} material={S.skirting} scale={0.62} />
        <group name="loto-exhaust-fan">
          <mesh geometry={cylinderGeometry(10)} material={S.skirting} rotation={[Math.PI / 2, 0, 0]} scale={[0.09, 0.06, 0.09]} />
          {[0, 1, 2].map((i) => (
            <group key={i} rotation={[0, 0, (i * Math.PI * 2) / 3]}>
              <mesh
                geometry={roundedBoxGeometry(0.16, 0.26, 0.02, 0.008)}
                material={S.tray}
                position={[0, 0.17, 0]}
                rotation={[0.45, 0, 0]}
              />
            </group>
          ))}
        </group>
      </group>

      {/* The one bad fluorescent tube, over the plant floor — its flicker
          drives the emissive AND the child light (ambient 'flicker'). */}
      <group name="loto-bad-tube" position={[7.6, 3.35, 0.3]}>
        {[-0.5, 0.5].map((x) => (
          <mesh key={x} geometry={cylinderGeometry(8)} material={S.skirting} position={[x, 0.42, 0]} scale={[0.014, 0.84, 0.014]} />
        ))}
        <mesh geometry={roundedBoxGeometry(1.3, 0.05, 0.12, 0.01)} material={S.tray} />
        <mesh
          geometry={cylinderGeometry(10)}
          material={tint('#dfe5ea', { roughness: 0.3, emissive: '#eaf2ff', emissiveIntensity: 1.8 })}
          position={[0, -0.045, 0]}
          rotation={[0, 0, Math.PI / 2]}
          scale={[0.04, 1.18, 0.04]}
        />
        <pointLight position={[0, -0.2, 0]} intensity={0.45} distance={6} decay={2} color="#eaf2ff" />
      </group>

      {/* Scuffed walkway to the door: painted lines interrupted where boots
          and trolleys have taken them off. Slightly off-parallel, as painted
          by a person. */}
      {([2.78, 3.82] as const).map((x, side) => (
        <group key={x}>
          {([[-2.6, -0.4], [0.1, 2.2], [2.7, 4.6]] as const).map(([z0, z1], i) => (
            <mesh
              key={i}
              geometry={boxGeometry()}
              material={tint('#b8981f', { roughness: 0.85, metalness: 0.05 })}
              position={[x + (side ? -0.01 : 0.012) * i, 0.007, (z0 + z1) / 2]}
              rotation={[0, side ? -0.008 : 0.01, 0]}
              scale={[0.1, 0.012, z1 - z0]}
            />
          ))}
        </group>
      ))}

      {detailed && (
        <>
          {catenaries.map((geometry, i) => (
            <mesh key={i} geometry={geometry} material={cableMaterial} castShadow />
          ))}
          <FloorHistory />
        </>
      )}
    </group>
  )
}

/** One cached blotchy stain texture; a plant floor has a history. */
let stainTexture: THREE.CanvasTexture | null = null

function getStainTexture(): THREE.CanvasTexture | null {
  if (stainTexture) return stainTexture
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const ctx = canvas.getContext('2d')!
  const blobs: Array<[number, number, number, number]> = [
    [128, 124, 90, 0.48],
    [94, 152, 50, 0.4],
    [170, 112, 42, 0.34],
    [142, 182, 28, 0.28],
  ]
  for (const [x, y, r, a] of blobs) {
    const g = ctx.createRadialGradient(x, y, r * 0.15, x, y, r)
    g.addColorStop(0, `rgba(17,15,12,${a})`)
    g.addColorStop(0.75, `rgba(17,15,12,${a * 0.45})`)
    g.addColorStop(1, 'rgba(17,15,12,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 256, 256)
  }
  stainTexture = new THREE.CanvasTexture(canvas)
  return stainTexture
}

const STAINS: Array<{ position: [number, number, number]; size: number; spin: number }> = [
  { position: [-3.6, 0.008, 0.9], size: 2.2, spin: 0.7 },
  { position: [2.7, 0.008, 1.9], size: 1.5, spin: 2.2 },
  // The motor drips where motors drip: by the duct line.
  { position: [1.95, 0.008, -1.95], size: 1.1, spin: 4.1 },
]

function FloorHistory() {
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
      {/* Scuffed patches across the walkway where the paint has been walked off. */}
      {([[3.3, 1.4, 0.3], [3.1, 3.1, 0.15]] as const).map(([x, z, spin], i) => (
        <mesh key={`scuff${i}`} geometry={boxGeometry()} material={tint('#565a5e', { roughness: 0.98 })} position={[x, 0.009, z]} rotation={[0, spin, 0]} scale={[1.3, 0.006, 0.4]} />
      ))}
    </group>
  )
}

/**
 * Wall furniture: shock-hazard diamond by the isolator, panel schedule by
 * the panel, permit-to-work board by the door. Placeholder plates — the
 * printed faces become decal textures in the hero-material pass.
 */
function Signage({ S }: { S: ReturnType<typeof surfacesFor> }) {
  const yellow = tint(SAFETY.isolatorHandle, { roughness: 0.5, metalness: 0.1 })
  const white = tint(SAFETY.paper, { roughness: 0.9 })
  const dark = tint('#2f353a', { roughness: 0.7 })

  return (
    <group>
      {/* Shock hazard: yellow diamond between isolator and buttons. */}
      <group position={[-0.15, 1.95, -3.12]} rotation={[0, 0, Math.PI / 4]}>
        <mesh geometry={roundedBoxGeometry(0.3, 0.3, 0.02, 0.008)} material={yellow} />
        <mesh geometry={roundedBoxGeometry(0.24, 0.24, 0.01, 0.006)} material={dark} position={[0, 0, 0.012]} />
        <mesh geometry={roundedBoxGeometry(0.19, 0.19, 0.008, 0.005)} material={yellow} position={[0, 0, 0.02]} />
      </group>

      {/* Panel schedule beside the panel. */}
      <group position={[-3.5, 1.65, -3.12]}>
        <mesh geometry={roundedBoxGeometry(0.34, 0.46, 0.02, 0.008)} material={dark} />
        <mesh geometry={roundedBoxGeometry(0.3, 0.42, 0.012, 0.006)} material={white} position={[0, 0, 0.012]} />
      </group>

      {/* Permit-to-work board by the door: backing, sheet, clip. */}
      <group position={[2.35, 1.6, -3.11]}>
        <mesh geometry={roundedBoxGeometry(0.52, 0.68, 0.03, 0.01)} material={S.duct} />
        <mesh geometry={roundedBoxGeometry(0.4, 0.54, 0.012, 0.006)} material={white} position={[0, -0.02, 0.02]} />
        <mesh geometry={roundedBoxGeometry(0.12, 0.05, 0.03, 0.01)} material={S.tray} position={[0, 0.26, 0.02]} />
      </group>
    </group>
  )
}

/**
 * The tool bench: 900mm top on legs that reach the floor, with a lower tier.
 * It was a wall bracket shelf; a bench is a piece of furniture a person
 * stands at, and 900mm is the height their hands expect.
 */
export function Shelf({ teachView }: RendererProps) {
  const c = sceneColors(teachView)
  const S = surfacesFor(c)
  return (
    <group>
      {/* Top surface sits at world 0.9 + 0.035. */}
      <mesh
        geometry={roundedBoxGeometry(2.4, 0.07, 0.5, 0.02)}
        material={S.steel}
        position={[0.55, 0, 0]}
        castShadow
        receiveShadow
      />
      {/* Legs to the slab — the object anchors at y 0.9. */}
      {[-0.55, 1.65].map((x) =>
        [-0.19, 0.19].map((z) => (
          <mesh
            key={`${x},${z}`}
            geometry={roundedBoxGeometry(0.06, 0.87, 0.06, 0.012)}
            material={S.steelDark}
            position={[x, -0.465, z]}
            castShadow
          />
        )),
      )}
      {/* Lower tier, the way every real bench grows one. */}
      <mesh
        geometry={roundedBoxGeometry(2.3, 0.05, 0.42, 0.015)}
        material={S.steelDark}
        position={[0.55, -0.52, 0]}
        castShadow
      />
    </group>
  )
}

export function NoticeBoard({ world, teachView, highlighted }: RendererProps) {
  const c = sceneColors(teachView)
  const S = surfacesFor(c)
  const notified = flag(world, W.notified)

  return (
    <group>
      <mesh geometry={roundedBoxGeometry(1.1, 0.85, 0.06, 0.015)} material={S.steelDark} castShadow />
      <mesh position={[0, 0, 0.035]} material={tint(c.bgPanelAlt, { roughness: 0.9 })}>
        <boxGeometry args={[0.98, 0.73, 0.02]} />
      </mesh>

      {/* The notice itself only goes up once the trainee has told everyone. */}
      {notified && (
        <group position={[0, 0.02, 0.06]}>
          <mesh material={tint(SAFETY.paper, { roughness: 0.95, metalness: 0 })} castShadow>
            <boxGeometry args={[0.62, 0.46, 0.012]} />
          </mesh>
          <mesh position={[0, 0.15, 0.008]} material={tint(SAFETY.tagRed, { roughness: 0.85 })}>
            <boxGeometry args={[0.52, 0.09, 0.008]} />
          </mesh>
          {[0.02, -0.06, -0.14].map((y) => (
            <mesh key={y} position={[0, y, 0.008]} material={tint(c.inkFaint, { roughness: 0.9 })}>
              <boxGeometry args={[0.44, 0.025, 0.006]} />
            </mesh>
          ))}
        </group>
      )}

      {highlighted && (
        <mesh position={[0, 0, -0.05]}>
          <boxGeometry args={[1.25, 1.0, 0.02]} />
          <meshBasicMaterial color={c.accent} transparent opacity={0.35} />
        </mesh>
      )}
    </group>
  )
}

/**
 * A stylised figure — hard hat, hi-vis, no face. Deliberately abstract even now
 * that everything else has real surfaces: this is a safety module, and a
 * photoreal person beside a panel that is about to arc would be the wrong image
 * to put in front of a room of teenagers.
 */
export function Coworker({ world, teachView, quality }: RendererProps) {
  const c = sceneColors(teachView)
  const segments = quality !== 'low' ? 16 : 8
  const cyl = cylinderGeometry(segments)
  const groupRef = useRef<THREE.Group>(null)
  const alerted = flag(world, W.reenergizedByOther)

  const vest = paint(alerted ? SAFETY.tagRed : SAFETY.hiVis, { roughness: 0.75, repeat: 3 })
  const helmet = paint(SAFETY.helmet, { roughness: 0.3, repeat: 5 })
  const boots = tint(SAFETY.boots, { roughness: 0.85 })
  const skin = tint(SAFETY.skin, { roughness: 0.75 })
  const band = tint(c.bgPanel, { roughness: 0.5, metalness: 0.2 })

  useFrame(({ clock }) => {
    const group = groupRef.current
    if (!group) return
    const speed = alerted ? 4 : 0.8
    group.rotation.y = Math.sin(clock.elapsedTime * speed) * (alerted ? 0.28 : 0.06)
  })

  return (
    <group ref={groupRef}>
      {[-0.12, 0.12].map((x) => (
        <mesh key={x} geometry={cyl} material={boots} position={[x, 0.38, 0]} scale={[0.16, 0.76, 0.16]} castShadow />
      ))}
      <mesh geometry={cyl} material={vest} position={[0, 1.05, 0]} scale={[0.44, 0.7, 0.3]} castShadow />
      <mesh geometry={cyl} material={band} position={[0, 1.0, 0]} scale={[0.45, 0.1, 0.31]} />
      {[-0.29, 0.29].map((x) => (
        <mesh key={x} geometry={cyl} material={vest} position={[x, 1.05, 0]} scale={[0.13, 0.62, 0.13]} castShadow />
      ))}
      <mesh geometry={sphereGeometry(segments)} material={skin} position={[0, 1.53, 0]} scale={0.29} castShadow />
      <mesh
        geometry={sphereGeometry(segments)}
        material={helmet}
        position={[0, 1.6, 0]}
        scale={[0.34, 0.24, 0.34]}
        castShadow
      />
      <mesh geometry={cyl} material={helmet} position={[0, 1.5, 0]} scale={[0.42, 0.03, 0.42]} />
    </group>
  )
}
