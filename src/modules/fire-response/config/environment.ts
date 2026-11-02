/**
 * The far hall — PURE DATA, all instanced.
 *
 * Everything past the work bay is dressing: columns on a 6m grid, pallet
 * racking, drums, machine housings, a conveyor run, pipe runs and cable
 * trays overhead, and the safety railing that marks the bay edge. One
 * environment prop = one draw call however many instances it carries, and
 * all of it recedes into the fog. Tinted PBR (roughness/metalness per prop —
 * VARIED, because uniform roughness is what makes 3D look fake); movables
 * carry baked blob shadows instead of shadow-map cost.
 */

import type { AmbientElement, EnvironmentProp, EnvironmentTransform } from '@engine/types/module'

const at = (x: number, y: number, z: number, rotationY = 0): EnvironmentTransform => ({
  position: [x, y, z],
  ...(rotationY ? { rotationY } : {}),
})

const spread = (
  positions: Array<[number, number, number] | [number, number, number, number]>,
): EnvironmentTransform[] => positions.map(([x, y, z, ry]) => at(x, y, z, ry ?? 0))

/**
 * Deterministic wobble in [-1,1] — the imperfection pass's whole engine.
 *
 * Every generated position and angle below is nudged by this instead of
 * landing on its exact interval. A 6m column grid that is exactly 6m reads as
 * CAD; the same grid with each column 4cm off and half a degree out of plumb
 * reads as a building someone poured. Seeded, so the hall is the same hall
 * every run and the path tracer sees what the trainee saw.
 */
const wobble = (i: number, salt: number): number => {
  const v = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453
  return (v - Math.floor(v)) * 2 - 1
}

/** 3–7° of lean, signed — the brief's off-axis range for placed props. */
const askew = (i: number, salt: number): number =>
  (0.052 + 0.070 * Math.abs(wobble(i, salt))) * Math.sign(wobble(i, salt + 9))

// Columns hold the roof up on a nominal 6m grid — but a real bay is never
// exactly on grid, and never exactly plumb.
const COLUMN_SPOTS: Array<[number, number, number]> = []
{
  let i = 0
  for (const x of [-24, -18, -12, -6]) {
    for (const z of [4, 12]) {
      COLUMN_SPOTS.push([x + wobble(i, 1) * 0.05, 4.15, z + wobble(i, 2) * 0.05])
      i++
    }
  }
  COLUMN_SPOTS.push([0.04, 4.15, 12.03])
}

// Racking: upright frames plus three beam levels per bay. The frames drift
// along the run and the beams sit at slightly uneven heights, the way racking
// does once it has been knocked and re-levelled a few times.
const RACK_FRAMES: Array<[number, number, number]> = []
const RACK_BEAMS: Array<[number, number, number]> = []
for (let i = 0; i < 6; i++) {
  const x = -25 + i * 2.8 + wobble(i, 3) * 0.06
  RACK_FRAMES.push([x, 3, 14 + wobble(i, 4) * 0.05])
  if (i < 5) {
    for (const [j, y] of [1.5, 3.2, 4.9].entries()) {
      RACK_BEAMS.push([x + 1.4, y + wobble(i * 3 + j, 5) * 0.035, 14])
    }
  }
}

// Conveyor legs, both sides, every two metres — with the small variation of
// something bolted down by hand.
const CONVEYOR_LEGS: Array<[number, number, number]> = []
for (let i = 0; i < 7; i++) {
  const z = 6 + i * 2 + wobble(i, 6) * 0.07
  CONVEYOR_LEGS.push([-7.0 + wobble(i, 7) * 0.03, 0.42, z])
  CONVEYOR_LEGS.push([-6.0 + wobble(i, 8) * 0.03, 0.42, z])
}

// Safety railing along the bay's open edges: left run and front run,
// with the front stopping short of the exit-door corner.
const RAIL_POSTS: Array<[number, number, number]> = []
for (let i = 0; i < 6; i++) RAIL_POSTS.push([-3.7, 0.5, -2.7 + i * 1.22])
for (let i = 0; i < 5; i++) RAIL_POSTS.push([-3.4 + i * 1.22, 0.5, 3.55])

