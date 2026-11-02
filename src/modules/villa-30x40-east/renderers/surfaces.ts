/**
 * WHAT THIS HOUSE IS MADE OF, matched to the coloured plan sheet.
 *
 * Every set is CC0 from Poly Haven, pulled by `scripts/fetch-textures.mjs` and
 * committed, so the deliverable never touches a network. The sheet's palette,
 * surface by surface:
 *
 *   bedrooms 1 and 2      light oak plank
 *   hall, kitchen, lobby  large-format cream tile, visible grout, laid SQUARE
 *   toilets               pale blue ceramic mosaic, floor and 4 ft dado
 *   terrace, porch, apron terracotta
 *   stair treads          the same terracotta, darker
 *   storage               plain grey screed
 *   interior walls        off-white paint
 *   exterior              light plaster, with a charcoal band at the slab line
 *   compound wall         grey masonry with a darker cap
 *
 * TINTS DO REAL WORK HERE. One ceramic set serves the toilets in pale blue and
 * would serve a green one tomorrow; one terracotta set is the terrace, the
 * porch and the stair. A tint is a multiply over the base colour, so the
 * grout, the wear and the normal detail all survive it — which is why this is
 * eight downloads and not twenty.
 *
 * TILING IS IN METRES PER TILE, not repeats. The architecture layer scales
 * every face's UVs by that face's own size, so one number here holds for a 7 m
 * wall, the 0.2 m pier next to it and the reveal inside a window. Getting this
 * wrong is the loudest tell that a room was modelled rather than built — and
 * for a tiled floor it is also the thing that decides whether the tiles come
 * out the size the plan draws them.
 */

import type { ArchMaterialDef } from '@engine/types/module'

import tileDiff from '@assets/textures/tile_diff.jpg'
import tileNor from '@assets/textures/tile_nor.jpg'
import tileArm from '@assets/textures/tile_arm.jpg'
import hallDiff from '@assets/textures/halltile_diff.jpg'
import hallNor from '@assets/textures/halltile_nor.jpg'
import hallArm from '@assets/textures/halltile_arm.jpg'
import terracottaDiff from '@assets/textures/terracotta_diff.jpg'
import terracottaNor from '@assets/textures/terracotta_nor.jpg'
import terracottaArm from '@assets/textures/terracotta_arm.jpg'
import woodDiff from '@assets/textures/woodfloor_diff.jpg'
import woodNor from '@assets/textures/woodfloor_nor.jpg'
import woodArm from '@assets/textures/woodfloor_arm.jpg'
import bathDiff from '@assets/textures/bathtile_diff.jpg'
import bathNor from '@assets/textures/bathtile_nor.jpg'
import bathArm from '@assets/textures/bathtile_arm.jpg'
import extDiff from '@assets/textures/exterior_diff.jpg'
import extNor from '@assets/textures/exterior_nor.jpg'
import extArm from '@assets/textures/exterior_arm.jpg'
import plasterDiff from '@assets/textures/plaster_diff.jpg'
import plasterNor from '@assets/textures/plaster_nor.jpg'
import plasterArm from '@assets/textures/plaster_arm.jpg'
import concreteDiff from '@assets/textures/concrete_diff.jpg'
import concreteNor from '@assets/textures/concrete_nor.jpg'
import concreteArm from '@assets/textures/concrete_arm.jpg'
import grassDiff from '@assets/textures/grass_diff.jpg'
import grassNor from '@assets/textures/grass_nor.jpg'
import grassArm from '@assets/textures/grass_arm.jpg'
import asphaltDiff from '@assets/textures/asphalt_diff.jpg'
import asphaltNor from '@assets/textures/asphalt_nor.jpg'
import asphaltArm from '@assets/textures/asphalt_arm.jpg'

export const MAPS = {
  /** Large-format cream floor tile, 1K. The hall, and the biggest surface. */
  hall: { id: 'villa_hall', diff: hallDiff, nor: hallNor, arm: hallArm },
  /** A mid-size square tile: paving, pavers, the odd hard surface. */
  tile: { id: 'villa_tile', diff: tileDiff, nor: tileNor, arm: tileArm },
  /** Terracotta, 1K. Terrace, porch, apron, stair. */
  terracotta: { id: 'villa_terracotta', diff: terracottaDiff, nor: terracottaNor, arm: terracottaArm },
  /** Light oak plank, 1K. Both bedrooms. */
  wood: { id: 'villa_wood', diff: woodDiff, nor: woodNor, arm: woodArm },
  /** Ceramic mosaic. Both toilets, floor and dado. */
  bath: { id: 'villa_bath', diff: bathDiff, nor: bathNor, arm: bathArm },
  /** Exterior plaster, 1K. The façade. */
  exterior: { id: 'villa_ext', diff: extDiff, nor: extNor, arm: extArm },
  plaster: { id: 'plaster', diff: plasterDiff, nor: plasterNor, arm: plasterArm },
  screed: { id: 'concrete', diff: concreteDiff, nor: concreteNor, arm: concreteArm },
  grass: { id: 'villa_grass', diff: grassDiff, nor: grassNor, arm: grassArm },
  asphalt: { id: 'villa_asphalt', diff: asphaltDiff, nor: asphaltNor, arm: asphaltArm },
} as const

