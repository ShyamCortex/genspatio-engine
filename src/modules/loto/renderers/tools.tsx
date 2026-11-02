/**
 * The tools on the bench: hasp, padlock, danger tag and voltage tester.
 *
 * Each one hides itself once it is in the trainee's hand or fitted to the
 * isolator, so the bench is an honest picture of what is still available.
 * Hero standard: bevelled everywhere, real construction (a half-torus
 * shackle with straight legs, a scissored hasp with its eye row, an eyelet
 * and lanyard on the tag, leads that actually sag between tester and
 * probes), weathered like pocket-carried kit.
 */

import { useMemo } from 'react'
import * as THREE from 'three'
import type { RendererProps } from '@engine/types/module'
import { flag, text } from '@engine/types/world'
import { cylinderGeometry, roundedBoxGeometry, torusGeometry } from '@engine/scene/geometry'
import { sceneColors, SAFETY } from './colors'
import { heroSurfacesFor, paint, surfacesFor, tint } from './surfaces'
import { Decal } from './decals'
import { CARRY, W } from '../config/ids'

const gone = (world: Parameters<typeof text>[0], carried: string, fitted: string) =>
  text(world, W.carrying) === carried || flag(world, fitted)

/** Half-torus shackle, shared by every padlock drawn anywhere. */
let shackleCache: THREE.TorusGeometry | null = null
const shackleGeometry = (): THREE.TorusGeometry => {
  if (!shackleCache) shackleCache = new THREE.TorusGeometry(0.5, 0.13, 10, 20, Math.PI)
  return shackleCache
}

export function Hasp({ world, teachView, quality, highlighted }: RendererProps) {
  const c = sceneColors(teachView)
  const S = surfacesFor(c)
  if (gone(world, CARRY.hasp, W.haspFitted)) return null
  const detailed = quality !== 'low'

  const metal = highlighted ? tint(c.accent, { roughness: 0.3, metalness: 1 }) : S.hardware

  return (
    <group>
      {/* Two scissored plates and the big isolator ring. */}
      <mesh geometry={roundedBoxGeometry(0.24, 0.09, 0.045, 0.014)} material={metal} castShadow />
      <mesh geometry={roundedBoxGeometry(0.2, 0.07, 0.03, 0.012)} material={metal} position={[0.02, 0.015, 0.014]} rotation={[0, 0, 0.14]} castShadow />
      <mesh
        geometry={torusGeometry(quality !== 'low' ? 18 : 8, 7)}
        material={metal}
        position={[-0.1, 0.03, 0]}
        scale={0.14}
        rotation={[0, Math.PI / 2, 0]}
        castShadow
      />
      {/* The row of eyes a whole crew's padlocks would go through. */}
      {detailed &&
        [0.02, 0.065, 0.11].map((x) => (
          <mesh key={x} geometry={torusGeometry(10, 6)} material={metal} position={[x, -0.045, 0.01]} scale={0.028} rotation={[Math.PI / 2, 0, 0]} />
        ))}
    </group>
  )
}

export function Padlock({ world, teachView, quality, highlighted }: RendererProps) {
  const c = sceneColors(teachView)
  const S = surfacesFor(c)
  const H = heroSurfacesFor(c)
  if (gone(world, CARRY.padlock, W.lockApplied)) return null
  const detailed = quality !== 'low'

  const body = highlighted ? paint(c.accent, { roughness: 0.35, repeat: 6 }) : H.padlockBody

  return (
    <group>
      <mesh geometry={roundedBoxGeometry(0.16, 0.19, 0.08, 0.025)} material={body} castShadow />
      {/* Shackle: arc over, straight legs into the body. */}
      <mesh geometry={shackleGeometry()} material={S.hardware} position={[0, 0.095, 0]} scale={0.115} rotation={[0, Math.PI / 2, 0]} castShadow />
      {[-0.057, 0.057].map((x) => (
        <mesh key={x} geometry={cylinderGeometry(10)} material={S.hardware} position={[x, 0.075, 0]} scale={[0.03, 0.05, 0.03]} />
      ))}
      {/* Keyway and the brand plate of a lock that gets used. */}
      <mesh
        geometry={cylinderGeometry(10)}
        material={tint(SAFETY.padlockShackle, { roughness: 0.35, metalness: 1 })}
        position={[0, -0.03, 0.042]}
        scale={[0.04, 0.01, 0.04]}
        rotation={[Math.PI / 2, 0, 0]}
      />
      {detailed && (
        <mesh geometry={roundedBoxGeometry(0.09, 0.035, 0.006, 0.003)} material={S.hardware} position={[0, 0.045, 0.042]} />
      )}
    </group>
  )
}

