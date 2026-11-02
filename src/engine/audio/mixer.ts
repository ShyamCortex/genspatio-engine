/**
 * The sample mixer — vendored ogg beds and event sounds, layered over the
 * synth tones in sfx.ts (which remain the engine defaults; a module that
 * declares no audio sounds exactly as it always has).
 *
 * One THREE.AudioListener rides the active camera; looping beds hang off it
 * as (Positional)Audio nodes owned by AudioLayer. This file owns the shared
 * plumbing: the buffer cache, one-shot playback with simple distance
 * attenuation, and the autoplay-policy handshake (nothing sounds before the
 * first gesture resumes the context).
 */

import * as THREE from 'three'
import type { AudioEventSound, ModuleConfig, Vec3 } from '../types/module'
import { findObject, findPoint } from '../types/module'
import { appState } from '../state/appStore'

let listener: THREE.AudioListener | null = null

/** The one listener, parented to whatever camera is active. */
export function ensureListener(camera: THREE.Camera): THREE.AudioListener {
  if (!listener) listener = new THREE.AudioListener()
  if (listener.parent !== camera) camera.add(listener)
  return listener
}

/** Called from the first pointer gesture, next to sfx.primeAudio(). */
export function primeMixer(): void {
  const context = THREE.AudioContext.getContext()
  if (context.state === 'suspended') void context.resume()
}

// ---------------------------------------------------------------------------
// Buffers
// ---------------------------------------------------------------------------

const bufferCache = new Map<string, Promise<AudioBuffer | null>>()

/**
 * Fetch + decode, cached by URL. Data URIs (the single-file build) fetch
 * fine even over file://. A failed sound logs and stays silent — audio must
 * never take the procedure down.
 */
export function loadBuffer(src: string): Promise<AudioBuffer | null> {
  const hit = bufferCache.get(src)
  if (hit) return hit

  const promise = fetch(src)
    .then((r) => r.arrayBuffer())
    .then((data) => THREE.AudioContext.getContext().decodeAudioData(data))
    .catch((error) => {
      console.warn(`[audio] failed to load ${src.slice(0, 64)}…`, error)
      return null
    })
  bufferCache.set(src, promise)
  return promise
}

// ---------------------------------------------------------------------------
// One-shots
// ---------------------------------------------------------------------------

/**
 * Where a point sits in the world: object position + the point's offset
 * turned by the object's yaw. Mirrors how the scene mounts hotspots.
 */
export function pointWorldPosition(config: ModuleConfig, pointId: string): Vec3 | null {
  const point = findPoint(config, pointId)
  if (!point) return null
  const object = findObject(config, point.objectId)
  if (!object) return null
  const yaw = object.rotationY ?? 0
  const scale = object.scale ?? 1
  const [ox, oy, oz] = point.offset
  const cos = Math.cos(yaw)
  const sin = Math.sin(yaw)
  return [
    object.position[0] + (ox * cos + oz * sin) * scale,
    object.position[1] + oy * scale,
    object.position[2] + (-ox * sin + oz * cos) * scale,
  ]
}

/** Camera-to-position gain: full inside refDistance, fading with distance. */
function distanceGain(position: Vec3 | null, refDistance = 3): number {
  if (!position || !listener) return 1
  const cameraPosition = new THREE.Vector3()
  listener.getWorldPosition(cameraPosition)
  const d = cameraPosition.distanceTo(new THREE.Vector3(...position))
  return THREE.MathUtils.clamp(refDistance / Math.max(d, refDistance), 0.15, 1)
}

/**
 * Fire and forget. `fallbackPointId` positions the sound at the point that
 * triggered it when the sound itself names nothing.
 */