/**
 * TILE SCALES, in metres per texture repeat.
 *
 * `halltile` shows a 2 x 2 arrangement of large slabs, so a 2 ft slab wants
 * the texture repeating every 4 ft. Everything else is derived the same way:
 * count the tiles across the map, multiply by the size the plan draws them.
 */
const FT = 0.3048
/** Hall: 2 ft slabs, two across the map. */
const HALL_TILE_M = 4 * FT
/** Toilets: 4 in mosaic, roughly twelve across the map. */
const BATH_TILE_M = 48 * FT * 0.0833
/** Terracotta: 8 in tiles, seven across the map. */
const TERRACOTTA_TILE_M = 56 * FT * 0.0833

export const VILLA_MATERIALS: Record<string, ArchMaterialDef> = {
  // -- Walls ----------------------------------------------------------------
  /** Interior: off-white paint over plaster. Warm, not blue-white. */
  wall: { color: '#F2EDE3', roughness: 0.95, maps: MAPS.plaster, tileM: 2.5, normalScale: 0.45 },
  /**
   * Exterior: the plan's light plaster. Coarser and warmer than the interior,
   * because it is in full sun on three sides and reads flat if it is not.
   */
  exterior: { color: '#E6DAC4', roughness: 0.93, maps: MAPS.exterior, tileM: 2.2 },
  /**
   * THE CHARCOAL BAND. The brief reads a dark band off the plan's wall edges.
   * On a PLAN that dark edge is the cut poché — the hatch that says "this wall
   * is sliced" — and not a paint colour, so this is not literally what the
   * sheet shows. It is here because a charcoal string course at the slab line
   * is the commonest façade move on a house of exactly this type, and because
   * the elevation the sheet never draws needs something to break 21 ft of
   * cream. Restrained on purpose; delete the two `band` walls in
   * architecture.ts and it is gone.
   */
  band: { color: '#3E4247', roughness: 0.82, maps: MAPS.plaster, tileM: 2.2, normalScale: 0.3 },
  /** Parapet, outside face: the same plaster, a shade lighter in the sun. */
  parapet: { color: '#E3D7C1', roughness: 0.94, maps: MAPS.exterior, tileM: 2.2 },
  /** Compound wall: grey masonry, per the plan's boundary. */
  compound: { color: '#C9C2B4', roughness: 0.96, maps: MAPS.exterior, tileM: 2.4 },

  // -- Floors ---------------------------------------------------------------
  /**
   * The hall, kitchen and stair lobby: one large-format cream tile through the
   * whole living half, which is what the sheet draws and what makes the ground
   * floor read as one space rather than four rooms that happen to adjoin.
   */
  floorTile: {
    color: '#EDE6D6',
    roughness: 0.28,
    metalness: 0.02,
    maps: MAPS.hall,
    tileM: HALL_TILE_M,
    normalScale: 0.55,
  },
  /** Both bedrooms: light oak plank. */
  floorWood: { color: '#CDAE86', roughness: 0.5, maps: MAPS.wood, tileM: 1.5, normalScale: 0.7 },
  /** Toilet floors: the mosaic, pale blue. */
  floorBath: {
    color: '#BFD6DE',
    roughness: 0.18,
    metalness: 0.03,
    maps: MAPS.bath,
    tileM: BATH_TILE_M,
    normalScale: 0.8,
  },
  /** Toilet dado, to 4 ft: the same tile, a shade lighter. White above. */
  wallBath: {
    color: '#CFE1E7',
    roughness: 0.16,
    metalness: 0.03,
    maps: MAPS.bath,
    tileM: BATH_TILE_M,
    normalScale: 0.8,
  },
  /** Terrace, porch and apron: terracotta. */
  terrace: {
    color: '#C08A62',
    roughness: 0.72,
    maps: MAPS.terracotta,
    tileM: TERRACOTTA_TILE_M,
    normalScale: 0.7,
  },
  /** Stair treads: the same terracotta, darker, as the plan draws them. */
  stair: {
    color: '#9A6B4C',
    roughness: 0.62,
    maps: MAPS.terracotta,
    tileM: TERRACOTTA_TILE_M * 0.75,
    normalScale: 0.6,
  },
  /** Storage and any unfinished floor: plain grey screed. */
  screed: { color: '#B4B2AC', roughness: 0.92, maps: MAPS.screed, tileM: 2 },
  /** The default a slab falls back to, matched to the hall so a miss is quiet. */
  floor: { color: '#EDE6D6', roughness: 0.3, maps: MAPS.hall, tileM: HALL_TILE_M },

  // -- Ceilings and joinery -------------------------------------------------
  ceiling: { color: '#F7F4EE', roughness: 0.97, maps: MAPS.plaster, tileM: 3, normalScale: 0.3 },
  /** Window and door reveals: a painted timber frame. */
  frame: { color: '#6A5C4C', roughness: 0.5, maps: MAPS.wood, tileM: 0.6 },
  /** Door leaves: a warmer, redder timber, as the sheet draws them. */
  door: { color: '#96603A', roughness: 0.46, maps: MAPS.wood, tileM: 1.1 },

  /**
   * Glass. The ONLY translucent material in the scene, and there is a test
   * that keeps it that way. Slight roughness rather than none: a perfectly
   * smooth pane reads as a hole, and this one has to be visible from both
   * sides — you look out of it from the hall and at it from the garden.
   */
  glass: {
    color: '#CBDFE8',
    roughness: 0.08,
    metalness: 0.1,
    opacity: 0.22,
    transparent: true,
  },
}
