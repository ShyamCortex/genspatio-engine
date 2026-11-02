/**
 * What this workshop is made of. Same CC0 texture sets the LOTO module
 * vendors (they are shared repo assets, fetched at build time) — the fire
 * workshop is another room in the same institute, and reusing the maps costs
 * zero extra texture memory.
 */

import type { SurfaceMaps, SurfaceOptions } from '@engine/scene/pbr'
import { surface } from '@engine/scene/pbr'
import type { Palette } from '@engine/theme/tokens'
import { PALETTES } from '@engine/theme/tokens'

import metalDiff from '@assets/textures/metal_diff.jpg'
import metalNor from '@assets/textures/metal_nor.jpg'
import metalArm from '@assets/textures/metal_arm.jpg'
import paintedDiff from '@assets/textures/painted_diff.jpg'
import paintedNor from '@assets/textures/painted_nor.jpg'
import paintedArm from '@assets/textures/painted_arm.jpg'
import floorpaintDiff from '@assets/textures/floorpaint_diff.jpg'
import floorpaintNor from '@assets/textures/floorpaint_nor.jpg'
import floorpaintArm from '@assets/textures/floorpaint_arm.jpg'
import plasterDiff from '@assets/textures/plaster_diff.jpg'
import plasterNor from '@assets/textures/plaster_nor.jpg'
import plasterArm from '@assets/textures/plaster_arm.jpg'
import rubberDiff from '@assets/textures/rubber_diff.jpg'
import rubberNor from '@assets/textures/rubber_nor.jpg'
import rubberArm from '@assets/textures/rubber_arm.jpg'

export const MAPS: Record<string, SurfaceMaps> = {
  metal: { id: 'metal', diff: metalDiff, nor: metalNor, arm: metalArm },
  painted: { id: 'painted', diff: paintedDiff, nor: paintedNor, arm: paintedArm },
  // This room's own identity: a painted shop floor and plastered walls, so
  // the fire workshop does not read as LOTO's concrete bay with a fire in it.
  floorpaint: { id: 'floorpaint', diff: floorpaintDiff, nor: floorpaintNor, arm: floorpaintArm },
  plaster: { id: 'plaster', diff: plasterDiff, nor: plasterNor, arm: plasterArm },
  rubber: { id: 'rubber', diff: rubberDiff, nor: rubberNor, arm: rubberArm },
}

export const sceneColors = (teachView: boolean): Palette =>
  PALETTES[teachView ? 'projector' : 'workshop']

/** Fixed colours that mean the same thing in any palette. */
export const FIRE_SAFETY = {
  extinguisherRed: '#C62828',
  bandFoam: '#F5F0DC',
  bandCo2: '#1A1A1A',
  bandPowder: '#1565C0',
  brass: '#B08D3F',
  callPointRed: '#B71C1C',
  exitGreen: '#1B7A3D',
  switchYellow: '#F2B705',
  flameOuter: '#E85D10',
  flameMid: '#FF9E2C',
  flameCore: '#FFE08A',
  smoke: '#5C5C5C',
  smokeHeavy: '#2E2E2E',
  scorch: '#1F1B18',
  agentJet: '#EAF2F5',
} as const

const of = (maps: SurfaceMaps | null, options: SurfaceOptions) => surface(maps, options)

/**
 * Cached per arguments — safe to call from every render.
 *
 * TEXEL DENSITY: the big architectural faces are tiled per-axis to land near
 * 4 metres per tile in BOTH directions. A uniform repeat stretches them badly
 * — a box face carries UV 0..1 whatever its aspect, so the 32×9m back wall at
 * a flat repeat of 4 was 8.0 m/tile across and 2.25 m/tile up, a 3.6× smear,
 * and its texels were three times denser than the floor it meets. Matching
 * them is what stops the eye reading the wall and the floor as two different
 * materials photographed at two different distances.
 */
export function surfacesFor(c: Palette) {
  return {
    // 32.4 × 23.4m slab → 4.05 × 3.90 m/tile.
    floor: of(MAPS.floorpaint, { color: c.floor, repeat: [8, 6], roughness: 1, metalness: 0 }),
    // Back wall, 32 × 9m → 4.00 × 4.00 m/tile.
    wall: of(MAPS.plaster, { color: c.wall, repeat: [8, 2.25], roughness: 1, metalness: 0, normalScale: 0.7 }),
    // Right wall, 23 × 9m → 4.00 × 4.00 m/tile.
    wallSide: of(MAPS.plaster, { color: c.wall, repeat: [5.75, 2.25], roughness: 1, metalness: 0, normalScale: 0.7 }),
    bench: of(MAPS.painted, { color: c.panelBody, repeat: 2, roughness: 0.6, metalness: 0.3 }),
    benchTop: of(MAPS.metal, { color: c.metal, repeat: 2, roughness: 0.5, metalness: 0.9 }),
    steel: of(MAPS.metal, { color: c.metal, repeat: 1, roughness: 0.45, metalness: 1 }),
    steelDark: of(MAPS.metal, { color: c.metalDark, repeat: 1, roughness: 0.6, metalness: 1 }),
    panelBody: of(MAPS.painted, { color: c.panelBody, repeat: 1.6, roughness: 0.55, metalness: 0.35 }),
    panelFace: of(MAPS.painted, { color: c.panelFace, repeat: 1.4, roughness: 0.6, metalness: 0.35 }),
    door: of(MAPS.painted, { color: c.steel, repeat: 1.5, roughness: 0.6, metalness: 0.4 }),

    // --- The hall -----------------------------------------------------------
    // Galvanised approximated from the metal set: Poly Haven has no true
    // galvanised sheet, and at truss distance zinc is a tint and a gloss.
    galv: of(MAPS.metal, { color: '#aeb6ba', repeat: 1.2, roughness: 0.45, metalness: 0.95 }),
    // Roof deck, 32 × 23.4m → 4.00 × 3.90 m/tile, matching the floor below it.
    deck: of(MAPS.painted, { color: '#31383d', repeat: [8, 6], roughness: 0.85, metalness: 0.2 }),
    shutter: of(MAPS.metal, { color: '#6d7a72', repeat: 2, roughness: 0.5, metalness: 0.7 }),
    // 3 × 1.5m mat → 0.5 m/tile both ways; rubber wants a finer grain than
    // the architecture, but an EVEN one.
    rubberMat: of(MAPS.rubber, { color: '#2b2e30', repeat: [6, 3], roughness: 0.95, metalness: 0 }),
    lineYellow: of(MAPS.painted, { color: FIRE_SAFETY.switchYellow, repeat: 1, roughness: 0.55, metalness: 0.2 }),
  }
}

export const paint = (color: string, options: SurfaceOptions = {}) =>
  of(MAPS.painted, { color, repeat: 1, roughness: 0.45, metalness: 0.3, ...options })

export const tint = (color: string, options: SurfaceOptions = {}) => of(null, { color, ...options })

export const lamp = (color: string, on: boolean) =>
  of(null, {
    color,
    roughness: 0.3,
    emissive: color,
    emissiveIntensity: on ? 1.6 : 0,
  })
