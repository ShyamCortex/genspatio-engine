/**
 * THE ARCHITECTURE BUILDER — PURE.
 *
 * Config in feet, geometry out in metres. No THREE, no React, no DOM: it is
 * arithmetic over plain data, which is what lets the whole building be
 * checked in a headless test and drawn to an orthographic plan by a script
 * with no browser anywhere near it.
 *
 * The one structural idea is that OPENINGS SPLIT WALLS. Nothing is
 * subtracted from anything at runtime. A wall run is sorted by the offsets of
 * its openings and emitted as the solid pieces that remain: piers between
 * them, the wall under a sill, the lintel over a head. Then the opening's own
 * furniture — frame, glass, door leaf — is emitted into the void. Every piece
 * is an axis-aligned box in the wall's local frame, rotated once about Y.
 *
 * Everything downstream reads Panels: the renderer draws them, the collider
 * derivation boxes them, the plan script projects them.
 */

import type {
  ArchitectureConfig,
  LevelDef,
  OpeningDef,
  PlanPoint,
  PlanPolygon,
  SlabDef,
  StairDef,
  WallDef,
} from '../types/architecture'
import type { AABB } from '../types/module'
import type { Vec3 } from '../types/world'

/** Metres per foot. Exact by definition since 1959. The ONLY conversion. */
export const FT = 0.3048

const DEFAULTS = {
  wallThicknessFt: 0.5,
  slabThicknessFt: 0.5,
  windowSillFt: 3,
  minDoorWidthFt: 2.5,
  riserFt: 0.5556,
  goingFt: 0.8333,
  frameFt: 0.15,
}

export type PanelKind =
  | 'wall'
  | 'pier'
  | 'sill'
  | 'lintel'
  | 'slab'
  | 'frame'
  | 'glass'
  | 'doorLeaf'
  | 'tread'
  | 'riser'
  | 'landing'

/**
 * One box of building. Position is the CENTRE in metres, size is the full
 * extent in metres, and rotationY turns it about that centre.
 */
export interface Panel {
  id: string
  kind: PanelKind
  position: Vec3
  size: Vec3
  rotationY: number
  material: string
  /** The wall / slab / stair this came from, for debugging and for the plan. */
  sourceId: string
  level: string
}

/**
 * A stair as NAVIGATION rather than as geometry: the sloped line the eye
 * follows. One segment per flight, plus a level segment per landing, in
 * travel order from the bottom.
 */
export interface RampSegment {
  /** Centre of the segment's start, metres, at TREAD level. */
  from: Vec3
  to: Vec3
  /** Clear width, metres. */
  width: number
  /** True for a landing: same height at both ends. */
  landing: boolean
}

export interface BuiltStair {
  id: string
  levelFrom: string
  levelTo: string
  segments: RampSegment[]
  /** Total rise and total plan run, metres. */
  rise: number
  run: number
  /** As built, metres — derived from the level rise, not from the config. */
  riser: number
  going: number
  steps: number
}

/**
 * A door that can move, reduced to the six numbers a runtime needs to swing it.
 *
 * The leaf is emitted as an ordinary panel like everything else; this is the
 * hinge it turns about. Keeping the trig here (see `doorLeafPose`) rather than
 * in the layer means the swing can be tested without a scene, and means a door
 * that ends up inside its own jamb is a failing assertion rather than a thing
 * someone notices in a demo.
 */
export interface BuiltDoor {
  /** The opening's id. */
  id: string
  /** The leaf panel's id, for the layer to find in the scene. */
  leafId: string
  level: string
  /** The hinge, metres, at the leaf's MID HEIGHT so a pose is one lerp. */
  hinge: Vec3
  /** Unit [x, z] along the wall, pointing away from the hinge, closed. */
  axis: [number, number]
  /** The leaf's rotationY when shut. */
  closedY: number
  /** Hinge to leaf centre, metres. */
  half: number
  /** Signed full swing, radians. Positive turns anti-clockwise from above. */
  swing: number
  /** Centre of the opening at floor level, metres — what proximity measures. */
  centre: Vec3
  opens: 'proximity' | 'interact' | 'never'
  /** Proximity radius, metres. */
  radius: number
  autoCloseS: number
}

/**
 * Where a leaf sits at a given openness, 0 shut to 1 fully open.
 *
 * Pure trig about the hinge. The leaf's centre swings on the arc and its
 * rotation follows it, which is the whole of what a hinge is.
 */
export function doorLeafPose(
  door: BuiltDoor,
  openness: number,
): { position: Vec3; rotationY: number } {
  const a = door.swing * Math.min(1, Math.max(0, openness))
  const c = Math.cos(a)
  const s = Math.sin(a)
  // rotationY turns local +X to (cos, -sin) in the XZ plane; the arc has to
  // use the same convention or the leaf leaves its own hinge behind.
  const dx = door.axis[0] * c + door.axis[1] * s
  const dz = -door.axis[0] * s + door.axis[1] * c
  return {
    position: [
      door.hinge[0] + dx * door.half,
      door.hinge[1],
      door.hinge[2] + dz * door.half,
    ],
    rotationY: door.closedY + a,
  }
}

