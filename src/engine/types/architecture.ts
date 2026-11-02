/**
 * THE ARCHITECTURE CONTRACT.
 *
 * A building as data: storeys, wall runs, the holes cut in them, floor and
 * ceiling slabs, stairs, and the rooms those things enclose. The engine turns
 * it into geometry, colliders and hover volumes; it knows nothing about
 * bedrooms, and a module that declares none pays nothing.
 *
 * UNITS. Everything in this file is in FEET, because that is the unit the
 * plans are drawn in and the unit every argument about whether a door is wide
 * enough will be had in. The builder converts exactly once, on the way out:
 * every number it EMITS is metres, like the rest of the engine. There is no
 * third place where the conversion could go wrong.
 *
 * PLAN COORDINATES. A [x, z] pair is a point on the plan, in the module's own
 * site coordinates. The builder does not impose an origin or a compass — the
 * module decides what north is, and its own config documents it. Y is up and
 * comes from the level, never from a plan coordinate.
 *
 * NO RUNTIME CSG. An opening does not cut a wall; it splits it. A wall run
 * with two windows in it is authored once and emitted as the panels that
 * remain around them: piers between openings, the wall under a sill, the
 * lintel over a head. That is why openings carry their own geometry rather
 * than being subtracted from the wall's, and why the whole builder is pure
 * arithmetic that runs headless in a test.
 */

/** A point on the plan: [x, z] in feet. */
export type PlanPoint = [number, number]

/** A closed plan polygon, in order. Feet. The closing edge is implied. */
export type PlanPolygon = PlanPoint[]

/**
 * One storey.
 *
 * `levelFt` is the TOP of this storey's floor slab — the surface you stand
 * on. Walls on this level rise from it, and the slab hangs below it, so two
 * stacked levels can never fight over the same plane.
 */
export interface LevelDef {
  id: string
  /** Finished floor level, feet above the site datum. */
  levelFt: number
  /** Floor to ceiling, feet. Walls on this level default to it. */
  heightFt: number
  /**
   * A locale key naming the storey — "Ground Floor", "First Floor".
   *
   * Read by the floor switcher and the floor indicator. Omitted = those show
   * the raw id, which is fine for a module nobody switches floors in.
   */
  nameKey?: string
}

/**
 * One straight wall run, centred on the line from → to.
 *
 * Walls are authored as CENTRELINES, the way they are drawn and dimensioned.
 * Room polygons are authored to the finished faces. Keeping those two jobs
 * separate is what stops every room dimension shifting when a wall thickness
 * changes.
 */
export interface WallDef {
  id: string
  /** LevelDef.id this wall stands on. */
  level: string
  from: PlanPoint
  to: PlanPoint
  /** Feet. Default: ArchitectureConfig.defaults.wallThicknessFt. */
  thicknessFt?: number
  /** Feet. Default: this level's heightFt. */
  heightFt?: number
  /**
   * Base above the level, feet. Default 0. A parapet standing on a terrace
   * slab uses 0; a spandrel bridging over an opening does not need this
   * (openings handle their own lintels).
   */
  baseFt?: number
  /** Key into ArchitectureConfig.materials. Default 'wall'. */
  material?: string
  /**
   * Do not derive a camera collider from this wall.
   *
   * For anything the camera should be able to cross: a threshold strip, a
   * knee wall the standpoint model already keeps you away from. Default
   * false — a wall you can walk through is the exception and should have to
   * say so.
   */
  noCollide?: boolean
}

export type OpeningType = 'door' | 'window' | 'passage'

/**
 * A hole in one wall.
 *
 * `offsetFt` is measured along the wall from its `from` end to the opening's
 * CENTRE. Centre rather than near edge because a window is placed by where it
 * looks centred, and because it makes a symmetric pair of windows two numbers
 * that obviously mirror.
 */
