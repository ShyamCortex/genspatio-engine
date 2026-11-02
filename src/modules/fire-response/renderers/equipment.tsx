/**
 * Everything on the walls: the main switch, the rack and its four cylinders,
 * the alarm call point, the exit door.
 *
 * The extinguishers carry the Indian rack conventions the trainees will meet
 * in life: red bodies, identity by band (cream foam, black CO2, blue powder),
 * and a gauge whose needle sits in the green — because checking it is a step.
 */

import type { RendererProps } from '@engine/types/module'
import { flag, text } from '@engine/types/world'
import {
  boxGeometry,
  circleGeometry,
  coneGeometry,
  cylinderGeometry,
  roundedBoxGeometry,
  sphereGeometry,
} from '@engine/scene/geometry'
import { FIRE_SAFETY, lamp, paint, sceneColors, surfacesFor, tint } from './surfaces'
import { AGENT, OBJ, W } from '../config/ids'

/** Band colour by tool id — the IS-convention identity of each cylinder. */
export const BAND_BY_AGENT: Record<string, string> = {
  [AGENT.water]: FIRE_SAFETY.extinguisherRed, // water is plain red, no band
  [AGENT.foam]: FIRE_SAFETY.bandFoam,
  [AGENT.co2]: FIRE_SAFETY.bandCo2,
  [AGENT.powder]: FIRE_SAFETY.bandPowder,
}

const AGENT_BY_OBJECT: Record<string, string> = {
  [OBJ.extWater]: AGENT.water,
  [OBJ.extFoam]: AGENT.foam,
  [OBJ.extCo2]: AGENT.co2,
  [OBJ.extPowder]: AGENT.powder,
}

export function MainSwitch({ world, teachView, highlighted }: RendererProps) {
  const c = sceneColors(teachView)
  const isolated = flag(world, W.isolated)

  return (
    <group>
      <mesh geometry={roundedBoxGeometry(0.3, 0.42, 0.16, 0.015)} material={paint(FIRE_SAFETY.callPointRed, { roughness: 0.5 })} castShadow />
      {/* The handle: up is ON, thrown down is OFF. */}
      <group position={[0, 0, 0.1]} rotation={[0, 0, isolated ? -1.1 : 0]}>
        <mesh geometry={boxGeometry()} material={tint(FIRE_SAFETY.switchYellow, { roughness: 0.35 })} position={[0, 0.09, 0]} scale={[0.07, 0.24, 0.06]} castShadow />
      </group>
      <mesh geometry={sphereGeometry(10)} material={lamp('#D33', !isolated)} position={[0, -0.15, 0.09]} scale={0.035} />
      {highlighted && (
        <mesh position={[0, 0, -0.1]}>
          <boxGeometry args={[0.45, 0.58, 0.02]} />
          <meshBasicMaterial color={c.accent} transparent opacity={0.3} />
        </mesh>
      )}
    </group>
  )
}

export function Rack({ teachView, highlighted }: RendererProps) {
  const c = sceneColors(teachView)
  const S = surfacesFor(c)

  return (
    <group>
      <mesh geometry={roundedBoxGeometry(1.9, 0.9, 0.06, 0.01)} material={S.steelDark} position={[0.65, -0.15, -0.05]} receiveShadow />
      {/* The red header board every Indian workshop rack carries. */}
      <mesh geometry={roundedBoxGeometry(1.9, 0.22, 0.04, 0.01)} material={paint(FIRE_SAFETY.extinguisherRed)} position={[0.65, 0.35, -0.04]} />
      {highlighted && (
        <mesh position={[0.65, 0, -0.1]}>
          <boxGeometry args={[2.1, 1.2, 0.02]} />
          <meshBasicMaterial color={c.accent} transparent opacity={0.3} />
        </mesh>
      )}
    </group>
  )
}

/**
 * One cylinder on the rack. Which agent it is comes from the object id; it
 * disappears from the rack while the trainee is carrying it.
 */