/** A room as an invisible volume: what hover, placement and clamping read. */
export interface BuiltRoom {
  id: string
  nameKey: string
  level: string
  /** Plan polygon in metres. */
  polygon: Array<[number, number]>
  /** Floor level, metres. */
  y: number
  /** Floor to ceiling, metres. */
  height: number
  /** Plan centroid at floor level, metres. */
  centroid: Vec3
  /** Plan bounding box as a volume, metres — the cheap first hover test. */
  aabb: AABB
  areaSqFt: number
  dimsFt?: [number, number]
}

export interface BuiltArchitecture {
  panels: Panel[]
  stairs: BuiltStair[]
  rooms: BuiltRoom[]
  /** Every door leaf that can move. A module declaring none gets none. */
  doors: BuiltDoor[]
  /** Camera colliders, metres. Doors and passages are gaps; windows are not. */
  colliders: AABB[]
  /** Everything the building occupies, metres. */
  bounds: AABB
  levels: Record<string, { y: number; height: number }>
}

// ---------------------------------------------------------------------------
// Plan geometry helpers
// ---------------------------------------------------------------------------

/** Signed area doubled. Positive is counter-clockwise in plan (x right, z up). */
function shoelace2(polygon: PlanPolygon): number {
  let sum = 0
  for (let i = 0; i < polygon.length; i++) {
    const [x1, z1] = polygon[i]
    const [x2, z2] = polygon[(i + 1) % polygon.length]
    sum += x1 * z2 - x2 * z1
  }
  return sum
}

export const polygonAreaFt = (polygon: PlanPolygon): number => Math.abs(shoelace2(polygon)) / 2

/**
 * Which room a world position is standing in — PURE, so the stacking rule can
 * be tested without a ModuleConfig anywhere near it.
 *
 * The height test is HALF-OPEN: inclusive at the floor, exclusive at the
 * ceiling. Otherwise a point at exactly the first-floor level is inside both
 * the terrace it stands on and the living room whose ceiling it is, and the
 * answer becomes whichever room happens to be listed first. A person belongs
 * to the room they are standing ON.
 */
export function roomAtPosition(rooms: BuiltRoom[], position: Vec3): BuiltRoom | null {
  for (const room of rooms) {
    if (position[1] < room.aabb.min[1] - 0.05) continue
    if (position[1] >= room.aabb.max[1]) continue
    if (position[0] < room.aabb.min[0] || position[0] > room.aabb.max[0]) continue
    if (position[2] < room.aabb.min[2] || position[2] > room.aabb.max[2]) continue
    if (pointInPolygon([position[0], position[2]], room.polygon)) return room
  }
  return null
}

export function polygonCentroid(polygon: PlanPolygon): PlanPoint {
  const a2 = shoelace2(polygon)
  // A degenerate polygon has no centroid worth computing; fall back to the
  // vertex average, which is always defined and never NaN.
  if (Math.abs(a2) < 1e-9) {
    const n = polygon.length || 1
    return [
      polygon.reduce((s, p) => s + p[0], 0) / n,
      polygon.reduce((s, p) => s + p[1], 0) / n,
    ]
  }
  let cx = 0
  let cz = 0
  for (let i = 0; i < polygon.length; i++) {
    const [x1, z1] = polygon[i]
    const [x2, z2] = polygon[(i + 1) % polygon.length]
    const cross = x1 * z2 - x2 * z1
    cx += (x1 + x2) * cross
    cz += (z1 + z2) * cross
  }
  return [cx / (3 * a2), cz / (3 * a2)]
}

/** Ray casting. Points exactly on an edge are not worth a special case here. */
export function pointInPolygon(point: [number, number], polygon: Array<[number, number]>): boolean {
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, zi] = polygon[i]
    const [xj, zj] = polygon[j]
    if (zi > point[1] !== zj > point[1]) {
      const x = ((xj - xi) * (point[1] - zi)) / (zj - zi) + xi
      if (point[0] < x) inside = !inside
    }
  }
  return inside
}

function planBounds(polygon: PlanPolygon): { minX: number; maxX: number; minZ: number; maxZ: number } {
  const xs = polygon.map((p) => p[0])
  const zs = polygon.map((p) => p[1])
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) }
}

// ---------------------------------------------------------------------------
// Walls
// ---------------------------------------------------------------------------

interface WallFrame {
  def: WallDef
  /** Along-wall unit vector and length, feet. */
  ux: number
  uz: number
  lengthFt: number
  /** Wall centre in plan, feet. */
  cx: number
  cz: number
  /** Rotation about Y that takes local +X onto the wall direction. */
  rotationY: number
  thicknessFt: number
  heightFt: number
  baseFt: number
  levelFt: number
  material: string
}

function wallFrame(def: WallDef, levels: Map<string, LevelDef>, d: typeof DEFAULTS): WallFrame | null {
  const level = levels.get(def.level)
  if (!level) return null
  const dx = def.to[0] - def.from[0]
  const dz = def.to[1] - def.from[1]
  const lengthFt = Math.hypot(dx, dz)
  if (lengthFt < 1e-6) return null
  return {
    def,
    ux: dx / lengthFt,
    uz: dz / lengthFt,
    lengthFt,
    cx: (def.from[0] + def.to[0]) / 2,
    cz: (def.from[1] + def.to[1]) / 2,
    rotationY: -Math.atan2(dz, dx),
    thicknessFt: def.thicknessFt ?? d.wallThicknessFt,
    heightFt: def.heightFt ?? level.heightFt,
    baseFt: def.baseFt ?? 0,
    levelFt: level.levelFt,
    material: def.material ?? 'wall',
  }
}