export interface OpeningDef {
  id: string
  /** WallDef.id this is cut into. */
  wallRef: string
  type: OpeningType
  /** Along the wall from `from`, to the opening's centre. Feet. */
  offsetFt: number
  widthFt: number
  heightFt: number
  /**
   * Bottom of the opening above the level, feet.
   * Default: 0 for doors and passages, defaults.windowSillFt for windows.
   */
  sillFt?: number
  /**
   * Which side of the wall a door leaf hangs on, and which way it faces.
   * Cosmetic — nothing depends on it but the leaf's placement.
   */
  facing?: 'left' | 'right'

  // -- Door dynamics. All optional; a door that says nothing stays shut. -----

  /**
   * Which jamb the leaf hangs on, measured along the wall from its `from` end.
   * Default 'start'.
   */
  hinge?: 'start' | 'end'
  /**
   * Which way the leaf turns as it opens, SEEN FROM ABOVE. 'left' is
   * anti-clockwise. Default 'left'.
   *
   * Stated as a rotation rather than as "inwards" because "inwards" is a fact
   * about which room you are in, and a door between two rooms is inward from
   * both of them.
   */
  swingTo?: 'left' | 'right'
  /** How far it opens, degrees. Default 85 — a real leaf stops short of flat. */
  swingDeg?: number
  /**
   * What opens it. Default 'never': the leaf is scenery, exactly as before.
   *
   *   proximity — swings as a walker comes within `openRadiusFt` and closes
   *               again `autoCloseS` after they leave
   *   interact  — waits to be clicked, or to be told to open by a scripted
   *               transition (the front door, on the way in)
   */
  opens?: 'proximity' | 'interact'
  /** Trigger radius for 'proximity', feet. Default 5. */
  openRadiusFt?: number
  /** Delay before closing again, seconds. Default 2.5. 0 means it stays open. */
  autoCloseS?: number
}

/** A floor or ceiling slab: a plan polygon given thickness. */
export interface SlabDef {
  id: string
  level: string
  polygon: PlanPolygon
  /**
   * Feet. Default: defaults.slabThicknessFt.
   *
   * A FLOOR slab hangs BELOW its level (top face at levelFt), so the storey
   * below sees its underside as a ceiling. A CEILING slab sits at levelFt +
   * the level's heightFt. Neither can occupy the other's plane, which is the
   * whole reason the two are separate arrays rather than one flag.
   */
  thicknessFt?: number
  material?: string
  /**
   * The material of the slab's UNDERSIDE — the ceiling of the storey below.
   *
   * A floor slab is seen from both sides and they are not the same surface:
   * the top of a first-floor slab is a terrace screed or a bedroom laminate,
   * and the bottom of that same slab is a plastered ceiling. One box cannot
   * be both, so declaring this splits the slab into a thin finish layer on
   * top and the soffit below. They stack rather than overlap, so nothing
   * z-fights, and it costs one extra draw call for the whole building.
   */
  soffitMaterial?: string
  /** Thickness of the top finish layer when a soffit is declared, feet. Default 0.1. */
  finishFt?: number
}

/**
 * One stair, generated rather than modelled.
 *
 * `from` is the centre of the bottom riser's leading edge; `direction` is the
 * way you travel going UP the first flight. The rise comes from the two
 * levels, the step count from the rise and the riser height, and the run
 * from the goings — so a stair cannot disagree with the storey it connects.
 */
export interface StairDef {
  id: string
  from: PlanPoint
  direction: 'north' | 'south' | 'east' | 'west'
  /** Clear width of ONE flight, feet. */
  widthFt: number
  levelFrom: string
  levelTo: string
  /** 'dogleg' adds a half landing and a 180° return flight. Default 'straight'. */
  shape?: 'straight' | 'dogleg'
  /** Which way the dog-leg turns, looking along `direction`. Default 'left'. */
  turn?: 'left' | 'right'
  /**
   * Half-landing depth, feet. Default: `widthFt`, which is what it should be.
   *
   * Present because a real plan sometimes cannot spare that depth, and the
   * honest response is a number in the config saying so — not flights that
   * silently overrun the wall they end at.
   */
  landingDepthFt?: number
  /** Riser height, feet. Default defaults.riserFt. The count is derived. */
  riserFt?: number
  /** Going (tread depth), feet. Default defaults.goingFt. */
  goingFt?: number
  material?: string
}