export const ENVIRONMENT: EnvironmentProp[] = [
  {
    id: 'columns',
    blobShadow: true,
    // Structure is painted once and then lives for thirty years: heavy wear,
    // and no two columns weathered alike.
    wear: 0.6,
    primitive: { kind: 'box', size: [0.35, 8.3, 0.35], color: '#5b6770', roughness: 0.5, metalness: 0.85 },
    position: COLUMN_SPOTS[0],
    instances: spread(COLUMN_SPOTS.slice(1)),
  },

  {
    id: 'rack-frames',
    blobShadow: true,
    wear: 0.5,
    primitive: { kind: 'box', size: [0.12, 6, 1.15], color: '#2f6db3', roughness: 0.55, metalness: 0.7 },
    position: RACK_FRAMES[0],
    instances: spread(RACK_FRAMES.slice(1)),
  },
  {
    id: 'rack-beams',
    wear: 0.65,
    primitive: { kind: 'box', size: [2.66, 0.14, 1.05], color: '#c9622b', roughness: 0.5, metalness: 0.7 },
    position: RACK_BEAMS[0],
    instances: spread(RACK_BEAMS.slice(1)),
  },

  {
    // Stacked anyhow: drums get shoved, not placed. Each one leans a little
    // and carries its own amount of grime.
    id: 'drums-blue',
    blobShadow: true,
    wear: 0.5,
    primitive: { kind: 'cylinder', size: [0.62, 0.95, 0.62], color: '#2e5e8e', roughness: 0.45, metalness: 0.6 },
    position: [-5.2, 0.48, 16.4],
    rotation: [askew(0, 11) * 0.35, 0.4, askew(0, 12) * 0.35],
    instances: [
      { position: [-5.87, 0.48, 16.93], rotation: [askew(1, 11) * 0.3, 1.1, askew(1, 12) * 0.3] },
      { position: [-5.31, 0.48, 17.58], rotation: [0, 2.3, askew(2, 12) * 0.4] },
      { position: [-4.58, 0.48, 17.12], rotation: [askew(3, 11) * 0.4, 0.9, 0] },
      { position: [-6.04, 0.48, 15.87], rotation: [0, 1.7, askew(4, 12) * 0.3] },
    ],
  },
  {
    id: 'drums-rust',
    blobShadow: true,
    wear: 0.75,
    primitive: { kind: 'cylinder', size: [0.62, 0.95, 0.62], color: '#8a4a2b', roughness: 0.7, metalness: 0.5 },
    position: [-4.5, 0.48, 15.9],
    rotation: [0, 0.7, askew(5, 12) * 0.5],
    instances: [
      // One on its side, rolled against the rack — nobody stood it back up.
      { position: [-6.62, 0.31, 16.58], rotation: [Math.PI / 2, 0.35, 0] },
      { position: [-5.78, 0.48, 18.31], rotation: [askew(7, 11) * 0.45, 2.1, 0] },
    ],
  },

  {
    id: 'machines',
    blobShadow: true,
    wear: 0.45,
    primitive: { kind: 'box', size: [2.2, 1.9, 1.6], color: '#48594f', roughness: 0.6, metalness: 0.45 },
    position: [-10, 0.95, 7],
    rotationY: askew(8, 13),
    instances: spread([
      [-16.07, 0.95, 6.38, 0.3 + askew(9, 13)],
      [-21.94, 0.95, 7.43, -0.2 + askew(10, 13)],
    ]),
  },
  {
    id: 'machine-cabinets',
    blobShadow: true,
    wear: 0.55,
    primitive: { kind: 'box', size: [1.3, 2.2, 1.2], color: '#5a6470', roughness: 0.45, metalness: 0.65 },
    position: [-13.2, 1.1, 5.6],
    rotationY: askew(11, 13),
    instances: spread([[-19.44, 1.1, 5.87, 0.15 + askew(12, 13)]]),
  },

  {
    id: 'conveyor-belt',
    primitive: { kind: 'box', size: [1.15, 0.14, 14], color: '#343a40', roughness: 0.95, metalness: 0 },
    position: [-6.5, 0.9, 12],
  },
  {
    id: 'conveyor-legs',
    blobShadow: true,
    primitive: { kind: 'box', size: [0.09, 0.84, 0.09], color: '#4d5860', roughness: 0.5, metalness: 0.85 },
    position: CONVEYOR_LEGS[0],
    instances: spread(CONVEYOR_LEGS.slice(1)),
  },

  {
    // Pipe runs along the back wall, lying on their sides.
    id: 'pipes',
    primitive: { kind: 'cylinder', size: [0.22, 27, 0.22], color: '#8a9299', roughness: 0.35, metalness: 0.95 },
    position: [-13.5, 6.6, -2.55],
    rotation: [0, 0, Math.PI / 2],
    instances: [
      { position: [-13.5, 7.05, -2.55], rotation: [0, 0, Math.PI / 2] },
      { position: [-13.5, 7.5, -2.55], rotation: [0, 0, Math.PI / 2] },
    ],
  },
  {
    id: 'cable-tray',
    primitive: { kind: 'box', size: [0.5, 0.08, 18], color: '#6f7a56', roughness: 0.6, metalness: 0.6 },
    position: [3.55, 7.8, 10],
  },

  // ---- Ambient-driven dressing (Step 3) -----------------------------------
  // Wall exhaust fans: a static housing ring and two crossed blade bars per
  // fan. The bars spin about z (their facing axis); because the ambient
  // driver multiplies the spin AFTER the authored transform, the b-bar stays
  // 90° from the a-bar and the pair reads as a four-blade fan.
  {
    id: 'fan-housings',
    primitive: { kind: 'cylinder', size: [1.05, 0.14, 1.05], color: '#39424a', roughness: 0.55, metalness: 0.7 },
    position: [-10, 6.4, -2.82],
    rotation: [Math.PI / 2, 0, 0],
    instances: [{ position: [-19, 6.4, -2.82], rotation: [Math.PI / 2, 0, 0] }],
  },
  {
    id: 'fan-blades-a',
    primitive: { kind: 'box', size: [0.84, 0.1, 0.04], color: '#5b6167', roughness: 0.6, metalness: 0.6 },
    position: [-10, 6.4, -2.74],
    instances: [{ position: [-19, 6.4, -2.74] }],
  },
  {
    id: 'fan-blades-b',
    primitive: { kind: 'box', size: [0.84, 0.1, 0.04], color: '#5b6167', roughness: 0.6, metalness: 0.6 },
    position: [-10, 6.4, -2.74],
    rotation: [0, 0, Math.PI / 2],
    instances: [{ position: [-19, 6.4, -2.74], rotation: [0, 0, Math.PI / 2] }],
  },

  // Tube lights over the far racking: three steady, one going bad.
  {
    id: 'tube-lights',
    primitive: {
      kind: 'box',
      size: [1.3, 0.06, 0.12],
      color: '#d8dee4',
      roughness: 0.4,
      metalness: 0.2,
      emissive: '#e8f2ff',
      emissiveIntensity: 1.5,
    },
    position: [-24, 5.9, 14],
    instances: spread([
      [-16, 5.9, 14],
      [-12, 5.9, 8],
    ]),
  },
  {
    id: 'tube-light-bad',
    primitive: {
      kind: 'box',
      size: [1.3, 0.06, 0.12],
      color: '#d8dee4',
      roughness: 0.4,
      metalness: 0.2,
      emissive: '#e8f2ff',
      emissiveIntensity: 1.5,
    },
    position: [-20, 5.9, 14],
  },

  // Hoist chains by the roller shutter, stirred by the fans' air.
  {
    id: 'hanging-chain',
    primitive: { kind: 'box', size: [0.05, 2.4, 0.05], color: '#565c61', roughness: 0.5, metalness: 0.85 },
    position: [-10.6, 5.6, -2.35],
    instances: spread([[-13.3, 5.5, -2.4]]),
  },

  // ---- Sagging runs (Step 4) ----------------------------------------------
  // Nothing hangs straight. Power drops off the cable tray, an air hose slung
  // between columns, and a festoon along the conveyor.
  {
    id: 'cable-drops',
    wear: 0.4,
    primitive: { kind: 'catenary', size: [0.022, 0.55, 5.8], color: '#22262a', roughness: 0.9, metalness: 0.1 },
    position: [-9.5, 6.9, 8.5],
    instances: [
      { position: [-15.4, 6.85, 8.4], rotation: [0, 0.06, 0] },
      { position: [-21.2, 6.95, 8.6], rotation: [0, -0.04, 0] },
    ],
  },
  {
    id: 'air-hose',
    wear: 0.6,
    primitive: { kind: 'catenary', size: [0.035, 0.9, 5.9], color: '#2c3540', roughness: 0.85, metalness: 0.05 },
    position: [-18, 3.4, 8],
    rotation: [0, Math.PI / 2, 0],
  },
  {
    id: 'festoon',
    wear: 0.5,
    primitive: { kind: 'catenary', size: [0.018, 0.32, 3.9], color: '#3a3f36', roughness: 0.9, metalness: 0.1 },
    position: [-6.5, 2.4, 8],
    instances: [{ position: [-6.5, 2.42, 12] }, { position: [-6.5, 2.38, 16] }],
  },

  // ---- Clutter (Step 4) ----------------------------------------------------
  // None of this does anything. That is the point: a room where every object
  // has a job is a diagram, not a workplace.
  {
    id: 'pallets',
    blobShadow: true,
    wear: 0.7,
    primitive: { kind: 'box', size: [1.2, 0.14, 1.0], color: '#9c7b4e', roughness: 0.95, metalness: 0 },
    position: [-8.4, 0.07, 15.2],
    rotationY: 0.22,
    instances: spread([
      [-9.7, 0.07, 15.9, -0.34],
      // A leaning stack against the rack legs.
      [-11.2, 0.07, 16.4, 0.11],
      [-11.16, 0.21, 16.44, 0.19],
    ]),
  },
  {
    id: 'crates',
    blobShadow: true,
    wear: 0.65,
    primitive: { kind: 'box', size: [0.62, 0.55, 0.58], color: '#8a6f4d', roughness: 0.9, metalness: 0.05 },
    position: [-8.35, 0.42, 15.1],
    rotationY: 0.28,
    instances: spread([
      [-8.62, 0.97, 15.28, 0.42],
      [-12.4, 0.28, 13.1, -0.5],
      [-12.28, 0.83, 13.02, -0.36],
      [-17.6, 0.28, 11.4, 0.7],
    ]),
  },
  {
    id: 'cable-reel',
    blobShadow: true,
    wear: 0.6,
    primitive: { kind: 'cylinder', size: [1.1, 0.55, 1.1], color: '#6b5537', roughness: 0.92, metalness: 0.03 },
    // On its side, leaning on the column the way a reel actually rests.
    position: [-12.9, 0.56, 9.4],
    rotation: [Math.PI / 2, 0, 0.09],
  },
  {
    id: 'oil-drum-open',
    blobShadow: true,
    wear: 0.8,
    primitive: { kind: 'cylinder', size: [0.6, 0.9, 0.6], color: '#6d6a5e', roughness: 0.8, metalness: 0.45 },
    position: [-3.05, 0.45, 5.4],
    rotation: [0, 0.5, askew(20, 12) * 0.4],
  },
  {
    id: 'waste-bin',
    blobShadow: true,
    wear: 0.7,
    primitive: { kind: 'cylinder', size: [0.5, 0.75, 0.5], color: '#3f6b4a', roughness: 0.85, metalness: 0.1 },
    position: [-4.6, 0.37, 4.6],
    rotationY: 0.4,
  },
  {
    id: 'spill-kit',
    blobShadow: true,
    wear: 0.35,
    primitive: { kind: 'box', size: [0.55, 0.7, 0.45], color: '#d8a520', roughness: 0.6, metalness: 0.1 },
    position: [-5.7, 0.35, 4.35],
    rotationY: -0.16,
  },
  {
    id: 'toolbox-open',
    blobShadow: true,
    wear: 0.55,
    primitive: { kind: 'box', size: [0.62, 0.3, 0.32], color: '#b03a2e', roughness: 0.55, metalness: 0.3 },
    position: [-7.1, 0.15, 4.9],
    rotationY: 0.52,
    // The lid, thrown back and left there.
    instances: [{ position: [-7.24, 0.36, 5.12], rotation: [-1.15, 0.52, 0] }],
  },
  {
    id: 'broom',
    blobShadow: true,
    wear: 0.6,
    // Leaning on the column, 8° off vertical.
    primitive: { kind: 'cylinder', size: [0.035, 1.45, 0.035], color: '#8d6a3f', roughness: 0.9, metalness: 0 },
    position: [-6.12, 0.72, 3.62],
    rotation: [0.14, 0, 0.06],
  },
  {
    id: 'broom-head',
    blobShadow: true,
    primitive: { kind: 'box', size: [0.42, 0.1, 0.12], color: '#2f3336', roughness: 0.95, metalness: 0 },
    position: [-6.32, 0.05, 3.72],
    rotationY: 0.3,
  },
  {
    id: 'hi-vis-jacket',
    wear: 0.3,
    // Hung over the bay railing and hanging slack.
    primitive: { kind: 'box', size: [0.42, 0.6, 0.06], color: '#e8f24a', roughness: 0.85, metalness: 0 },
    position: [-3.7, 0.72, 1.85],
    rotation: [0.06, Math.PI / 2, 0.05],
  },

  // ---- Far-ground silhouettes (A4) ----------------------------------------
  // Something for the fog boundary to hold: a crane rail down the hall, a
  // mezzanine deck at the far end, and extract ducting overhead. All read as
  // shape only at that distance, which is exactly what depth needs.
  {
    id: 'crane-rail',
    primitive: { kind: 'box', size: [26, 0.45, 0.3], color: '#4a5359', roughness: 0.55, metalness: 0.8 },
    position: [-14, 7.2, 1.2],
    instances: [{ position: [-14, 7.2, 15.4] }],
  },
  {
    id: 'crane-bridge',
    primitive: { kind: 'box', size: [0.5, 0.62, 14.6], color: '#7b6a3a', roughness: 0.6, metalness: 0.7 },
    position: [-19.5, 7.55, 8.3],
  },
  {
    id: 'mezzanine-deck',
    primitive: { kind: 'box', size: [9, 0.25, 5.4], color: '#4e565c', roughness: 0.75, metalness: 0.5 },
    position: [-23.5, 3.3, 3.4],
  },
  {
    id: 'mezzanine-posts',
    blobShadow: true,
    primitive: { kind: 'box', size: [0.18, 3.3, 0.18], color: '#4a5359', roughness: 0.6, metalness: 0.75 },
    position: [-19.3, 1.65, 1.0],
    instances: spread([
      [-19.3, 1.65, 5.8],
      [-27.4, 1.65, 1.0],
      [-27.4, 1.65, 5.8],
    ]),
  },
  {
    id: 'mezzanine-rail',
    primitive: { kind: 'box', size: [9, 0.06, 0.06], color: '#c9a227', roughness: 0.6, metalness: 0.4 },
    position: [-23.5, 4.35, 0.85],
    instances: [{ position: [-23.5, 3.95, 0.85] }],
  },
  {
    id: 'ducting',
    wear: 0.4,
    primitive: { kind: 'cylinder', size: [0.85, 22, 0.85], color: '#7f878c', roughness: 0.6, metalness: 0.7 },
    position: [-14, 7.9, 17.6],
    rotation: [0, 0, Math.PI / 2],
  },
  {
    id: 'duct-drops',
    wear: 0.45,
    primitive: { kind: 'cylinder', size: [0.42, 1.6, 0.42], color: '#7f878c', roughness: 0.6, metalness: 0.7 },
    position: [-9, 7.0, 17.6],
    instances: spread([
      [-16, 7.0, 17.6],
      [-22, 7.0, 17.6],
    ]),
  },

  {
    id: 'rail-posts',
    primitive: { kind: 'box', size: [0.08, 1.05, 0.08], color: '#e6b31e', roughness: 0.5, metalness: 0.3 },
    position: RAIL_POSTS[0],
    instances: spread(RAIL_POSTS.slice(1)),
  },
  {
    id: 'rails-left',
    primitive: { kind: 'box', size: [0.07, 0.07, 6.3], color: '#e6b31e', roughness: 0.5, metalness: 0.3 },
    position: [-3.7, 0.62, 0.3],
    instances: [{ position: [-3.7, 1.0, 0.3] }],
  },
  {
    id: 'rails-front',
    primitive: { kind: 'box', size: [5.2, 0.07, 0.07], color: '#e6b31e', roughness: 0.5, metalness: 0.3 },
    position: [-0.95, 0.62, 3.55],
    instances: [{ position: [-0.95, 1.0, 3.55] }],
  },
]

