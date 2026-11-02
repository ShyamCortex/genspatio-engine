/**
 * Synthesises every audio asset the modules use, deterministically, and
 * encodes them to mono ogg/vorbis with ffmpeg.
 *
 *   node scripts/generate-audio.mjs
 *
 * Why synthesis instead of downloads: the sounds here are textures (hums,
 * hisses, crackles, thumps), which additive noise-and-mode synthesis does
 * credibly; being self-authored they carry no licence at all, and the script
 * regenerating byte-identical output IS the provenance record. Loops are made
 * seamless by crossfading the tail into the head.
 *
 * Budget: everything together must stay well under 3MB — checked at the end.
 */

import { execFileSync } from 'node:child_process'
import { mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT_DIR = join(ROOT, 'src', 'assets', 'audio')
const SR = 22050

// ---------------------------------------------------------------------------
// Deterministic PRNG — same bytes on every run.
// ---------------------------------------------------------------------------

function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// ---------------------------------------------------------------------------
// DSP bricks
// ---------------------------------------------------------------------------

const seconds = (s) => Math.round(s * SR)

function whiteNoise(n, rand) {
  const out = new Float32Array(n)
  for (let i = 0; i < n; i++) out[i] = rand() * 2 - 1
  return out
}

/** One-pole low-pass, cutoff in Hz. */
function lowpass(input, cutoff) {
  const out = new Float32Array(input.length)
  const alpha = 1 - Math.exp((-2 * Math.PI * cutoff) / SR)
  let y = 0
  for (let i = 0; i < input.length; i++) {
    y += alpha * (input[i] - y)
    out[i] = y
  }
  return out
}

/** One-pole high-pass. */
function highpass(input, cutoff) {
  const lp = lowpass(input, cutoff)
  const out = new Float32Array(input.length)
  for (let i = 0; i < input.length; i++) out[i] = input[i] - lp[i]
  return out
}

const bandpass = (input, low, high) => highpass(lowpass(input, high), low)

function tone(n, freq, { detune = 0, phase = 0 } = {}) {
  const out = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const f = freq + detune * Math.sin((i / SR) * 0.5 * Math.PI * 2)
    out[i] = Math.sin((i / SR) * f * Math.PI * 2 + phase)
  }
  return out
}

function mix(...tracks) {
  const n = Math.max(...tracks.map((t) => t.buffer.length))
  const out = new Float32Array(n)
  for (const { buffer, gain } of tracks) {
    for (let i = 0; i < buffer.length; i++) out[i] += buffer[i] * gain
  }
  return out
}

function envelope(input, attack, decay) {
  const out = new Float32Array(input.length)
  const attackN = seconds(attack)
  for (let i = 0; i < input.length; i++) {
    const a = attackN > 0 ? Math.min(1, i / attackN) : 1
    const d = Math.exp(-i / SR / decay)
    out[i] = input[i] * a * d
  }
  return out
}

/** Amplitude modulation by an LFO in [1-depth, 1]. */
function am(input, hz, depth, shape = 'sine') {
  const out = new Float32Array(input.length)
  for (let i = 0; i < input.length; i++) {
    const p = (i / SR) * hz * Math.PI * 2
    const lfo = shape === 'sine' ? (Math.sin(p) + 1) / 2 : p % (Math.PI * 2) < Math.PI ? 1 : 0
    out[i] = input[i] * (1 - depth + depth * lfo)
  }
  return out
}

/** Crossfade the last `fade` seconds into the first — a seamless loop. */
function loopable(input, fade = 0.5) {
  const fadeN = seconds(fade)
  const n = input.length - fadeN
  const out = new Float32Array(n)
  for (let i = 0; i < n; i++) out[i] = input[i]
  for (let i = 0; i < fadeN; i++) {
    const k = i / fadeN
    out[i] = out[i] * k + input[n + i] * (1 - k)
  }
  return out
}

/** Drop a short sound into a longer buffer at a time offset. */
function place(target, sound, atSec, gain = 1) {
  const start = seconds(atSec)
  for (let i = 0; i < sound.length && start + i < target.length; i++) {
    target[start + i] += sound[i] * gain
  }
}

function normalize(input, peak = 0.85) {
  let max = 0
  for (const v of input) max = Math.max(max, Math.abs(v))
  if (max === 0) return input
  const out = new Float32Array(input.length)
  const k = peak / max
  for (let i = 0; i < input.length; i++) out[i] = input[i] * k
  return out
}

// ---------------------------------------------------------------------------
// The sounds
// ---------------------------------------------------------------------------