/**
 * A point on the wall's centreline at `alongFt` from its `from` end, raised
 * to `yFt` above the level — converted to a world position in metres.
 */
function wallPoint(w: WallFrame, alongFt: number, yFt: number): Vec3 {
  return [
    (w.def.from[0] + w.ux * alongFt) * FT,
    (w.levelFt + yFt) * FT,
    (w.def.from[1] + w.uz * alongFt) * FT,
  ]
}

const panel = (
  id: string,
  kind: PanelKind,
  position: Vec3,
  size: Vec3,
  rotationY: number,
  material: string,
  sourceId: string,
  level: string,
): Panel => ({ id, kind, position, size, rotationY, material, sourceId, level })

/** A box spanning `a`..`b` along the wall and `y0`..`y1` up it. */
function wallBox(
  w: WallFrame,
  id: string,
  kind: PanelKind,
  aFt: number,
  bFt: number,
  y0Ft: number,
  y1Ft: number,
  material: string,
  thicknessFt = w.thicknessFt,
): Panel | null {
  const lengthFt = bFt - aFt
  const heightFt = y1Ft - y0Ft
  if (lengthFt <= 1e-6 || heightFt <= 1e-6) return null
  return panel(
    id,
    kind,
    wallPoint(w, (aFt + bFt) / 2, (y0Ft + y1Ft) / 2),
    [lengthFt * FT, heightFt * FT, thicknessFt * FT],
    w.rotationY,
    material,
    w.def.id,
    w.def.level,
  )
}

interface ResolvedOpening {
  def: OpeningDef
  /** Along the wall, feet. */
  startFt: number
  endFt: number
  sillFt: number
  headFt: number
}

function resolveOpenings(
  w: WallFrame,
  openings: OpeningDef[],
  d: typeof DEFAULTS,
): ResolvedOpening[] {
  return openings
    .filter((o) => o.wallRef === w.def.id)
    .map((o) => {
      const sillFt = o.sillFt ?? (o.type === 'window' ? d.windowSillFt : 0)
      return {
        def: o,
        startFt: o.offsetFt - o.widthFt / 2,
        endFt: o.offsetFt + o.widthFt / 2,
        sillFt,
        headFt: sillFt + o.heightFt,
      }
    })
    .sort((a, b) => a.startFt - b.startFt)
}

/**
 * One wall run, split around its openings. This is the whole no-CSG story:
 * the solid pieces are computed, not carved.
 */
function buildWall(w: WallFrame, openings: ResolvedOpening[], d: typeof DEFAULTS): Panel[] {
  const out: Panel[] = []
  const top = w.baseFt + w.heightFt
  const push = (p: Panel | null) => {
    if (p) out.push(p)
  }

  if (openings.length === 0) {
    push(wallBox(w, `${w.def.id}`, 'wall', 0, w.lengthFt, w.baseFt, top, w.material))
    return out
  }

  let cursor = 0
  openings.forEach((o, i) => {
    // The pier between the previous opening (or the wall start) and this one.
    push(wallBox(w, `${w.def.id}.pier${i}`, 'pier', cursor, o.startFt, w.baseFt, top, w.material))
    // Under the sill, and over the head.
    push(wallBox(w, `${w.def.id}.sill${i}`, 'sill', o.startFt, o.endFt, w.baseFt, o.sillFt, w.material))
    push(wallBox(w, `${w.def.id}.lintel${i}`, 'lintel', o.startFt, o.endFt, o.headFt, top, w.material))
    out.push(...openingFurniture(w, o, d))
    cursor = o.endFt
  })
  push(wallBox(w, `${w.def.id}.pier${openings.length}`, 'pier', cursor, w.lengthFt, w.baseFt, top, w.material))
  return out
}

/** Frame reveal, glazing, door leaf — the things that live IN the void. */
function openingFurniture(w: WallFrame, o: ResolvedOpening, d: typeof DEFAULTS): Panel[] {
  const out: (Panel | null)[] = []
  const f = d.frameFt
  const id = o.def.id

  if (o.def.type !== 'passage') {
    // A reveal lining the void: two jambs, a head, and a sill board where the
    // opening does not reach the floor.
    const thin = w.thicknessFt * 0.9
    out.push(wallBox(w, `${id}.jambA`, 'frame', o.startFt, o.startFt + f, o.sillFt, o.headFt, 'frame', thin))
    out.push(wallBox(w, `${id}.jambB`, 'frame', o.endFt - f, o.endFt, o.sillFt, o.headFt, 'frame', thin))
    out.push(wallBox(w, `${id}.head`, 'frame', o.startFt, o.endFt, o.headFt - f, o.headFt, 'frame', thin))
    if (o.sillFt > 0) {
      out.push(wallBox(w, `${id}.board`, 'frame', o.startFt, o.endFt, o.sillFt, o.sillFt + f, 'frame', thin))
    }
  }

  if (o.def.type === 'window') {
    out.push(
      wallBox(w, `${id}.glass`, 'glass', o.startFt + f, o.endFt - f, o.sillFt + f, o.headFt - f, 'glass', 0.04),
    )
  } else if (o.def.type === 'door') {
    // Emitted SHUT, in the plane of the wall. A door that opens is the same
    // panel moved by the door layer; see buildDoor for the hinge it turns on.
    out.push(
      wallBox(w, `${id}.leaf`, 'doorLeaf', o.startFt + f, o.endFt - f, 0, o.headFt - f, 'door', 0.15),
    )
  }
  return out.filter((p): p is Panel => p !== null)
}