/**
 * Fog to match the machine-shop HDRI's mid-tones — neutral, faintly warm
 * grey, so the haze reads as the same air the environment map was shot in.
 * The far racking should be readable, the far wall a rumour.
 *
 * Measured against FogExp2 (visibility = e^-(density·d)²) at 0.042:
 *   bay edge      4m → 97% visible   — near ground crisp
 *   machines     10m → 84%           — mid ground clearly separated
 *   racking      20m → 49%           — far ground readable but hazed
 *   far wall     30m → 20%           — a rumour, as intended
 * Near/mid/far therefore land on distinctly different values rather than
 * bunching, which is the separation A4 asks for. Left unchanged.
 */
export const FOG = { color: '#8d8f8c', density: 0.042 }

/**
 * Daylight through the roof glazing.
 *
 * Aligned to the skylight strips the Room renderer builds (SKYLIGHT_XS ×
 * SKYLIGHT_ZS, glazing at y=9.14) — four of the twelve, chosen where they
 * fall across the hall's open middle and actually read. Every one is a draw
 * call, so the roof does not get one each.
 *
 * MEDIUM and up: the shafts are additive fill and the LOW tier needs its
 * fill rate for the fire.
 */
export const LIGHT_SHAFTS = [
  { id: 'shaft-near', position: [-9, 9.1, 9] as const, size: [5.1, 2.4] as [number, number], length: 8.6, opacity: 0.15 },
  { id: 'shaft-mid', position: [-15, 9.1, 9] as const, size: [5.1, 2.4] as [number, number], length: 8.6, opacity: 0.13 },
  { id: 'shaft-far', position: [-21, 9.1, 15] as const, size: [5.1, 2.4] as [number, number], length: 8.6, opacity: 0.12 },
  { id: 'shaft-bay', position: [-3, 9.1, 3] as const, size: [5.1, 2.4] as [number, number], length: 8.6, opacity: 0.16 },
].map((s) => ({ ...s, position: [...s.position] as [number, number, number] }))

