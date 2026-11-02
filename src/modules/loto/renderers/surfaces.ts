/**
 * What this workshop is made of.
 *
 * The engine knows how to build a PBR surface; this file decides that the panel
 * is painted steel, the floor is brushed concrete and the motor has seen a few
 * years of service. Texture sets are CC0 from Poly Haven, pulled at build time
 * by `scripts/fetch-textures.mjs` and bundled — nothing is fetched at runtime.
 *
 * Tints are still driven by the palette, so the Teach view's high-contrast set
 * reaches the 3D objects instead of stopping at the chrome.
 */

import type { SurfaceMaps, SurfaceOptions } from '@engine/scene/pbr'
import { surface } from '@engine/scene/pbr'
import type { WeatheringLayers } from '@engine/scene/weathering'
import type { Palette } from '@engine/theme/tokens'

import metalDiff from '@assets/textures/metal_diff.jpg'
import metalNor from '@assets/textures/metal_nor.jpg'
import metalArm from '@assets/textures/metal_arm.jpg'
import paintedDiff from '@assets/textures/painted_diff.jpg'
import paintedNor from '@assets/textures/painted_nor.jpg'
import paintedArm from '@assets/textures/painted_arm.jpg'
import concreteDiff from '@assets/textures/concrete_diff.jpg'
import concreteNor from '@assets/textures/concrete_nor.jpg'
import concreteArm from '@assets/textures/concrete_arm.jpg'
import rustyDiff from '@assets/textures/rusty_diff.jpg'
import rustyNor from '@assets/textures/rusty_nor.jpg'
import rustyArm from '@assets/textures/rusty_arm.jpg'

export const MAPS: Record<string, SurfaceMaps> = {
  metal: { id: 'metal', diff: metalDiff, nor: metalNor, arm: metalArm },
  painted: { id: 'painted', diff: paintedDiff, nor: paintedNor, arm: paintedArm },
  concrete: { id: 'concrete', diff: concreteDiff, nor: concreteNor, arm: concreteArm },
  rusty: { id: 'rusty', diff: rustyDiff, nor: rustyNor, arm: rustyArm },
}

const of = (maps: SurfaceMaps | null, options: SurfaceOptions, weathering?: WeatheringLayers) =>
  surface(maps, options, weathering)

/**
 * All the surfaces the scene uses, derived from the active palette.
 *
 * Called on every render of a renderer, which is fine: `surface()` caches on
 * its arguments, so this returns the same material objects every time.
 */
export function surfacesFor(c: Palette) {
  return {
    // --- Room ---------------------------------------------------------------
    // Per-axis tiling, ~2m per tile in BOTH directions: a box face carries UV
    // 0..1 whatever its aspect, so uniform repeats smear any non-square face.
    // 20.5 × 11.4m slab → 2.05 × 1.90 m/tile.
    floor: of(MAPS.concrete, { color: c.floor, repeat: [10, 6], roughness: 1, metalness: 0 }),
    // Painted block wall, 20.5 × 4.2m → 2.05 × 2.10 m/tile.
    wall: of(MAPS.concrete, { color: c.wall, repeat: [10, 2], roughness: 1, metalness: 0, normalScale: 0.6 }),
    // Return walls are 11.4m deep, not 20.5 wide.
    wallSide: of(MAPS.concrete, { color: c.wall, repeat: [5.6, 2], roughness: 1, metalness: 0, normalScale: 0.6 }),
    // The two-tone band every plant room has: gloss paint to shoulder height.
    wallBand: of(MAPS.painted, { color: '#4e6156', repeat: [10, 0.7], roughness: 0.55, metalness: 0.1 }),
    skirting: of(MAPS.metal, { color: c.metalDark, repeat: 4, roughness: 0.8, metalness: 0.9 }),
    ceiling: of(MAPS.painted, { color: '#353c42', repeat: [10, 6], roughness: 0.9, metalness: 0.15 }),
    beam: of(MAPS.metal, { color: '#5b6770', repeat: 2, roughness: 0.5, metalness: 0.85 }),
    doorLeaf: of(MAPS.painted, { color: '#5a6e7e', repeat: [1, 2.1], roughness: 0.5, metalness: 0.3 }),
    // Galvanised tray and conduit — the visible electrical path.
    tray: of(MAPS.metal, { color: '#aeb6ba', repeat: 1.2, roughness: 0.45, metalness: 0.95 }),
    duct: of(MAPS.painted, { color: '#3d444a', repeat: 1.5, roughness: 0.7, metalness: 0.3 }),

    // --- Panel --------------------------------------------------------------
    panelBody: of(MAPS.painted, { color: c.panelBody, repeat: 1.6, roughness: 0.55, metalness: 0.35 }),
    panelFace: of(MAPS.painted, { color: c.panelFace, repeat: 1.4, roughness: 0.6, metalness: 0.35 }),
    hazard: of(MAPS.painted, { color: c.hazard, repeat: 1, roughness: 0.5, metalness: 0.2 }),

    // --- Metal parts --------------------------------------------------------
    steel: of(MAPS.metal, { color: c.metal, repeat: 1, roughness: 0.45, metalness: 1 }),
    steelDark: of(MAPS.metal, { color: c.metalDark, repeat: 1, roughness: 0.6, metalness: 1 }),
    // Small hardware is seen close up, so it gets finer tiling and a cleaner finish.
    hardware: of(MAPS.metal, { color: c.metal, repeat: 3, roughness: 0.3, metalness: 1 }),

    // --- Machine ------------------------------------------------------------
    motorBody: of(MAPS.painted, { color: c.steel, repeat: 2, roughness: 0.5, metalness: 0.4 }),
    machineWorn: of(MAPS.rusty, { color: c.metalDark, repeat: 1.5, roughness: 0.9, metalness: 0.85 }),
    // A cast concrete plinth, not rusty steel — the brief's plant floor puts
    // the motor on concrete, and the grey mass under the machine is part of
    // how the eye reads "this thing is heavy and bolted down".
    plinth: of(MAPS.concrete, { color: '#9aa09f', repeat: 1.5, roughness: 1, metalness: 0 }),
  }
}

