/**
 * Sound feedback, synthesised with the Web Audio API.
 *
 * No audio files: nothing to load, nothing to 404 when the folder is copied off
 * a USB stick, and no bytes added to the bundle. The context is created lazily
 * on the first gesture because browsers refuse to start one before that.
 *
 * The motor hum is a held tone rather than a one-shot — a trainee should hear
 * the machine they are about to work on, and hear it stop.
 */

import { appState } from '../state/appStore'

type SoundName = 'click' | 'success' | 'error' | 'alarm' | 'arc' | 'latch'

interface Tone {
  freq: number
  duration: number
  type: OscillatorType
  gain: number
  then?: { freq: number; duration: number }
}

const TONES: Record<SoundName, Tone> = {
  click: { freq: 520, duration: 0.035, type: 'sine', gain: 0.05 },
  latch: { freq: 300, duration: 0.05, type: 'square', gain: 0.05, then: { freq: 190, duration: 0.07 } },
  success: { freq: 620, duration: 0.09, type: 'sine', gain: 0.07, then: { freq: 940, duration: 0.15 } },
  error: { freq: 220, duration: 0.14, type: 'triangle', gain: 0.07 },
  // Two-tone industrial warning.
  alarm: { freq: 740, duration: 0.22, type: 'square', gain: 0.06, then: { freq: 560, duration: 0.28 } },
  arc: { freq: 90, duration: 0.3, type: 'sawtooth', gain: 0.09 },
}

let ctx: AudioContext | null = null

function context(): AudioContext | null {
  if (typeof window === 'undefined') return null
  if (ctx) return ctx
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctor) return null
  try {
    ctx = new Ctor()
  } catch {
    return null
  }
  return ctx
}

function blip(
  ac: AudioContext,
  at: number,
  freq: number,
  duration: number,
  type: OscillatorType,
  gain: number,
) {
  const osc = ac.createOscillator()
  const amp = ac.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freq, at)
  // A short attack/decay envelope — a raw gate produces an audible click.
  amp.gain.setValueAtTime(0, at)
  amp.gain.linearRampToValueAtTime(gain, at + 0.008)
  amp.gain.exponentialRampToValueAtTime(0.0001, at + duration)
  osc.connect(amp)
  amp.connect(ac.destination)
  osc.start(at)
  osc.stop(at + duration + 0.02)
}

export function play(name: SoundName): void {
  if (appState().muted) return
  const ac = context()
  if (!ac) return
  if (ac.state === 'suspended') void ac.resume()

  // The master volume covers the synth tones the same as the sample mixer.
  const master = appState().volume ?? 1
  const tone = TONES[name]
  const now = ac.currentTime
  blip(ac, now, tone.freq, tone.duration, tone.type, tone.gain * master)
  if (tone.then) {
    blip(ac, now + tone.duration * 0.85, tone.then.freq, tone.then.duration, tone.type, tone.gain * master)
  }
  // The arc gets extra detuned layers so it reads as a crack, not a beep.
  if (name === 'arc') {
    blip(ac, now, 143, 0.22, 'square', 0.05 * master)
    blip(ac, now + 0.04, 1400, 0.06, 'sawtooth', 0.03 * master)
  }
}

// ---------------------------------------------------------------------------
// Motor hum
// ---------------------------------------------------------------------------

let hum: { osc: OscillatorNode; sub: OscillatorNode; amp: GainNode } | null = null

export function setMotorRunning(running: boolean): void {
  const ac = context()
  if (!ac) return

  if (!running || appState().muted) {
    if (hum) {
      // Fade out rather than cut, or it clicks.
      const stopping = hum
      hum = null
      stopping.amp.gain.cancelScheduledValues(ac.currentTime)
      stopping.amp.gain.setValueAtTime(stopping.amp.gain.value, ac.currentTime)
      stopping.amp.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + 0.25)
      window.setTimeout(() => {
        try {
          stopping.osc.stop()
          stopping.sub.stop()
        } catch {
          /* already stopped */
        }
      }, 320)
    }
    return
  }

  if (hum) return
  if (ac.state === 'suspended') void ac.resume()

  // Mains hum plus its second harmonic: unmistakably "a motor is running".
  const osc = ac.createOscillator()
  const sub = ac.createOscillator()
  const amp = ac.createGain()
  osc.type = 'sawtooth'
  osc.frequency.value = 100
  sub.type = 'sine'
  sub.frequency.value = 50
  amp.gain.setValueAtTime(0.0001, ac.currentTime)
  amp.gain.exponentialRampToValueAtTime(
    Math.max(0.0002, 0.022 * (appState().volume ?? 1)),
    ac.currentTime + 0.3,
  )
  osc.connect(amp)
  sub.connect(amp)
  amp.connect(ac.destination)
  osc.start()
  sub.start()
  hum = { osc, sub, amp }
}

/** Called from the first pointer gesture so later sounds fire without delay. */
export function primeAudio(): void {
  const ac = context()
  if (ac && ac.state === 'suspended') void ac.resume()
}