export function Extinguisher({ object, world, quality, highlighted, teachView }: RendererProps) {
  const c = sceneColors(teachView)
  const agent = AGENT_BY_OBJECT[object.id] ?? AGENT.water
  if (text(world, W.carrying) === agent) return null

  const segments = quality !== 'low' ? 18 : 10
  const band = BAND_BY_AGENT[agent]
  const isCo2 = agent === AGENT.co2

  return (
    <group>
      <mesh
        geometry={cylinderGeometry(segments)}
        material={paint(FIRE_SAFETY.extinguisherRed, { roughness: 0.35 })}
        position={[0, 0.3, 0]}
        scale={[0.17, 0.6, 0.17]}
        castShadow
      />
      {agent !== AGENT.water && (
        <mesh geometry={cylinderGeometry(segments)} material={tint(band)} position={[0, 0.47, 0]} scale={[0.175, 0.12, 0.175]} />
      )}
      {/* Valve and handle. */}
      <mesh geometry={cylinderGeometry(10)} material={tint(FIRE_SAFETY.brass, { metalness: 1, roughness: 0.3 })} position={[0, 0.66, 0]} scale={[0.05, 0.09, 0.05]} />
      <mesh geometry={boxGeometry()} material={tint('#2b2b2b')} position={[0.03, 0.72, 0]} rotation={[0, 0, -0.2]} scale={[0.18, 0.03, 0.04]} />
      {/* CO2 gets its horn instead of a gauge — that is how you spot one. */}
      {isCo2 ? (
        <mesh geometry={coneGeometry(10)} material={tint('#1a1a1a', { roughness: 0.6 })} position={[-0.14, 0.5, 0]} rotation={[0, 0, 2.2]} scale={[0.1, 0.22, 0.1]} />
      ) : (
        <group position={[0, 0.6, 0.06]}>
          <mesh geometry={circleGeometry(12)} material={tint('#f2f2f2')} scale={0.045} />
          <mesh geometry={circleGeometry(12)} material={tint('#2E7D32')} position={[0.008, 0.008, 0.001]} scale={0.02} />
        </group>
      )}
      {highlighted && (
        <mesh position={[0, 0.35, -0.12]}>
          <boxGeometry args={[0.42, 0.85, 0.02]} />
          <meshBasicMaterial color={c.accent} transparent opacity={0.3} />
        </mesh>
      )}
    </group>
  )
}

export function CallPoint({ world, teachView, highlighted }: RendererProps) {
  const c = sceneColors(teachView)
  const raised = flag(world, W.alarmRaised)

  return (
    <group>
      <mesh geometry={roundedBoxGeometry(0.24, 0.24, 0.09, 0.01)} material={paint(FIRE_SAFETY.callPointRed, { roughness: 0.45 })} castShadow />
      {/* The glass: white until struck, dark once the alarm is in. */}
      <mesh geometry={circleGeometry(16)} material={tint(raised ? '#3a3a3a' : '#f5f5f5', { roughness: 0.2 })} position={[0, 0, 0.05]} scale={0.11} />
      <mesh geometry={sphereGeometry(10)} material={lamp('#FF5722', raised)} position={[0, 0.16, 0.03]} scale={0.03} />
      {highlighted && (
        <mesh position={[0, 0, -0.06]}>
          <boxGeometry args={[0.36, 0.4, 0.02]} />
          <meshBasicMaterial color={c.accent} transparent opacity={0.3} />
        </mesh>
      )}
    </group>
  )
}

export function ExitDoor({ teachView, highlighted }: RendererProps) {
  const c = sceneColors(teachView)
  const S = surfacesFor(c)

  return (
    <group>
      <mesh geometry={roundedBoxGeometry(0.95, 2.05, 0.08, 0.01)} material={S.door} castShadow receiveShadow />
      <mesh geometry={boxGeometry()} material={tint('#2b2b2b')} position={[0.32, 0, 0.06]} scale={[0.16, 0.03, 0.03]} />
      {/* The green sign above — lit, because exit signs are. */}
      <group position={[0, 1.25, 0.02]}>
        <mesh geometry={roundedBoxGeometry(0.6, 0.2, 0.05, 0.008)} material={lamp(FIRE_SAFETY.exitGreen, true)} />
        <mesh geometry={coneGeometry(3)} material={tint('#ffffff')} position={[0.18, 0, 0.035]} rotation={[0, 0, -Math.PI / 2]} scale={[0.08, 0.1, 0.02]} />
        <mesh geometry={boxGeometry()} material={tint('#ffffff')} position={[-0.08, 0, 0.035]} scale={[0.22, 0.05, 0.01]} />
      </group>
      {highlighted && (
        <mesh position={[0, 0, -0.06]}>
          <boxGeometry args={[1.1, 2.2, 0.02]} />
          <meshBasicMaterial color={c.accent} transparent opacity={0.3} />
        </mesh>
      )}
    </group>
  )
}