export function DangerTag({ world, teachView, quality, highlighted }: RendererProps) {
  const c = sceneColors(teachView)
  const S = surfacesFor(c)
  if (gone(world, CARRY.tag, W.tagged)) return null
  const detailed = quality !== 'low'

  const card = highlighted
    ? tint(c.accent, { roughness: 0.9, metalness: 0 })
    : tint(SAFETY.tagWhite, { roughness: 0.92, metalness: 0 })

  return (
    <group rotation={[-Math.PI / 2.4, 0, 0]}>
      <mesh geometry={roundedBoxGeometry(0.22, 0.32, 0.01, 0.005)} material={card} castShadow />
      {!highlighted && <Decal kind="dangerTag" position={[0, 0, 0.008]} size={[0.21, 0.31]} />}
      {/* Eyelet and a short loop of lanyard lying on the bench. */}
      <mesh geometry={torusGeometry(12, 6)} material={S.hardware} position={[0, 0.145, 0.004]} scale={0.024} />
      {detailed && (
        <mesh geometry={torusGeometry(16, 6)} material={tint('#c9b98a', { roughness: 0.8 })} position={[0.05, 0.2, 0.01]} scale={[0.06, 0.04, 0.05]} rotation={[0.3, 0.5, 0]} />
      )}
    </group>
  )
}

export function Tester({ world, teachView, quality, highlighted }: RendererProps) {
  const c = sceneColors(teachView)
  const H = heroSurfacesFor(c)
  const detailed = quality !== 'low'
  const cyl = cylinderGeometry(detailed ? 12 : 6)
  if (text(world, W.carrying) === CARRY.tester) return null

  const body = highlighted ? paint(c.accent, { roughness: 0.4, repeat: 8 }) : H.testerBody
  const tipMetal = tint(c.metal, { roughness: 0.2, metalness: 1 })

  // The leads: catenary tubes from the body's ends to each probe. Built once —
  // the tester only ever lies in this pose on the bench.
  const leads = useMemo(() => {
    if (!detailed) return null
    const lead = (side: 1 | -1): THREE.TubeGeometry => {
      const from = new THREE.Vector3(side * 0.14, 0.01, 0.02)
      const to = new THREE.Vector3(side * 0.22, 0.005, 0)
      const mid = new THREE.Vector3(side * 0.19, -0.028, 0.045)
      return new THREE.TubeGeometry(new THREE.CatmullRomCurve3([from, mid, to]), 16, 0.006, 6)
    }
    return { left: lead(-1), right: lead(1) }
  }, [detailed])

  return (
    <group>
      <mesh geometry={roundedBoxGeometry(0.3, 0.13, 0.09, 0.02)} material={body} castShadow />
      {/* Display window and range switch. */}
      <mesh
        geometry={roundedBoxGeometry(0.16, 0.05, 0.01, 0.004)}
        material={tint('#10151a', { roughness: 0.2, metalness: 0.1 })}
        position={[0, 0.02, 0.048]}
      />
      {detailed && (
        <mesh geometry={cyl} material={tint('#3a444d', { roughness: 0.5 })} position={[0.09, -0.03, 0.05]} rotation={[Math.PI / 2, 0, 0]} scale={[0.03, 0.012, 0.03]} />
      )}

      {/* Probes on their sagging leads. */}
      {leads && (
        <>
          <mesh geometry={leads.left} material={tint(SAFETY.testerBlack, { roughness: 0.75 })} />
          <mesh geometry={leads.right} material={tint(SAFETY.testerRed, { roughness: 0.75 })} />
        </>
      )}
      {[
        { x: -0.22, color: SAFETY.testerBlack },
        { x: 0.22, color: SAFETY.testerRed },
      ].map((probe) => (
        <group key={probe.x} position={[probe.x, 0, 0]}>
          <mesh geometry={cyl} material={tint(probe.color, { roughness: 0.7 })} rotation={[0, 0, Math.PI / 2]} scale={[0.035, 0.16, 0.035]} castShadow />
          {detailed && (
            <mesh geometry={torusGeometry(10, 6)} material={tipMetal} position={[probe.x > 0 ? 0.06 : -0.06, 0, 0]} scale={0.02} rotation={[0, 0, Math.PI / 2]} />
          )}
          <mesh
            geometry={cyl}
            material={tipMetal}
            position={[probe.x > 0 ? 0.12 : -0.12, 0, 0]}
            rotation={[0, 0, Math.PI / 2]}
            scale={[0.012, 0.1, 0.012]}
            castShadow
          />
        </group>
      ))}
    </group>
  )
}