/** The hinge and swing of one door leaf, from the wall it is cut into. */
function buildDoor(w: WallFrame, o: ResolvedOpening, d: typeof DEFAULTS): BuiltDoor {
  const f = d.frameFt
  const leafStart = o.startFt + f
  const leafEnd = o.endFt - f
  const atStart = (o.def.hinge ?? 'start') === 'start'
  const alongHinge = atStart ? leafStart : leafEnd
  const halfFt = (leafEnd - leafStart) / 2
  // Away from the hinge, along the wall.
  const sign = atStart ? 1 : -1
  const midHeightFt = (o.headFt - f) / 2

  return {
    id: o.def.id,
    leafId: `${o.def.id}.leaf`,
    level: w.def.level,
    hinge: wallPoint(w, alongHinge, midHeightFt),
    axis: [w.ux * sign, w.uz * sign],
    closedY: w.rotationY,
    half: halfFt * FT,
    swing:
      (((o.def.swingDeg ?? 85) * Math.PI) / 180) *
      ((o.def.swingTo ?? 'left') === 'left' ? 1 : -1),
    centre: wallPoint(w, o.def.offsetFt, 0),
    opens: o.def.opens ?? 'never',
    radius: (o.def.openRadiusFt ?? 5) * FT,
    autoCloseS: o.def.autoCloseS ?? 2.5,
  }
}

// ---------------------------------------------------------------------------
// Slabs
// ---------------------------------------------------------------------------

/**
 * A slab is emitted as ONE box over the polygon's bounding rectangle when the
 * polygon is a rectangle, and as a fan of boxes over its bounding rows when
 * it is not. Rectangles are the overwhelmingly common case and cost one draw;
 * the fallback keeps an L-shaped terrace honest without a triangulator.
 */
function buildSlab(
  slab: SlabDef,
  levels: Map<string, LevelDef>,
  d: typeof DEFAULTS,
  ceiling: boolean,
): Panel[] {
  const level = levels.get(slab.level)
  if (!level || slab.polygon.length < 3) return []
  const thicknessFt = slab.thicknessFt ?? d.slabThicknessFt
  // A floor hangs BELOW its level so the storey under it sees a ceiling; a
  // ceiling sits on top of the storey's clear height. Neither can land in the
  // other's plane, which is what keeps the two out of a z-fight.
  const topFt = ceiling ? level.levelFt + level.heightFt + thicknessFt : level.levelFt
  const material = slab.material ?? (ceiling ? 'ceiling' : 'floor')

  const rects = decomposeToRects(slab.polygon)

  /** One box over a rectangle, between two heights. */
  const box = (r: Rect, suffix: string, y0: number, y1: number, mat: string): Panel =>
    panel(
      `${slab.id}${suffix}`,
      'slab',
      [((r.minX + r.maxX) / 2) * FT, ((y0 + y1) / 2) * FT, ((r.minZ + r.maxZ) / 2) * FT],
      [(r.maxX - r.minX) * FT, (y1 - y0) * FT, (r.maxZ - r.minZ) * FT],
      0,
      mat,
      slab.id,
      slab.level,
    )

  return rects.flatMap((r, i) => {
    const suffix = rects.length > 1 ? `.${i}` : ''
    if (!slab.soffitMaterial) {
      return [box(r, suffix, topFt - thicknessFt, topFt, material)]
    }
    // Finish on top, soffit below: the two faces of a slab are two surfaces.
    const finish = Math.min(slab.finishFt ?? 0.1, thicknessFt * 0.5)
    return [
      box(r, `${suffix}.finish`, topFt - finish, topFt, material),
      box(r, `${suffix}.soffit`, topFt - thicknessFt, topFt - finish, slab.soffitMaterial),
    ]
  })
}