export function playEvent(
  config: ModuleConfig,
  sound: AudioEventSound,
  fallbackPointId?: string,
): void {
  const state = appState()
  if (state.muted) return
  const context = THREE.AudioContext.getContext()
  if (context.state === 'suspended') {
    void context.resume()
    if (context.state === 'suspended') return
  }

  const anchorId = sound.atPointId ?? fallbackPointId
  const position = anchorId ? pointWorldPosition(config, anchorId) : null

  void loadBuffer(sound.src).then((buffer) => {
    if (!buffer) return
    const source = context.createBufferSource()
    source.buffer = buffer
    const gain = context.createGain()
    gain.gain.value = (sound.volume ?? 0.7) * state.volume * distanceGain(position)
    source.connect(gain)
    gain.connect(context.destination)
    source.start()
  })
}

/**
 * A one-shot at an arbitrary world position rather than at a declared point.
 *
 * Doors are the reason: a door leaf is architecture, not an interaction point,
 * so it has a position but no point id to hang a sound on. Same gain curve as
 * everything else, so a latch two rooms away is quiet rather than absent.
 */
export function playAt(sound: AudioEventSound, position: Vec3, refDistance = 3): void {
  const state = appState()
  if (state.muted) return
  const context = THREE.AudioContext.getContext()
  if (context.state === 'suspended') {
    void context.resume()
    if (context.state === 'suspended') return
  }
  void loadBuffer(sound.src).then((buffer) => {
    if (!buffer) return
    const source = context.createBufferSource()
    source.buffer = buffer
    const gain = context.createGain()
    gain.gain.value = (sound.volume ?? 0.7) * state.volume * distanceGain(position, refDistance)
    source.connect(gain)
    gain.connect(context.destination)
    source.start()
  })
}

/** The sound for one door opening or closing, if the module declared one. */
export function playDoorEvent(config: ModuleConfig, doorId: string, position: Vec3): void {
  const sound = config.audio?.events?.onDoor?.[doorId] ?? config.audio?.events?.onDoor?.['*']
  if (sound) playAt(sound, position, 2.5)
}

/**
 * A one-shot looped for a duration with a fade at the end — footsteps for
 * exactly as long as the travel flight lasts.
 */
export function playEventFor(sound: AudioEventSound, durationMs: number): void {
  const state = appState()
  if (state.muted) return
  const context = THREE.AudioContext.getContext()
  if (context.state === 'suspended') {
    void context.resume()
    if (context.state === 'suspended') return
  }

  void loadBuffer(sound.src).then((buffer) => {
    if (!buffer) return
    const source = context.createBufferSource()
    source.buffer = buffer
    source.loop = true
    const gain = context.createGain()
    const level = (sound.volume ?? 0.7) * state.volume
    const now = context.currentTime
    const end = now + durationMs / 1000
    gain.gain.setValueAtTime(level, now)
    gain.gain.setValueAtTime(level, Math.max(now, end - 0.15))
    gain.gain.linearRampToValueAtTime(0.0001, end)
    source.connect(gain)
    gain.connect(context.destination)
    source.start(now)
    source.stop(end + 0.05)
  })
}

// ---------------------------------------------------------------------------
// Event routing — the FSM outcomes ARE the events
// ---------------------------------------------------------------------------

/** An accepted action's sound, positioned at the point that was touched. */
export function playPointEvent(config: ModuleConfig, pointId: string): void {
  const sound = config.audio?.events?.onPoint?.[pointId]
  if (sound) playEvent(config, sound, pointId)
}

/** A violation's sound. Returns false if the module declared none. */
export function playRuleEvent(config: ModuleConfig, ruleId: string): boolean {
  const sound = config.audio?.events?.onRule?.[ruleId]
  if (!sound) return false
  playEvent(config, sound)
  return true
}

/** A completed step's sound. Returns false if the module declared none. */
export function playStepCompletedEvent(config: ModuleConfig): boolean {
  const sound = config.audio?.events?.stepCompleted
  if (!sound) return false
  playEvent(config, sound)
  return true
}

/** Footsteps for the whole flight, then the arrival sound. */
export function playTravelEvent(config: ModuleConfig, durationMs: number): void {
  const sound = config.audio?.events?.travel
  if (sound) playEventFor(sound, durationMs)
}

export function playArriveEvent(config: ModuleConfig): void {
  const sound = config.audio?.events?.arrive
  if (sound) playEvent(config, sound)
}
