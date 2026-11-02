/**
 * Looping beds, mounted inside the Canvas from config.audio.ambient.
 *
 * Each bed is a THREE.Audio (2D) or PositionalAudio (placed) hanging off the
 * one listener. Gain is settled every frame toward its target — volume ×
 * `when` gate × `gainFromWorldKey` scale × master volume × mute — so beds
 * fade in and out rather than clicking, and the fire crackle tracks the
 * hazard value continuously.
 *
 * Nothing plays until the context is running (the first gesture), which is
 * how autoplay policy and muted-by-default are respected.
 */

import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import type { AudioBed, ModuleConfig } from '../types/module'
import type { World } from '../types/world'
import { appState } from '../state/appStore'
import { rampStep } from '../scene/ambient'
import { ensureListener, loadBuffer } from './mixer'

export function AudioLayer({ config, world }: { config: ModuleConfig; world: World }) {
  const camera = useThree((s) => s.camera)
  const worldRef = useRef(world)
  worldRef.current = world

  const beds = config.audio?.ambient ?? []

  // The listener rides the camera whenever a module declares any audio at
  // all, so positional one-shots attenuate correctly too.
  useEffect(() => {
    if (config.audio) ensureListener(camera)
  }, [config, camera])

  if (beds.length === 0) return null
  return (
    <>
      {beds.map((bed) => (
        <Bed key={bed.id} bed={bed} worldRef={worldRef} />
      ))}
    </>
  )
}

// ---------------------------------------------------------------------------

function Bed({ bed, worldRef }: { bed: AudioBed; worldRef: { current: World } }) {
  const camera = useThree((s) => s.camera)
  const group = useRef<THREE.Group>(null)
  const audioRef = useRef<THREE.Audio | THREE.PositionalAudio | null>(null)
  /** Eased 0..1 position along the bed's ramp; starts where `when` says. */
  const activity = useRef(bed.when ? (bed.when(worldRef.current) ? 1 : 0) : 1)

  useEffect(() => {
    const listener = ensureListener(camera)
    let disposed = false

    void loadBuffer(bed.src).then((buffer) => {
      if (!buffer || disposed || !group.current) return
      const audio = bed.position
        ? new THREE.PositionalAudio(listener)
        : new THREE.Audio(listener)
      audio.setBuffer(buffer)
      audio.setLoop(true)
      audio.setVolume(0)
      if (audio instanceof THREE.PositionalAudio) {
        audio.setRefDistance(bed.refDistance ?? 3)
        audio.setRolloffFactor(1.4)
      }
      group.current.add(audio)
      audioRef.current = audio
    })

    return () => {
      disposed = true
      const audio = audioRef.current
      if (audio) {
        try {
          if (audio.isPlaying) audio.stop()
        } catch {
          /* context already closed */
        }
        audio.removeFromParent()
      }
      audioRef.current = null
    }
  }, [bed, camera])

  useFrame((_, delta) => {
    const audio = audioRef.current
    if (!audio) return
    if (audio.context.state !== 'running') return
    if (!audio.isPlaying) {
      try {
        audio.play()
      } catch {
        return
      }
    }

    const state = appState()
    const world = worldRef.current

    // The FSM gate, eased along the bed's ramp. Without a ramp it snaps and
    // only the ~200ms settle below smooths it — the old behaviour exactly.
    const asked = bed.when ? (bed.when(world) ? 1 : 0) : 1
    activity.current = bed.ramp
      ? rampStep(activity.current, asked, Math.min(delta, 0.1), bed.ramp.up ?? 0, bed.ramp.down ?? 0)
      : asked

    let target = (bed.volume ?? 0.5) * activity.current
    if (bed.gainFromWorldKey) {
      const raw = world[bed.gainFromWorldKey.key]
      const max = bed.gainFromWorldKey.max ?? 1
      const value = typeof raw === 'number' ? raw : 0
      target *= THREE.MathUtils.clamp(value / max, 0, 1)
    }
    target *= state.muted ? 0 : state.volume

    // A pitch-riding ramp: the motor's note falls with its speed and climbs
    // back on restart. 0.45 keeps the wound-down tail audible, not subsonic.
    if (bed.ramp?.pitch) {
      audio.setPlaybackRate(0.45 + 0.55 * activity.current)
    }

    // Settle, don't snap: ~200ms fades keep starts and stops from clicking.
    const current = audio.getVolume()
    audio.setVolume(current + (target - current) * Math.min(1, delta * 5))
  })

  return <group ref={group} position={bed.position ?? [0, 0, 0]} />
}
