/**
 * In-scene consequence presentation — the 3D half of what the DOM overlay
 * says in words.
 *
 * An arc flash is not a red border: it is a violent white-blue light from
 * the point that was touched, a few frames of blown-out exposure, and a puff
 * of smoke that hangs after. An alarm is the room pulsing red. Both anchor
 * at the point whose dispatch raised the consequence (sessionStore records
 * it), both are driven off the shared clock from the moment the consequence
 * lands, and both leave the renderer exactly as they found it.
 *
 * Serious, and deliberately not gory — the flash and the smoke are the
 * event; there is no injury imagery anywhere in this engine.
 */

import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import type { ModuleConfig } from '../types/module'
import type { Vec3 } from '../types/world'
import { useSessionStore } from '../state/sessionStore'
import { pointWorldPosition } from '../audio/mixer'

const ARC_SECONDS = 0.9
const SMOKE_SECONDS = 2.2
const ALARM_SECONDS = 2.6

/** One cached soft-disc sprite for flash and smoke alike. */
let discTexture: THREE.CanvasTexture | null = null
function getDiscTexture(): THREE.CanvasTexture | null {
  if (discTexture) return discTexture
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 64
  const ctx = canvas.getContext('2d')!
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 31)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.55, 'rgba(255,255,255,0.4)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 64, 64)
  discTexture = new THREE.CanvasTexture(canvas)
  return discTexture
}

export function ConsequenceFX({ config }: { config: ModuleConfig }) {
  const gl = useThree((s) => s.gl)
  const consequence = useSessionStore((s) => s.consequence)
  const lastPointId = useSessionStore((s) => s.lastPointId)

  const light = useRef<THREE.PointLight>(null)
  const flash = useRef<THREE.Sprite>(null)
  const smoke = useRef<THREE.Sprite>(null)

  /** The live event: seq, kind, anchor, start time (set on first frame). */
  const active = useRef<{
    seq: number
    kind: 'arcFlash' | 'alarm'
    at: Vec3
    startedAt: number
    baseExposure: number
  } | null>(null)

  const materials = useMemo(
    () => ({
      flash: new THREE.SpriteMaterial({
        map: getDiscTexture() ?? undefined,
        color: '#cfe4ff',
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
      smoke: new THREE.SpriteMaterial({
        map: getDiscTexture() ?? undefined,
        color: '#3a3d40',
        transparent: true,
        depthWrite: false,
      }),
    }),
    [],
  )

  // Arm on a new consequence; -1 startedAt means "stamp on next frame" so
  // the animation runs on the render clock, not the wall clock.
  useEffect(() => {
    if (!consequence) return
    if (consequence.effect !== 'arcFlash' && consequence.effect !== 'alarm') return
    const at = (lastPointId ? pointWorldPosition(config, lastPointId) : null) ?? [0, 1.2, 0]
    active.current = {
      seq: consequence.seq,
      kind: consequence.effect,
      at,
      startedAt: -1,
      baseExposure: gl.toneMappingExposure,
    }
  }, [consequence, config, lastPointId, gl])

  // Whatever happens — unmount, restart, mode change — the exposure is
  // handed back exactly as it was found.
  useEffect(
    () => () => {
      const event = active.current
      if (event) gl.toneMappingExposure = event.baseExposure
    },
    [gl],
  )

  useFrame(({ clock }) => {
    const event = active.current
    const lightObj = light.current
    const flashObj = flash.current
    const smokeObj = smoke.current
    if (!lightObj || !flashObj || !smokeObj) return

    if (!event) {
      lightObj.intensity = 0
      flashObj.visible = false
      smokeObj.visible = false
      return
    }
    if (event.startedAt < 0) event.startedAt = clock.elapsedTime
    const t = clock.elapsedTime - event.startedAt

    if (event.kind === 'arcFlash') {
      const done = t > Math.max(ARC_SECONDS, SMOKE_SECONDS)
      // The crack: a savage decay with two re-strikes, the way an arc chatters.
      const k = Math.max(0, 1 - t / ARC_SECONDS)
      const restrike = t < 0.3 ? (Math.sin(t * 92) > 0.55 ? 1 : 0.35) : 1
      const burst = k * k * restrike

      lightObj.position.set(...event.at)
      lightObj.color.set('#bcd6ff')
      lightObj.distance = 9
      lightObj.intensity = 60 * burst

      flashObj.visible = t < ARC_SECONDS
      flashObj.position.set(...event.at)
      flashObj.scale.setScalar(0.35 + t * 2.6)
      materials.flash.opacity = burst

      // Smoke rises out of the flash and thins.
      const s = Math.min(1, t / SMOKE_SECONDS)
      smokeObj.visible = t < SMOKE_SECONDS
      smokeObj.position.set(event.at[0], event.at[1] + 0.15 + s * 0.9, event.at[2])
      smokeObj.scale.setScalar(0.3 + s * 1.4)
      materials.smoke.opacity = 0.5 * Math.sin(Math.min(1, t / SMOKE_SECONDS) * Math.PI)

      // Blown-out exposure for the first frames, dipping BELOW base on the
      // way back — the lights catching their breath — then recovery.
      const exposure =
        t < 0.12
          ? event.baseExposure + 2.4 * (1 - t / 0.12)
          : t < 0.9
            ? event.baseExposure * (0.82 + 0.18 * ((t - 0.12) / 0.78))
            : event.baseExposure
      gl.toneMappingExposure = exposure

      if (done) {
        gl.toneMappingExposure = event.baseExposure
        active.current = null
      }
      return
    }

    // Alarm: the room pulses red from the anchor. No exposure games.
    const done = t > ALARM_SECONDS
    const pulse = (Math.sin(t * Math.PI * 4) + 1) * 0.5
    lightObj.position.set(event.at[0], event.at[1] + 1.2, event.at[2])
    lightObj.color.set('#e03030')
    lightObj.distance = 14
    lightObj.intensity = 6 * pulse * (1 - t / ALARM_SECONDS)
    flashObj.visible = false
    smokeObj.visible = false
    if (done) active.current = null
  })

  return (
    // UI-adjacent, not room: probes must never bake a frozen arc into chrome.
    <group userData={{ noProbe: true }}>
      <pointLight ref={light} intensity={0} decay={2} />
      {/* raycast disabled: FX must never eat a click, and Sprite.raycast
          demands a camera the pointer raycaster does not always carry. */}
      <sprite ref={flash} visible={false} material={materials.flash} raycast={() => null} />
      <sprite ref={smoke} visible={false} material={materials.smoke} raycast={() => null} />
    </group>
  )
}