/**
 * The hall's ambient life — nine elements, mostly mid and far ground.
 *
 * Tier policy: the fans and the bad tube are effectively free and stay on
 * even in LOW (with the fire, they are what keeps the LITE hall alive); the
 * rest defaults off at LOW — sway, scroll and vibration go unnoticed at
 * 1366×768 from across the room, particles cost real fill.
 */
export const AMBIENT: AmbientElement[] = [
  { id: 'fans-a', meshId: 'fan-blades-a', type: 'rotate', params: { axis: 'z', radPerSec: 2.1 } },
  { id: 'fans-b', meshId: 'fan-blades-b', type: 'rotate', params: { axis: 'z', radPerSec: 2.1 } },
  {
    id: 'bad-tube',
    meshId: 'tube-light-bad',
    type: 'flicker',
    params: { min: 0.08, max: 1.1, dropoutRatio: 0.18 },
  },
  {
    id: 'belt-run',
    meshId: 'conveyor-belt',
    type: 'scroll',
    minTier: 'medium',
    params: { v: 0.28, pattern: 'treads' },
  },
  {
    id: 'chains-sway',
    meshId: 'hanging-chain',
    type: 'oscillate',
    minTier: 'medium',
    params: { axis: 'x', amplitudeRad: 0.045, hz: 0.16, noise: 0.6, pivotOffset: [0, 1.2, 0] },
  },
  {
    id: 'machines-running',
    meshId: 'machines',
    type: 'jitter',
    minTier: 'medium',
    params: { axis: 'y', amplitude: 0.004, hz: 9 },
  },
  {
    id: 'dust-mid',
    type: 'particles',
    params: { kind: 'dust', position: [-8, 2.6, 8], area: [4, 2.2, 5], count: 80 },
  },
  // Motes inside the shafts. Placed on the shaft axes and sized to the beam,
  // because dust is only visible where the light is — this is what turns the
  // shaft geometry from a translucent wedge into air with something in it.
  {
    id: 'dust-shaft-near',
    type: 'particles',
    params: { kind: 'dust', position: [-10.1, 5.0, 10.4], area: [2.4, 4.0, 1.3], count: 55, size: 0.03 },
  },
  {
    id: 'dust-shaft-bay',
    type: 'particles',
    params: { kind: 'dust', position: [-4.1, 5.0, 4.4], area: [2.4, 4.0, 1.3], count: 45, size: 0.03 },
  },
  {
    id: 'steam-pipes',
    type: 'particles',
    params: { kind: 'steam', position: [-16, 7.1, -2.2], area: [0.4, 0.9, 0.35], count: 14 },
  },
  {
    id: 'shimmer-machines',
    type: 'particles',
    params: { kind: 'shimmer', position: [-16, 2.7, 6.6], area: [1.2, 0.7, 0.9], count: 30 },
  },
]