/**
 * HERO SURFACES — the layered-material standard (B3), at hero texel density.
 *
 * Repeats are chosen per part for ~1024px per metre with the 512px sets:
 * repeat = 2 × face-size-in-metres. Every entry carries its own weathering
 * recipe — no two parts age alike, and the numbers say how each one is used:
 * the door is handled daily (smudge at the latch), the plinth lives at floor
 * level (grime, no wear — concrete does not chip to metal), the padlock is
 * pocket-worn brass showing through red paint.
 */
export function heroSurfacesFor(c: Palette) {
  return {
    // Enclosure carcass, 1.2 × 1.8m faces → repeat [2.4, 3.6] ≈ 1024 px/m.
    panelBody: of(MAPS.painted, { color: c.panelBody, repeat: [2.4, 3.6], roughness: 0.5, metalness: 0.35 }, {
      edgeWear: 0.45, grime: 0.4, grimeBase: -0.9, grimeHeight: 0.8, dust: 0.35,
      roughnessVariation: 0.14, seed: 1,
    }),
    // The door, 1.14 × 1.7m → repeat [2.3, 3.4] ≈ 1030 px/m; latch-side smudge.
    panelDoor: of(MAPS.painted, { color: c.panelBody, repeat: [2.3, 3.4], roughness: 0.5, metalness: 0.35 }, {
      edgeWear: 0.55, grime: 0.3, grimeBase: -0.85, grimeHeight: 0.7, dust: 0.25,
      smudge: { center: [0.48, 0, 0.03], radius: 0.16, gloss: 0.22 },
      roughnessVariation: 0.16, seed: 2,
    }),
    // Interior back plate: sheltered — dust and grime, hardly any wear.
    panelInterior: of(MAPS.painted, { color: c.panelFace, repeat: [2.1, 3.3], roughness: 0.6, metalness: 0.3 }, {
      edgeWear: 0.1, grime: 0.5, grimeBase: -0.8, grimeHeight: 1.2, dust: 0.2,
      roughnessVariation: 0.1, seed: 3,
    }),
    // Isolator enclosure, ~0.4m faces → repeat 0.8 ≈ 1024 px/m.
    isolatorBody: of(MAPS.painted, { color: SAFETY_RED, repeat: 0.8, roughness: 0.42, metalness: 0.25 }, {
      edgeWear: 0.5, wearColor: '#9aa0a5', grime: 0.3, grimeBase: -0.26, grimeHeight: 0.5,
      dust: 0.3, roughnessVariation: 0.13, seed: 4,
    }),
    // The handle: the most-touched object in the room.
    isolatorHandle: of(MAPS.painted, { color: SAFETY_YELLOW, repeat: 0.6, roughness: 0.4, metalness: 0.2 }, {
      edgeWear: 0.65, wearColor: '#8f9499', grime: 0.2,
      smudge: { center: [0, 0.16, 0.04], radius: 0.12, intensity: 0.9, gloss: 0.28 },
      roughnessVariation: 0.15, seed: 5,
    }),
    // Push-button station: smudged around the STOP mushroom.
    stationBody: of(MAPS.painted, { color: c.metalDark, repeat: [0.7, 1.0], roughness: 0.5, metalness: 0.5 }, {
      edgeWear: 0.45, grime: 0.35, grimeBase: -0.25, grimeHeight: 0.45, dust: 0.3,
      smudge: { center: [0.1, 0.04, 0.07], radius: 0.13, gloss: 0.2 },
      roughnessVariation: 0.12, seed: 6,
    }),
    // Motor: painted cast body, ~1.9m circumference → repeat [3.8, 1.3].
    motorBody: of(MAPS.painted, { color: c.steel, repeat: [3.8, 1.3], roughness: 0.48, metalness: 0.4 }, {
      edgeWear: 0.55, grime: 0.5, grimeBase: -0.35, grimeHeight: 0.6, dust: 0.45,
      roughnessVariation: 0.16, seed: 7,
    }),
    // Concrete plinth: grime and dust; concrete has no metal to bare.
    plinth: of(MAPS.concrete, { color: '#9aa09f', repeat: [2.6, 0.6], roughness: 1, metalness: 0 }, {
      grime: 0.6, grimeBase: -0.15, grimeHeight: 0.35, grimeColor: '#26231e',
      dust: 0.5, roughnessVariation: 0.1, seed: 8,
    }),
    // Load housing.
    loadBody: of(MAPS.painted, { color: c.panelBody, repeat: 1.2, roughness: 0.5, metalness: 0.35 }, {
      edgeWear: 0.5, grime: 0.45, grimeBase: -0.3, grimeHeight: 0.5, dust: 0.4,
      roughnessVariation: 0.14, seed: 9,
    }),
    // Padlock: red paint pocket-worn to brass at every edge.
    padlockBody: of(MAPS.painted, { color: SAFETY_RED, repeat: 0.4, roughness: 0.38, metalness: 0.2 }, {
      edgeWear: 0.6, wearColor: '#B08D3F', wearRoughness: 0.3,
      smudge: { center: [0, -0.02, 0.045], radius: 0.06, gloss: 0.2 },
      roughnessVariation: 0.12, seed: 10,
    }),
    // Tester body: moulded plastic — silky where thumbs live, never bare metal.
    testerBody: of(MAPS.painted, { color: '#212B33', repeat: 0.6, roughness: 0.45, metalness: 0.05 }, {
      edgeWear: 0.25, wearColor: '#3c464f', wearMetalness: 0.1, wearRoughness: 0.5,
      smudge: { center: [0, 0.02, 0.05], radius: 0.08, gloss: 0.25 },
      roughnessVariation: 0.1, seed: 11,
    }),
  }
}

const SAFETY_RED = '#B71C1C'
const SAFETY_YELLOW = '#F2B705'

/** Plain tinted surfaces for parts where texture detail would fight the colour. */
export function tint(color: string, options: SurfaceOptions = {}) {
  return of(null, { color, roughness: 0.55, metalness: 0.05, ...options })
}

/** A weathered variant of any surface — for one-off hero parts. */
export function weathered(
  maps: SurfaceMaps | null,
  options: SurfaceOptions,
  layers: WeatheringLayers,
) {
  return surface(maps, options, layers)
}

/** A lamp or a lit indicator: emissive, and unaffected by tone-mapped shading. */
export function lamp(color: string, on: boolean) {
  return of(null, {
    color: on ? color : '#2A2F33',
    roughness: 0.35,
    metalness: 0,
    emissive: on ? color : '#000000',
    emissiveIntensity: on ? 1.6 : 0,
  })
}

/** Paint: the isolator body, the padlock, the buttons. */
export function paint(color: string, options: SurfaceOptions = {}) {
  return of(MAPS.painted, { color, repeat: 4, roughness: 0.45, metalness: 0.1, ...options })
}