interface Rect {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

/**
 * A rectilinear polygon as a set of non-overlapping rectangles.
 *
 * Sweep the distinct Z bands, and inside each band take the X spans that fall
 * inside the polygon. Non-overlapping matters more than minimal: overlapping
 * slabs at the same Y are exactly the z-fight the validator is there to
 * catch, so the decomposition must not create any.
 */
export function decomposeToRects(polygon: PlanPolygon): Rect[] {
  const b = planBounds(polygon)
  const zs = [...new Set(polygon.map((p) => p[1]))].sort((a, c) => a - c)
  const xs = [...new Set(polygon.map((p) => p[0]))].sort((a, c) => a - c)
  if (zs.length === 2 && xs.length === 2) return [b]

  const out: Rect[] = []
  for (let zi = 0; zi < zs.length - 1; zi++) {
    const z0 = zs[zi]
    const z1 = zs[zi + 1]
    if (z1 - z0 < 1e-9) continue
    const zMid = (z0 + z1) / 2
    let run: Rect | null = null
    for (let xi = 0; xi < xs.length - 1; xi++) {
      const x0 = xs[xi]
      const x1 = xs[xi + 1]
      if (x1 - x0 < 1e-9) continue
      const inside = pointInPolygon([(x0 + x1) / 2, zMid], polygon)
      if (inside) {
        // Merge horizontally adjacent cells, so a plain rectangle band stays
        // one box instead of becoming a row of them.
        if (run && Math.abs(run.maxX - x0) < 1e-9) run.maxX = x1
        else out.push((run = { minX: x0, maxX: x1, minZ: z0, maxZ: z1 }))
      } else {
        run = null
      }
    }
  }
  return out
}

// ---------------------------------------------------------------------------
// Stairs
// ---------------------------------------------------------------------------

const DIRECTION_VECTOR: Record<StairDef['direction'], [number, number]> = {
  north: [0, -1],
  south: [0, 1],
  east: [1, 0],
  west: [-1, 0],
}

function buildStair(
  stair: StairDef,
  levels: Map<string, LevelDef>,
  d: typeof DEFAULTS,
): { panels: Panel[]; built: BuiltStair } | null {
  const from = levels.get(stair.levelFrom)
  const to = levels.get(stair.levelTo)
  if (!from || !to) return null

  const riseFt = to.levelFt - from.levelFt
  if (riseFt <= 0) return null

  // The riser height is DERIVED so the flight always lands exactly on the
  // floor above. The configured value only decides how many steps there are.
  const steps = Math.max(1, Math.round(riseFt / (stair.riserFt ?? d.riserFt)))
  const riserFt = riseFt / steps
  const goingFt = stair.goingFt ?? d.goingFt
  const widthFt = stair.widthFt
  const dogleg = stair.shape === 'dogleg'
  const material = stair.material ?? 'stair'

  const [dx, dz] = DIRECTION_VECTOR[stair.direction]
  // Lateral: 'left' looking along the direction of travel, standing upright.
  // That is up × forward, so heading south (+Z) puts your left hand east
  // (+X). Getting this backwards sends the return flight out through the
  // wall the stair is standing against, which is exactly what it did.
  const sign = (stair.turn ?? 'left') === 'left' ? 1 : -1
  const lx = dz * sign
  const lz = -dx * sign

  const flightSteps = dogleg ? Math.ceil(steps / 2) : steps
  const secondSteps = steps - flightSteps
  const panels: Panel[] = []
  const segments: RampSegment[] = []

  /**
   * Emit one flight: `count` RISERS starting at plan point `p0`, base `y0`.
   *
   * A flight of n risers has n-1 treads. The surface at the top of the last
   * riser is not a tread of this flight: it is the half landing, or the floor
   * above. Emitting n treads instead stacks a box on that surface, adds a
   * going to the flight's plan run, and pushes the landing that much further
   * into the wall at the far end — which is what it used to do, and why this
   * stair's landing had to be authored 9 in shallower than the plan draws it.
   */
  const flight = (
    tag: string,
    p0: PlanPoint,
    y0Ft: number,
    count: number,
    ddx: number,
    ddz: number,
  ): { end: PlanPoint; endY: number } => {
    for (let i = 0; i < count; i++) {
      const alongMid = (i + 0.5) * goingFt
      const treadTop = y0Ft + (i + 1) * riserFt
      const cxFt = p0[0] + ddx * alongMid
      const czFt = p0[1] + ddz * alongMid
      // Every riser, but one fewer tread: the last riser lifts you onto the
      // landing or the floor above, and that surface already exists.
      if (i < count - 1) {
        panels.push(
          panel(
            `${stair.id}.${tag}.tread${i}`,
            'tread',
            [cxFt * FT, (treadTop - 0.08) * FT, czFt * FT],
            [
              (Math.abs(ddx) ? goingFt : widthFt) * FT,
              0.16 * FT,
              (Math.abs(ddz) ? goingFt : widthFt) * FT,
            ],
            0,
            material,
            stair.id,
            stair.levelFrom,
          ),
        )
      }
      panels.push(
        panel(
          `${stair.id}.${tag}.riser${i}`,
          'riser',
          [
            (p0[0] + ddx * (i * goingFt)) * FT,
            (treadTop - riserFt / 2) * FT,
            (p0[1] + ddz * (i * goingFt)) * FT,
          ],
          [
            (Math.abs(ddx) ? 0.12 : widthFt) * FT,
            riserFt * FT,
            (Math.abs(ddz) ? 0.12 : widthFt) * FT,
          ],
          0,
          material,
          stair.id,
          stair.levelFrom,
        ),
      )
    }
    // n risers span n-1 goings in plan, and the last riser is the one that
    // lifts you onto whatever comes next.
    const runFt = (count - 1) * goingFt
    const end: PlanPoint = [p0[0] + ddx * runFt, p0[1] + ddz * runFt]
    const endY = y0Ft + count * riserFt
    segments.push({
      from: [p0[0] * FT, y0Ft * FT, p0[1] * FT],
      to: [end[0] * FT, endY * FT, end[1] * FT],
      width: widthFt * FT,
      landing: false,
    })
    return { end, endY }
  }

  const start: PlanPoint = [stair.from[0], stair.from[1]]
  const first = flight('f1', start, from.levelFt, flightSteps, dx, dz)

  if (dogleg && secondSteps > 0) {
    // Half landing, spanning both flights. It SHOULD be as deep as a flight
    // is wide; a plan that cannot spare the depth says so explicitly rather
    // than having the flights quietly overrun the wall at the far end.
    const landingDepthFt = stair.landingDepthFt ?? widthFt
    const landingCx = first.end[0] + dx * (landingDepthFt / 2) + lx * (widthFt / 2)
    const landingCz = first.end[1] + dz * (landingDepthFt / 2) + lz * (widthFt / 2)
    panels.push(
      panel(
        `${stair.id}.landing`,
        'landing',
        [landingCx * FT, (first.endY - 0.08) * FT, landingCz * FT],
        [
          (Math.abs(dx) ? landingDepthFt : widthFt * 2) * FT,
          0.16 * FT,
          (Math.abs(dz) ? landingDepthFt : widthFt * 2) * FT,
        ],
        0,
        material,
        stair.id,
        stair.levelTo,
      ),
    )
    segments.push({
      from: [first.end[0] * FT, first.endY * FT, first.end[1] * FT],
      to: [
        (first.end[0] + dx * landingDepthFt + lx * widthFt) * FT,
        first.endY * FT,
        (first.end[1] + dz * landingDepthFt + lz * widthFt) * FT,
      ],
      width: widthFt * FT,
      landing: true,
    })

    // The return flight travels back the way it came, one flight-width across.
    const returnStart: PlanPoint = [
      first.end[0] + dx * landingDepthFt + lx * widthFt,
      first.end[1] + dz * landingDepthFt + lz * widthFt,
    ]
    flight('f2', returnStart, first.endY, secondSteps, -dx, -dz)
  }

  const runFt = segments.reduce(
    (sum, s) => sum + Math.hypot(s.to[0] - s.from[0], s.to[2] - s.from[2]) / FT,
    0,
  )

  return {
    panels,
    built: {
      id: stair.id,
      levelFrom: stair.levelFrom,
      levelTo: stair.levelTo,
      segments,
      rise: riseFt * FT,
      run: runFt * FT,
      riser: riserFt * FT,
      going: goingFt * FT,
      steps,
    },
  }
}

// ---------------------------------------------------------------------------
// Colliders
// ---------------------------------------------------------------------------

/**
 * Camera colliders from the built walls.
 *
 * DOORS AND PASSAGES ARE GAPS; WINDOWS ARE NOT. A camera has to be able to
 * walk through a doorway and must never be able to drift out through a window
 * whose sill it happens to stand above — so a window's collider is the full
 * height of the wall, sill and lintel included, while a door's opening is
 * simply left out of the collider run entirely.
 *
 * A wall at any angle is boxed by its axis-aligned bounds. Every wall in a
 * rectilinear plan is exactly its own box; a diagonal one is over-solid by
 * the corners of its bounding rectangle, which the validator reports so it is
 * a known cost rather than a mystery.
 */
function wallColliders(w: WallFrame, openings: ResolvedOpening[]): AABB[] {
  const gaps = openings
    .filter((o) => o.def.type === 'door' || o.def.type === 'passage')
    .sort((a, b) => a.startFt - b.startFt)

  const spans: Array<[number, number]> = []
  let cursor = 0
  for (const gap of gaps) {
    if (gap.startFt > cursor) spans.push([cursor, gap.startFt])
    cursor = Math.max(cursor, gap.endFt)
  }
  if (cursor < w.lengthFt) spans.push([cursor, w.lengthFt])

  const halfT = w.thicknessFt / 2
  const y0 = (w.levelFt + w.baseFt) * FT
  const y1 = (w.levelFt + w.baseFt + w.heightFt) * FT

  return spans
    .filter(([a, b]) => b - a > 1e-6)
    .map(([a, b]) => {
      // The span's four plan corners, offset either side of the centreline.
      const nx = -w.uz
      const nz = w.ux
      const corners: PlanPoint[] = []
      for (const along of [a, b]) {
        for (const side of [-halfT, halfT]) {
          corners.push([
            w.def.from[0] + w.ux * along + nx * side,
            w.def.from[1] + w.uz * along + nz * side,
          ])
        }
      }
      const pb = planBounds(corners)
      return {
        min: [pb.minX * FT, y0, pb.minZ * FT] as Vec3,
        max: [pb.maxX * FT, y1, pb.maxZ * FT] as Vec3,
      }
    })
}

// ---------------------------------------------------------------------------
// The build
// ---------------------------------------------------------------------------

export function buildArchitecture(config: ArchitectureConfig): BuiltArchitecture {
  const d = { ...DEFAULTS, ...config.defaults }
  const levels = new Map(config.levels.map((l) => [l.id, l]))

  const panels: Panel[] = []
  const colliders: AABB[] = []
  const doors: BuiltDoor[] = []

  for (const wall of config.walls) {
    const w = wallFrame(wall, levels, d)
    if (!w) continue
    const openings = resolveOpenings(w, config.openings, d)
    panels.push(...buildWall(w, openings, d))
    for (const o of openings) {
      if (o.def.type === 'door') doors.push(buildDoor(w, o, d))
    }
    if (!wall.noCollide) colliders.push(...wallColliders(w, openings))
  }

  for (const slab of config.floors) panels.push(...buildSlab(slab, levels, d, false))
  for (const slab of config.ceilings ?? []) panels.push(...buildSlab(slab, levels, d, true))

  const stairs: BuiltStair[] = []
  for (const stair of config.stairs ?? []) {
    const result = buildStair(stair, levels, d)
    if (!result) continue
    panels.push(...result.panels)
    stairs.push(result.built)
  }

  const rooms: BuiltRoom[] = (config.rooms ?? []).flatMap((room) => {
    const level = levels.get(room.level)
    if (!level || room.polygon.length < 3) return []
    const pb = planBounds(room.polygon)
    const centroid = polygonCentroid(room.polygon)
    const y = level.levelFt * FT
    return [
      {
        id: room.id,
        nameKey: room.nameKey,
        level: room.level,
        polygon: room.polygon.map(([x, z]) => [x * FT, z * FT] as [number, number]),
        y,
        height: level.heightFt * FT,
        centroid: [centroid[0] * FT, y, centroid[1] * FT] as Vec3,
        aabb: {
          min: [pb.minX * FT, y, pb.minZ * FT] as Vec3,
          max: [pb.maxX * FT, y + level.heightFt * FT, pb.maxZ * FT] as Vec3,
        },
        areaSqFt: room.areaSqFt ?? polygonAreaFt(room.polygon),
        ...(room.dimsFt ? { dimsFt: room.dimsFt } : {}),
      },
    ]
  })

  return {
    panels,
    stairs,
    rooms,
    doors,
    colliders,
    bounds: panelsBounds(panels),
    levels: Object.fromEntries(
      config.levels.map((l) => [l.id, { y: l.levelFt * FT, height: l.heightFt * FT }]),
    ),
  }
}

function panelsBounds(panels: Panel[]): AABB {
  if (panels.length === 0) return { min: [0, 0, 0], max: [0, 0, 0] }
  const min: Vec3 = [Infinity, Infinity, Infinity]
  const max: Vec3 = [-Infinity, -Infinity, -Infinity]
  for (const p of panels) {
    // The AABB of a box turned about Y. The circumscribed circle would be
    // simpler and is wrong by half a wall's length on every long run — a
    // 30 ft wall would report the building as starting 15 ft outside itself.
    const c = Math.abs(Math.cos(p.rotationY))
    const s = Math.abs(Math.sin(p.rotationY))
    const halfX = (p.size[0] / 2) * c + (p.size[2] / 2) * s
    const halfZ = (p.size[0] / 2) * s + (p.size[2] / 2) * c
    min[0] = Math.min(min[0], p.position[0] - halfX)
    max[0] = Math.max(max[0], p.position[0] + halfX)
    min[2] = Math.min(min[2], p.position[2] - halfZ)
    max[2] = Math.max(max[2], p.position[2] + halfZ)
    min[1] = Math.min(min[1], p.position[1] - p.size[1] / 2)
    max[1] = Math.max(max[1], p.position[1] + p.size[1] / 2)
  }
  return { min, max }
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

/**
 * Everything a plan can get wrong that geometry alone will not shout about.
 *
 * The z-fighting check is the one worth reading twice: two slabs sharing a
 * plane over an overlapping footprint is invisible in a plan and hideous in
 * motion, and it is exactly the mistake a second storey invites.
 */
export function validateArchitecture(config: ArchitectureConfig | undefined): string[] {
  if (!config) return []
  const d = { ...DEFAULTS, ...config.defaults }
  const issues: string[] = []
  const levels = new Map(config.levels.map((l) => [l.id, l]))

  const seen = new Set<string>()
  const unique = (id: string, what: string) => {
    if (seen.has(id)) issues.push(`duplicate ${what} id "${id}"`)
    seen.add(id)
  }

  for (const level of config.levels) {
    if (level.heightFt <= 0) issues.push(`level ${level.id} has no height`)
  }

  const wallsById = new Map<string, WallFrame>()
  for (const wall of config.walls) {
    unique(wall.id, 'wall')
    const w = wallFrame(wall, levels, d)
    if (!w) {
      issues.push(
        levels.has(wall.level)
          ? `wall ${wall.id} is zero length`
          : `wall ${wall.id} is on unknown level "${wall.level}"`,
      )
      continue
    }
    wallsById.set(wall.id, w)
    // A wall off the cardinals is legal, but its collider is its bounding box
    // and the plan should know that rather than discover it.
    const offAxis = Math.abs(w.ux) > 1e-6 && Math.abs(w.uz) > 1e-6
    if (offAxis) issues.push(`wall ${wall.id} is not axis-aligned; its collider is its bounding box`)
  }

  for (const opening of config.openings) {
    unique(opening.id, 'opening')
    const w = wallsById.get(opening.wallRef)
    if (!w) {
      issues.push(`opening ${opening.id} names unknown wall "${opening.wallRef}"`)
      continue
    }
    const sillFt = opening.sillFt ?? (opening.type === 'window' ? d.windowSillFt : 0)
    const start = opening.offsetFt - opening.widthFt / 2
    const end = opening.offsetFt + opening.widthFt / 2
    if (start < -1e-6 || end > w.lengthFt + 1e-6) {
      issues.push(
        `opening ${opening.id} runs off wall ${w.def.id} (${start.toFixed(2)}..${end.toFixed(2)} of ${w.lengthFt.toFixed(2)} ft)`,
      )
    }
    if (sillFt + opening.heightFt > w.baseFt + w.heightFt + 1e-6) {
      issues.push(`opening ${opening.id} is taller than wall ${w.def.id}`)
    }
    if (opening.type !== 'window' && opening.widthFt < d.minDoorWidthFt - 1e-6) {
      issues.push(
        `${opening.type} ${opening.id} is ${opening.widthFt.toFixed(2)} ft wide, under the ${d.minDoorWidthFt} ft minimum`,
      )
    }
  }

  // Two openings overlapping on one wall would each split the other's pier.
  const byWall = new Map<string, OpeningDef[]>()
  for (const o of config.openings) {
    byWall.set(o.wallRef, [...(byWall.get(o.wallRef) ?? []), o])
  }
  for (const [wallRef, list] of byWall) {
    const sorted = [...list].sort((a, b) => a.offsetFt - b.offsetFt)
    for (let i = 1; i < sorted.length; i++) {
      const prevEnd = sorted[i - 1].offsetFt + sorted[i - 1].widthFt / 2
      const start = sorted[i].offsetFt - sorted[i].widthFt / 2
      if (start < prevEnd - 1e-6) {
        issues.push(`openings ${sorted[i - 1].id} and ${sorted[i].id} overlap on wall ${wallRef}`)
      }
    }
  }

  // Slabs: same plane, overlapping footprint = a z-fight in waiting.
  const slabPlanes: Array<{ id: string; y0: number; y1: number; box: Rect }> = []
  const addSlab = (slab: SlabDef, ceiling: boolean) => {
    unique(slab.id, 'slab')
    const level = levels.get(slab.level)
    if (!level) {
      issues.push(`slab ${slab.id} is on unknown level "${slab.level}"`)
      return
    }
    if (slab.polygon.length < 3) {
      issues.push(`slab ${slab.id} has fewer than three points`)
      return
    }
    const t = slab.thicknessFt ?? d.slabThicknessFt
    const top = ceiling ? level.levelFt + level.heightFt + t : level.levelFt
    slabPlanes.push({ id: slab.id, y0: top - t, y1: top, box: planBounds(slab.polygon) })
  }
  for (const slab of config.floors) addSlab(slab, false)
  for (const slab of config.ceilings ?? []) addSlab(slab, true)

  for (let i = 0; i < slabPlanes.length; i++) {
    for (let j = i + 1; j < slabPlanes.length; j++) {
      const a = slabPlanes[i]
      const b = slabPlanes[j]
      const yOverlap = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0)
      const planOverlap =
        Math.min(a.box.maxX, b.box.maxX) - Math.max(a.box.minX, b.box.minX) > 1e-6 &&
        Math.min(a.box.maxZ, b.box.maxZ) - Math.max(a.box.minZ, b.box.minZ) > 1e-6
      if (yOverlap > 1e-6 && planOverlap) {
        issues.push(`slabs ${a.id} and ${b.id} share a plane over overlapping ground (z-fighting)`)
      }
    }
  }

  for (const stair of config.stairs ?? []) {
    unique(stair.id, 'stair')
    const from = levels.get(stair.levelFrom)
    const to = levels.get(stair.levelTo)
    if (!from || !to) {
      issues.push(`stair ${stair.id} names an unknown level`)
      continue
    }
    if (to.levelFt <= from.levelFt) issues.push(`stair ${stair.id} does not go up`)
    if (stair.widthFt < 2.5) issues.push(`stair ${stair.id} is under 2.5 ft wide`)
  }

  const roomIds = new Set<string>()
  for (const room of config.rooms ?? []) {
    if (roomIds.has(room.id)) issues.push(`duplicate room id "${room.id}"`)
    roomIds.add(room.id)
    if (!levels.has(room.level)) issues.push(`room ${room.id} is on unknown level "${room.level}"`)
    if (room.polygon.length < 3) issues.push(`room ${room.id} has fewer than three points`)
    if (room.dimsFt) {
      // The declared size and the drawn polygon are two statements of the same
      // fact; when they disagree one of them is a typo.
      const nominal = room.dimsFt[0] * room.dimsFt[1]
      const actual = polygonAreaFt(room.polygon)
      if (Math.abs(nominal - actual) > Math.max(6, nominal * 0.08)) {
        issues.push(
          `room ${room.id} says ${room.dimsFt[0]}×${room.dimsFt[1]} (${nominal.toFixed(0)} sq ft) but its polygon is ${actual.toFixed(0)} sq ft`,
        )
      }
    }
  }

  return issues
}