/** A decaying metallic strike from inharmonic partials. */
function metallic(rand, modes, decay, n = seconds(0.6)) {
  const parts = modes.map(([freq, gain], i) =>
    ({ buffer: envelope(tone(n, freq, { phase: rand() * 6.28 }), 0.001, decay * (1 - i * 0.12)), gain }),
  )
  const attackNoise = envelope(highpass(whiteNoise(seconds(0.03), rand), 2000), 0.0005, 0.012)
  const out = mix(...parts, { buffer: attackNoise, gain: 0.5 })
  return out
}

function thump(rand, freq = 85, decay = 0.09, scuff = 0.15) {
  const n = seconds(0.3)
  const body = envelope(tone(n, freq, { detune: -20 }), 0.002, decay)
  const noise = envelope(bandpass(whiteNoise(n, rand), 300, 1800), 0.004, decay * scuff * 8)
  return mix({ buffer: body, gain: 1 }, { buffer: noise, gain: scuff })
}

const SOUNDS = {
  /**
   * 2D bed: a suburban morning outside the villa.
   *
   * Three layers, none of them loud. A slow air movement that never quite
   * settles; the distant road, which is a filtered rumble with the occasional
   * vehicle swelling past; and birds. Birds are the hard one — a real call is
   * a frequency-swept whistle with a fast attack, which is exactly what an
   * FM-ish chirp with an exponential envelope produces. Sparse and quiet on
   * purpose: continuous birdsong is the fastest way to make an outdoor scene
   * sound like a screensaver.
   */
  'ambience-morning': () => {
    const rand = mulberry32(909)
    const n = seconds(14)

    const air = am(lowpass(whiteNoise(n, rand), 320), 0.07, 0.45)
    const road = am(lowpass(whiteNoise(n, rand), 130), 0.031, 0.3)

    // Two vehicles over fourteen seconds, each a slow swell and fade.
    const passes = new Float32Array(n)
    for (const at of [3.1, 9.6]) {
      const start = seconds(at)
      const len = seconds(3.4)
      for (let i = 0; i < len && start + i < n; i++) {
        const t = i / len
        passes[start + i] = Math.sin(Math.PI * t) ** 2
      }
    }
    const traffic = bandpass(whiteNoise(n, rand), 90, 900)
    for (let i = 0; i < n; i++) traffic[i] *= passes[i]

    // Birds: short swept whistles, a handful of them, panned nowhere because
    // this is a 2D bed and a bird that tracks the camera is a bird in a box.
    const birds = new Float32Array(n)
    const calls = [0.7, 1.35, 4.2, 4.55, 6.9, 8.4, 11.2, 11.5, 12.9]
    for (const at of calls) {
      const start = seconds(at)
      const len = seconds(0.11 + rand() * 0.07)
      const base = 2100 + rand() * 1700
      const sweep = 380 + rand() * 900
      let phase = 0
      for (let i = 0; i < len && start + i < n; i++) {
        const t = i / len
        // Up then down, which is what most small-bird calls actually do.
        const f = base + sweep * Math.sin(Math.PI * t)
        phase += (2 * Math.PI * f) / SR
        const env = Math.exp(-4.5 * t) * Math.sin(Math.PI * Math.min(1, t * 6))
        birds[start + i] += Math.sin(phase) * env * 0.5
      }
    }

    return normalize(
      loopable(
        mix(
          { buffer: air, gain: 0.55 },
          { buffer: road, gain: 0.5 },
          { buffer: traffic, gain: 0.32 },
          { buffer: birds, gain: 0.26 },
        ),
        1.2,
      ),
      0.42,
    )
  },

  /**
   * Positional: a ceiling fan seen from under it. Blade-pass whoosh over a
   * quiet motor, slower and softer than the workshop's extract fan.
   */
  'ceiling-fan': () => {
    const rand = mulberry32(910)
    const n = seconds(6)
    const air = am(bandpass(whiteNoise(n, rand), 140, 1100), 4.6, 0.5)
    const motor = tone(n, 74, { detune: 1.5 })
    return normalize(
      loopable(mix({ buffer: air, gain: 0.85 }, { buffer: motor, gain: 0.1 }), 0.6),
      0.5,
    )
  },

  /** 2D bed: the hall itself — ventilation air + mains hum + distant drone. */
  'ambience-hall': () => {
    const rand = mulberry32(101)
    const n = seconds(11)
    const air = lowpass(whiteNoise(n, rand), 240)
    const hum = mix(
      { buffer: tone(n, 50), gain: 0.5 },
      { buffer: tone(n, 100, { phase: 1.1 }), gain: 0.28 },
      { buffer: tone(n, 150, { phase: 2.3 }), gain: 0.1 },
    )
    const drone = am(lowpass(whiteNoise(n, rand), 90), 0.13, 0.5)
    return normalize(loopable(mix(
      { buffer: air, gain: 0.5 },
      { buffer: hum, gain: 0.16 },
      { buffer: drone, gain: 0.6 },
    ), 1.0), 0.5)
  },

  /** Positional: fan whoosh — modulated air at blade-pass rate. */
  'vent-fan': () => {
    const rand = mulberry32(202)
    const n = seconds(6)
    const air = am(bandpass(whiteNoise(n, rand), 180, 1400), 13.7, 0.35)
    const motor = tone(n, 122, { detune: 2 })
    return normalize(loopable(mix({ buffer: air, gain: 0.8 }, { buffer: motor, gain: 0.12 }), 0.6), 0.6)
  },

  /** Positional: conveyor — low rumble with a soft return-roller knock. */
  'conveyor': () => {
    const rand = mulberry32(303)
    const n = seconds(6)
    const rumble = am(lowpass(whiteNoise(n, rand), 160), 3.1, 0.25)
    const bed = mix({ buffer: rumble, gain: 0.8 })
    for (let t = 0.35; t < 6; t += 1.25) place(bed, thump(rand, 60, 0.05, 0.35), t, 0.4)
    return normalize(loopable(bed, 0.6), 0.55)
  },

  /** Positional at the panel: fire — hiss bed plus seeded pops. */
  'fire-crackle': () => {
    const rand = mulberry32(404)
    const n = seconds(9)
    const hiss = am(bandpass(whiteNoise(n, rand), 500, 4200), 0.7, 0.4)
    const bed = mix({ buffer: hiss, gain: 0.32 })
    for (let i = 0; i < 90; i++) {
      const at = rand() * 8.4
      const pop = envelope(highpass(whiteNoise(seconds(0.05), rand), 1200), 0.0004, 0.008 + rand() * 0.02)
      place(bed, pop, at, 0.25 + rand() * 0.75)
    }
    for (let i = 0; i < 8; i++) {
      const at = rand() * 8.2
      place(bed, thump(rand, 95 + rand() * 60, 0.04, 0.5), at, 0.3)
    }
    return normalize(loopable(bed, 0.6), 0.8)
  },

  /** 2D while discharging: the extinguisher jet. */
  'discharge-hiss': () => {
    const rand = mulberry32(505)
    const n = seconds(5)
    const jet = am(bandpass(whiteNoise(n, rand), 900, 6500), 8.3, 0.12)
    return normalize(loopable(jet, 0.4), 0.75)
  },

  /** Lifting a cylinder off the rack / setting it down. */
  'clank': () => {
    const rand = mulberry32(606)
    return normalize(envelope(metallic(rand, [
      [287, 1], [412, 0.7], [589, 0.55], [833, 0.4], [1247, 0.25],
    ], 0.16), 0.0005, 0.28), 0.85)
  },

  /** The main switch: a heavy two-stage industrial latch. */
  'latch-heavy': () => {
    const rand = mulberry32(707)
    const bed = new Float32Array(seconds(0.5))
    place(bed, thump(rand, 130, 0.05, 0.5), 0, 1)
    place(bed, metallic(rand, [[520, 0.7], [790, 0.4]], 0.05, seconds(0.15)), 0.02, 0.4)
    place(bed, thump(rand, 95, 0.07, 0.4), 0.14, 1.1)
    return normalize(bed, 0.85)
  },

  /** The extinguisher pin: a scrape and a small ring. */
  'pin-pull': () => {
    const rand = mulberry32(808)
    const n = seconds(0.4)
    const scrape = envelope(bandpass(whiteNoise(n, rand), 1400, 5200), 0.004, 0.06)
    const bed = mix({ buffer: scrape, gain: 0.7 })
    place(bed, metallic(rand, [[905, 0.6], [1330, 0.35]], 0.09, seconds(0.25)), 0.06, 0.5)
    return normalize(bed, 0.8)
  },

  /** Two steps on concrete — loops at a walking cadence. */
  'footsteps': () => {
    const rand = mulberry32(909)
    const bed = new Float32Array(seconds(1.0))
    place(bed, thump(rand, 78, 0.06, 0.6), 0.05, 1)
    place(bed, thump(rand, 71, 0.055, 0.7), 0.55, 0.9)
    return normalize(bed, 0.7)
  },

  /** The call point: an electric fire bell — rapid strikes, long ring. */
  'alarm-bell': () => {
    const rand = mulberry32(111)
    const bed = new Float32Array(seconds(1.8))
    for (let t = 0; t < 1.5; t += 1 / 12) {
      place(bed, envelope(mix(
        { buffer: tone(seconds(0.4), 2650, { phase: rand() * 6 }), gain: 0.8 },
        { buffer: tone(seconds(0.4), 3350, { phase: rand() * 6 }), gain: 0.5 },
        { buffer: tone(seconds(0.4), 1980, { phase: rand() * 6 }), gain: 0.3 },
      ), 0.0005, 0.09), t, 0.8)
    }
    return normalize(bed, 0.72)
  },

  // ---- LOTO (Part C: the FSM-bound soundscape) ----------------------------

  /** Positional at the motor: rotor note + bearing air + fan wash. Loops;
      the bed's pitch ramp does the spin-down, so the tone must sit mid-band. */
  'motor-hum': () => {
    const rand = mulberry32(1201)
    const n = seconds(7)
    const rotor = mix(
      { buffer: tone(n, 92, { detune: 3 }), gain: 0.55 },
      { buffer: tone(n, 184, { phase: 0.9 }), gain: 0.3 },
      { buffer: tone(n, 276, { phase: 2.1 }), gain: 0.12 },
    )
    const air = am(bandpass(whiteNoise(n, rand), 260, 2100), 24.5, 0.3)
    const bearing = am(lowpass(whiteNoise(n, rand), 120), 7.3, 0.2)
    return normalize(loopable(mix(
      { buffer: rotor, gain: 0.5 },
      { buffer: air, gain: 0.28 },
      { buffer: bearing, gain: 0.4 },
    ), 0.8), 0.62)
  },

  /** Positional at the panel: mains hum off the contactor coil — stops the
      instant the isolator opens, which is the point of hearing it. */
  'mains-hum': () => {
    const rand = mulberry32(1302)
    const n = seconds(6)
    const hum = mix(
      { buffer: tone(n, 100), gain: 0.6 },
      { buffer: tone(n, 200, { phase: 1.3 }), gain: 0.3 },
      { buffer: tone(n, 300, { phase: 0.4 }), gain: 0.12 },
    )
    const buzz = am(bandpass(whiteNoise(n, rand), 700, 2600), 100, 0.85)
    return normalize(loopable(mix({ buffer: hum, gain: 0.8 }, { buffer: buzz, gain: 0.1 }), 0.7), 0.5)
  },

  /** A stop/start pushbutton: short spring-loaded mechanical clunk. */
  'button-clunk': () => {
    const rand = mulberry32(1403)
    const bed = new Float32Array(seconds(0.3))
    place(bed, thump(rand, 160, 0.03, 0.4), 0, 0.9)
    place(bed, metallic(rand, [[840, 0.5], [1280, 0.3]], 0.035, seconds(0.1)), 0.015, 0.35)
    return normalize(bed, 0.8)
  },

  /** Tester on the proving unit: two confident continuity beeps. */
  'tester-beep': () => {
    const bed = new Float32Array(seconds(0.5))
    for (const at of [0, 0.22]) {
      place(bed, envelope(mix(
        { buffer: tone(seconds(0.16), 2093), gain: 1 },
        { buffer: tone(seconds(0.16), 4186, { phase: 1.1 }), gain: 0.2 },
      ), 0.004, 0.12), at, 0.8)
    }
    return normalize(bed, 0.7)
  },

  /** Probe tips on a DEAD terminal: contact scratch, and pointedly no beep. */
  'contact-tick': () => {
    const rand = mulberry32(1605)
    const bed = new Float32Array(seconds(0.2))
    place(bed, envelope(bandpass(whiteNoise(seconds(0.05), rand), 1800, 6800), 0.001, 0.02), 0, 0.7)
    place(bed, envelope(bandpass(whiteNoise(seconds(0.04), rand), 2200, 7200), 0.001, 0.014), 0.07, 0.45)
    return normalize(bed, 0.6)
  },

  /** Arc flash: broadband crack, low concussion, sizzle tail. Serious. */
  'arc-crack': () => {
    const rand = mulberry32(1706)
    const bed = new Float32Array(seconds(1.1))
    place(bed, envelope(highpass(whiteNoise(seconds(0.09), rand), 900), 0.0002, 0.05), 0, 1.4)
    place(bed, thump(rand, 55, 0.16, 0.3), 0.005, 1.2)
    place(bed, envelope(highpass(whiteNoise(seconds(0.06), rand), 1400), 0.0004, 0.03), 0.13, 0.8)
    place(bed, envelope(am(bandpass(whiteNoise(seconds(0.8), rand), 1500, 6400), 38, 0.5), 0.01, 0.5), 0.18, 0.35)
    return normalize(bed, 0.92)
  },

  /** 2D bed at whisper level: the plant's occasional distant clank — work
      happening somewhere that is not here. Long loop, mostly silence. */
  'distant-clatter': () => {
    const rand = mulberry32(1908)
    const bed = new Float32Array(seconds(21))
    // Sparse, muffled events: far metal, a dropped something, a double tap.
    const far = (sound) => lowpass(sound, 900)
    place(bed, far(metallic(rand, [[310, 0.8], [472, 0.5], [741, 0.3]], 0.3, seconds(0.9))), 2.4, 0.5)
    place(bed, far(thump(rand, 60, 0.12, 0.4)), 7.1, 0.6)
    place(bed, far(metallic(rand, [[520, 0.6], [815, 0.35]], 0.2, seconds(0.6))), 12.6, 0.4)
    place(bed, far(thump(rand, 74, 0.06, 0.5)), 13.0, 0.35)
    place(bed, far(metallic(rand, [[287, 1], [433, 0.6]], 0.34, seconds(1.0))), 17.8, 0.45)
    return normalize(loopable(bed, 1.2), 0.5)
  },

  /** The coworker re-energises: door, two approaching steps, the contactor
      slamming back in. The motor bed's own spin-up finishes the story. */
  'reenergise': () => {
    const rand = mulberry32(1807)
    const bed = new Float32Array(seconds(2.2))
    place(bed, thump(rand, 70, 0.1, 0.5), 0.05, 0.9)
    place(bed, metallic(rand, [[420, 0.5], [660, 0.3]], 0.06, seconds(0.2)), 0.08, 0.3)
    place(bed, thump(rand, 80, 0.055, 0.6), 0.7, 0.55)
    place(bed, thump(rand, 74, 0.05, 0.7), 1.05, 0.65)
    place(bed, thump(rand, 130, 0.05, 0.5), 1.55, 1.1)
    place(bed, metallic(rand, [[520, 0.7], [790, 0.4]], 0.05, seconds(0.15)), 1.57, 0.5)
    return normalize(bed, 0.85)
  },
}