/**
 * A room: an invisible plan volume, not geometry.
 *
 * It is what the hover card reads, what tells the placement catalogue which
 * anchors are in the room you are standing in, and what a standpoint can be
 * clamped to. Polygons are authored to the FINISHED FACES, so a room's
 * declared size and its polygon are the same measurement.
 */
export interface RoomDef {
  id: string
  /** A locale key. Room names are read by people and must translate. */
  nameKey: string
  level: string
  polygon: PlanPolygon
  /**
   * Nominal plan size [width, depth] in feet, as the plan dimensions it.
   *
   * Authored rather than derived: a plan says a room is 12'0" × 12'0" even
   * where a polygon corner is clipped, and the sheet is what people compare
   * against. The builder checks it against the polygon and complains when
   * they disagree by more than a tolerance, which is how a typo in either one
   * gets caught.
   */
  dimsFt?: [number, number]
  /** Floor area, square feet. Omitted = the polygon's own area. */
  areaSqFt?: number
}

/** Per-material appearance. The engine has no opinion about what a wall is. */
export interface ArchMaterialDef {
  color: string
  roughness?: number
  metalness?: number
  opacity?: number
  transparent?: boolean
  /**
   * A vendored PBR set: base colour, OpenGL-convention normal, and packed
   * AO/roughness/metalness. Omitted = a flat tint, which is what a placeholder
   * or a pane of glass wants.
   */
  maps?: { id: string; diff: string; nor: string; arm: string }
  /**
   * METRES OF SURFACE PER TEXTURE TILE. Default 2.
   *
   * Not a repeat count: a repeat count is a lie on any face whose size is not
   * the size the author had in mind, and a building is nothing but faces of
   * different sizes. The layer scales each face's UVs by its own dimensions
   * over this, so a 7 m wall and a 0.2 m pier beside it carry the same texel
   * density and read as the same material.
   */
  tileM?: number
  normalScale?: number
}

export interface ArchDefaults {
  wallThicknessFt?: number
  slabThicknessFt?: number
  windowSillFt?: number
  /** Doors narrower than this are a validation error. Default 2.5 (2'6"). */
  minDoorWidthFt?: number
  riserFt?: number
  goingFt?: number
  /** Frame reveal depth around openings, feet. Default 0.15. */
  frameFt?: number
}

export interface ArchitectureConfig {
  /**
   * The direction of TRUE NORTH, as a unit vector in the module's own plan
   * coordinates: [x, z].
   *
   * The builder does not use it and never will — north has no bearing on
   * where a wall goes. It is declared here because this is the file that owns
   * the plan's frame of reference, and because everything that DOES care (a
   * compass overlay, a sun position, a "north-facing bedroom" label) would
   * otherwise each guess, and they would each guess differently.
   *
   * Omitted means the module has no opinion, and a reader must say so rather
   * than assume that up the page is north. It usually is not: this villa's
   * sheet is drawn with west up.
   */
  plotNorth?: [number, number]
  levels: LevelDef[]
  walls: WallDef[]
  openings: OpeningDef[]
  /** Floor slabs. Top face at the level; the underside is the ceiling below. */
  floors: SlabDef[]
  /** Ceiling slabs, where a storey needs one its floor above does not give it. */
  ceilings?: SlabDef[]
  stairs?: StairDef[]
  rooms?: RoomDef[]
  materials?: Record<string, ArchMaterialDef>
  defaults?: ArchDefaults
}