// ---------------------------------------------------------------------------
// WAV + ffmpeg
// ---------------------------------------------------------------------------

function wavBytes(samples) {
  const data = new Int16Array(samples.length)
  for (let i = 0; i < samples.length; i++) {
    data[i] = Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32767)))
  }
  const header = Buffer.alloc(44)
  header.write('RIFF', 0)
  header.writeUInt32LE(36 + data.byteLength, 4)
  header.write('WAVE', 8)
  header.write('fmt ', 12)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(1, 22)
  header.writeUInt32LE(SR, 24)
  header.writeUInt32LE(SR * 2, 28)
  header.writeUInt16LE(2, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36)
  header.writeUInt32LE(data.byteLength, 40)
  return Buffer.concat([header, Buffer.from(data.buffer)])
}

mkdirSync(OUT_DIR, { recursive: true })
let total = 0
const rows = []

for (const [name, make] of Object.entries(SOUNDS)) {
  const wav = join(tmpdir(), `iti-audio-${name}.wav`)
  writeFileSync(wav, wavBytes(make()))
  const ogg = join(OUT_DIR, `${name}.ogg`)
  rmSync(ogg, { force: true })
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', wav, '-c:a', 'libvorbis', '-q:a', '1', '-ac', '1', ogg])
  rmSync(wav, { force: true })
  const size = statSync(ogg).size
  total += size
  rows.push(`${name}.ogg  ${(size / 1024).toFixed(1)} KB`)
}

console.log(rows.join('\n'))
console.log(`total: ${(total / 1024).toFixed(1)} KB (budget 3072 KB)`)
if (total > 3 * 1024 * 1024) {
  console.error('AUDIO BUDGET EXCEEDED')
  process.exit(1)
}

writeFileSync(
  join(OUT_DIR, 'ATTRIBUTION.md'),
  `# Audio assets\n\nEvery file in this directory is procedurally synthesised by\n\`scripts/generate-audio.mjs\` (deterministic — the script reproduces these\nbytes exactly). No third-party audio material is included, so no external\nlicence applies. Encoded mono ogg/vorbis at ${SR}Hz.\n`,
)
console.log('ATTRIBUTION.md written')
