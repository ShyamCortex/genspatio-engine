/**
 * THE HOUSE, as data. Everything here is in FEET; the engine's builder is the
 * only thing that ever converts.
 *
 * MEASURED, NOT RECONSTRUCTED. Every line below was taken off the CAD sheet
 * `30X40-EAST.pdf` by vectorising it and solving its scale (12.385 pt/ft,
 * confirmed twice against the 30 ft and 40 ft plot dimensions). Where the
 * written brief and the sheet disagreed, the sheet won; those six places are
 * listed in the Phase 0 report and noted again at the lines they affect.
 *
 * COORDINATES (see plot.ts): origin at the plot's north-west corner, +X east
 * toward the road, +Z south. The built mass runs X 3..31 (28 ft deep) and
 * Z 2.5..27.5 (25 ft wide), set back 3 ft west, 9 ft east, 2 ft 6 both sides.
 *
 * WALLS ARE CENTRELINES. Rooms are polygons on the FINISHED FACES. That split
 * is deliberate: every room dimension below is the number a tape measure
 * would give inside the room, and changing a wall thickness does not silently
 * resize a bedroom.
 *
 * The grid, once, so the numbers below can be read rather than decoded. All
 * walls on this sheet are 6 in except two 4 in partitions around the wet
 * block; the brief's assumed 9 in external is not what is drawn.
 *
 *   X = 3.25     west (rear) external      Z = 2.75    north external
 *   X = 11.667   wet block / hall  (4")    Z = 8.333   toilet 1 / closet (4")
 *   X = 15.75    bed 1 / stair + hall      Z = 14.75   closet + hall / bed 1
 *   X = 22.25    stair / kitchen           Z = 18      hall / stair + kitchen
 *   X = 30.75    east (front) external     Z = 27.25   south external
 *
 *   first floor only
 *   X = 10.667   toilet 2 / terrace (4")   Z = 8.833   terrace / toilet 2
 */

import type { ArchitectureConfig } from '@engine/types/architecture'

// The grid lines, named. Every wall below is built from these.
const W = 3.25 // west external
const E = 30.75 // east external (the front wall, facing the road)
const N = 2.75 // north external
const S = 27.25 // south external

const X_WET_E = 11.6667 // toilet 1 + closet block / hall
const X_BED_E = 15.75 // bed room 1 / stair core and hall
const X_STAIR_E = 22.25 // stair core / kitchen
const X_T2_E = 10.6667 // toilet 2 / terrace (first floor)

const Z_TOILET1_S = 8.3333 // toilet 1 / walk-in closet
const Z_CLOSET_S = 14.75 // closet and hall / bed room 1
const Z_HALL_S = 18 // hall / stair core and kitchen — an edge, not a wall
const Z_T2_N = 8.8333 // terrace / toilet 2 (first floor)

const EXT = 0.5 // 6" — external and most internal walls, per the sheet
const INT = 0.5 // 6"
const THIN = 1 / 3 // 4" — the two partitions round the wet block
const PARAPET = 3
const STOREY = 10.5 // floor to floor; see plot.ts, this one is assumed
const CLEAR = 10 // floor to ceiling

/** Interior face of an external wall, given which side the room is on. */
const inN = N + EXT / 2
const inS = S - EXT / 2
const inW = W + EXT / 2
const inE = E - EXT / 2

/** Interior face either side of a centreline, for a wall of thickness `t`. */
const lo = (x: number, t = INT) => x - t / 2
const hi = (x: number, t = INT) => x + t / 2

export const VILLA_ARCHITECTURE: ArchitectureConfig = {
  /**
   * TRUE NORTH is -Z. The sheet is drawn west-up; this is the one line that
   * records the rotation so no reader has to infer it from a room name.
   */
  plotNorth: [0, -1],

  defaults: {
    wallThicknessFt: INT,
    slabThicknessFt: 0.5,
    windowSillFt: 3,
    minDoorWidthFt: 2.5,
    // 7" riser and 9" going, off the sheet. The 9" is drawn; the 7" is what
    // a 10 ft 6 storey divides into over 18 risers, which is what the drawn
    // flight-plus-landing depth holds.
    riserFt: 7 / 12,
    goingFt: 9 / 12,
    frameFt: 0.15,
  },

  levels: [
    { id: 'ground', levelFt: 0, heightFt: CLEAR, nameKey: 'mod.villa.level.ground' },
    { id: 'first', levelFt: STOREY, heightFt: CLEAR, nameKey: 'mod.villa.level.first' },
  ],

  // -------------------------------------------------------------------------
  // GROUND FLOOR
  // -------------------------------------------------------------------------
  walls: [
    // External envelope.
    { id: 'g.n', level: 'ground', from: [W, N], to: [E, N], thicknessFt: EXT, material: 'exterior' },
    { id: 'g.s', level: 'ground', from: [W, S], to: [E, S], thicknessFt: EXT, material: 'exterior' },
    { id: 'g.w', level: 'ground', from: [W, N], to: [W, S], thicknessFt: EXT, material: 'exterior' },
    { id: 'g.e', level: 'ground', from: [E, N], to: [E, S], thicknessFt: EXT, material: 'exterior' },

    /**
     * THE WET BLOCK, against the west wall: toilet 1 in the north-west corner
     * with the walk-in closet immediately south of it, and bed room 1 south of
     * that. Both are 8 ft deep from the west wall, so the block stops 4 ft
     * short of the bedroom's east face and the hall wraps into that gap. That
     * gap is the L in the L-shaped hall.
     *
     * The route is bed room -> closet -> toilet, and both doors sit at the
     * WEST end of their partitions, which is what puts them one behind the
     * other rather than across the closet.
     */
    { id: 'g.toilet1.s', level: 'ground', from: [W, Z_TOILET1_S], to: [X_WET_E, Z_TOILET1_S], thicknessFt: THIN },
    { id: 'g.wet.e', level: 'ground', from: [X_WET_E, N], to: [X_WET_E, Z_CLOSET_S], thicknessFt: THIN },

    // Bed room 1: north wall (closet beyond its west half, hall beyond its
    // east), and east wall (stair core beyond).
    { id: 'g.bed1.n', level: 'ground', from: [W, Z_CLOSET_S], to: [X_BED_E, Z_CLOSET_S] },
    { id: 'g.bed1.e', level: 'ground', from: [X_BED_E, Z_CLOSET_S], to: [X_BED_E, S] },

    /**
     * The stair core's east wall. Its north end is FREE: the core opens to the
     * hall at Z 18, and so does the kitchen beside it. There is no wall
     * between kitchen and dining, and none between living and dining either —
     * the whole east half of the plan is one room.
     */
    { id: 'g.stair.e', level: 'ground', from: [X_STAIR_E, Z_HALL_S], to: [X_STAIR_E, S] },

    // -----------------------------------------------------------------------
    // FIRST FLOOR — the 300 sq ft enclosed block, plus terrace and sit-out.
    // -----------------------------------------------------------------------
    { id: 'f.blk.w', level: 'first', from: [W, Z_T2_N], to: [W, S], thicknessFt: EXT, material: 'exterior' },
    { id: 'f.blk.s', level: 'first', from: [W, S], to: [X_STAIR_E, S], thicknessFt: EXT, material: 'exterior' },
    { id: 'f.t2.n', level: 'first', from: [W, Z_T2_N], to: [X_T2_E, Z_T2_N], thicknessFt: EXT, material: 'exterior' },
    { id: 'f.t2.e', level: 'first', from: [X_T2_E, Z_T2_N], to: [X_T2_E, Z_CLOSET_S], thicknessFt: EXT, material: 'exterior' },
    // Toilet 2 sits north-west of bed room 2, ensuite, exactly where the
    // closet sits below it. The brief called this corner north-EAST; the sheet
    // does not.
    { id: 'f.blk.n.w', level: 'first', from: [W, Z_CLOSET_S], to: [X_T2_E, Z_CLOSET_S] },
    { id: 'f.blk.n.e', level: 'first', from: [X_T2_E, Z_CLOSET_S], to: [X_STAIR_E, Z_CLOSET_S], thicknessFt: EXT, material: 'exterior' },
    { id: 'f.bed2.e', level: 'first', from: [X_BED_E, Z_CLOSET_S], to: [X_BED_E, S] },
    { id: 'f.stair.e', level: 'first', from: [X_STAIR_E, Z_CLOSET_S], to: [X_STAIR_E, S], thicknessFt: EXT, material: 'exterior' },

    /**
     * BATHROOM TILING. Real tiling is a finish applied to a wall, and that is
     * how it is modelled here: a 0.6 in lining a hair inside each toilet's
     * finished faces. It carries no collider — the wall behind it already does
     * — and it is the cheapest honest way to tile a room without splitting
     * four wall runs into eight.
     *
     * Four feet, not seven: the plan tiles a dado and paints white above.
     */
    ...([
      { id: 't1', x0: inW, x1: lo(X_WET_E, THIN), z0: inN, z1: lo(Z_TOILET1_S, THIN), level: 'ground' },
      { id: 't2', x0: inW, x1: lo(X_T2_E, EXT), z0: hi(Z_T2_N, EXT), z1: lo(Z_CLOSET_S), level: 'first' },
    ].flatMap(({ id, x0, x1, z0, z1, level }) => {
      const t = 0.05
      const common = { level, thicknessFt: t, heightFt: 4, material: 'wallBath', noCollide: true }
      return [
        { id: `tile.${id}.n`, from: [x0, z0 + t / 2] as [number, number], to: [x1, z0 + t / 2] as [number, number], ...common },
        { id: `tile.${id}.s`, from: [x0, z1 - t / 2] as [number, number], to: [x1, z1 - t / 2] as [number, number], ...common },
        { id: `tile.${id}.w`, from: [x0 + t / 2, z0] as [number, number], to: [x0 + t / 2, z1] as [number, number], ...common },
        { id: `tile.${id}.e`, from: [x1 - t / 2, z0] as [number, number], to: [x1 - t / 2, z1] as [number, number], ...common },
      ]
    })),

    // THE CHARCOAL BAND at the first-floor slab line.
    /**
     * A shallow string course standing PROUD OF THE OUTSIDE FACE only.
     *
     * Offset outward by half the extra thickness rather than made fatter on
     * the same centreline: a wall is centred on its line, so simply thickening
     * it pushes the band into the room as well, and a charcoal band round the
     * top of a bedroom is not a façade detail, it is a mistake.
     *
     * See `band` in renderers/surfaces.ts for why this is an interpretation
     * rather than a transcription. No collider — it is 3/4 in proud, nine feet
     * up. Delete these lines and it is gone.
     */
    ...(() => {
      const T = EXT + 0.12
      const out = (T - EXT) / 2
      return ([
        ['band.n', [W, N - out], [E, N - out]],
        ['band.s', [W, S + out], [E, S + out]],
        ['band.w', [W - out, N], [W - out, S]],
        ['band.e', [E + out, N], [E + out, S]],
      ] as Array<[string, [number, number], [number, number]]>).map(([id, from, to]) => ({
        id,
        level: 'ground',
        from,
        to,
        thicknessFt: T,
        baseFt: 9.3,
        heightFt: 1.2,
        material: 'band',
        noCollide: true,
      }))
    })(),

    // Terrace parapet, standing on the first-floor slab around every open
    // edge. Where the enclosed block reaches the perimeter, its own wall is
    // the edge and no parapet is needed.
    { id: 'p.n', level: 'first', from: [W, N], to: [E, N], thicknessFt: EXT, heightFt: PARAPET, material: 'parapet' },
    { id: 'p.e', level: 'first', from: [E, N], to: [E, S], thicknessFt: EXT, heightFt: PARAPET, material: 'parapet' },
    { id: 'p.s', level: 'first', from: [X_STAIR_E, S], to: [E, S], thicknessFt: EXT, heightFt: PARAPET, material: 'parapet' },
    { id: 'p.w', level: 'first', from: [W, N], to: [W, Z_T2_N], thicknessFt: EXT, heightFt: PARAPET, material: 'parapet' },
  ],

  // -------------------------------------------------------------------------
  // OPENINGS. offsetFt is measured from each wall's `from` end to the CENTRE.
  // -------------------------------------------------------------------------
  openings: [
    /**
     * THE MAIN DOOR is at the NORTH end of the east wall, hard against the
     * corner — the sheet leaves only a 3 in return beside it, and the porch
     * and paved apron outside are drawn on that same north end. The brief said
     * south; its own parenthetical ("bottom edge, right of center") said
     * north, and the drawing agrees with the parenthetical.
     */
    {
      id: 'o.main',
      wallRef: 'g.e',
      type: 'door',
      offsetFt: 1.95,
      widthFt: 3.4,
      heightFt: 7,
      // The front door: swung by the Enter transition, and by walking up to it
      // from either side. It stays open a good while, because a door that shut
      // itself behind an agent mid-sentence would be worse than one that never
      // moved.
      opens: 'interact',
      hinge: 'end',
      swingTo: 'right',
      swingDeg: 88,
      openRadiusFt: 7,
      autoCloseS: 6,
    },
    // Bed room 1, off the hall.
    { id: 'o.bed1', wallRef: 'g.bed1.e', type: 'door', offsetFt: 1.75, widthFt: 2.75, heightFt: 7, opens: 'proximity', hinge: 'start', swingTo: 'left', openRadiusFt: 4.5, autoCloseS: 3 },
    // Walk-in closet, off bed room 1; toilet 1, off the closet.
    { id: 'o.closet', wallRef: 'g.bed1.n', type: 'door', offsetFt: 1.85, widthFt: 3, heightFt: 7, opens: 'proximity', hinge: 'start', swingTo: 'left', openRadiusFt: 4.5, autoCloseS: 3 },
    { id: 'o.toilet1', wallRef: 'g.toilet1.s', type: 'door', offsetFt: 1.8, widthFt: 3, heightFt: 7, opens: 'proximity', hinge: 'start', swingTo: 'left', openRadiusFt: 4.5, autoCloseS: 3 },

    // --- Ground: windows, six, exactly as drawn ---
    // East, onto the garden and the road: the hall's pair.
    { id: 'o.w.hall.e', wallRef: 'g.e', type: 'window', offsetFt: 7.65, widthFt: 4, heightFt: 5.5, sillFt: 1.5 },
    { id: 'o.w.kitchen.e', wallRef: 'g.e', type: 'window', offsetFt: 17.25, widthFt: 4, heightFt: 4 },
    // North, into the hall.
    { id: 'o.w.hall.n', wallRef: 'g.n', type: 'window', offsetFt: 9.585, widthFt: 2, heightFt: 4 },
    // Bed room 1: south and west.
    { id: 'o.w.bed1.s', wallRef: 'g.s', type: 'window', offsetFt: 10.25, widthFt: 4, heightFt: 4 },
    { id: 'o.w.bed1.w', wallRef: 'g.w', type: 'window', offsetFt: 14.07, widthFt: 2, heightFt: 4 },
    // Toilet 1, high in the west wall.
    { id: 'o.v.toilet1', wallRef: 'g.w', type: 'window', offsetFt: 2.995, widthFt: 2, heightFt: 3, sillFt: 4 },

    // --- First floor ---
    { id: 'o.bed2', wallRef: 'f.bed2.e', type: 'door', offsetFt: 1.75, widthFt: 2.75, heightFt: 7, opens: 'proximity', hinge: 'start', swingTo: 'left', openRadiusFt: 4.5, autoCloseS: 3 },
    { id: 'o.toilet2', wallRef: 'f.blk.n.w', type: 'door', offsetFt: 1.85, widthFt: 3, heightFt: 7, opens: 'proximity', hinge: 'start', swingTo: 'left', openRadiusFt: 4.5, autoCloseS: 3 },
    // Out of the lobby onto the terrace.
    { id: 'o.terrace', wallRef: 'f.stair.e', type: 'door', offsetFt: 1.75, widthFt: 2.75, heightFt: 7, opens: 'proximity', hinge: 'start', swingTo: 'right', openRadiusFt: 4.5, autoCloseS: 3 },
    { id: 'o.w.bed2.w', wallRef: 'f.blk.w', type: 'window', offsetFt: 7.9917, widthFt: 2, heightFt: 4 },
    { id: 'o.w.bed2.s', wallRef: 'f.blk.s', type: 'window', offsetFt: 10.25, widthFt: 4, heightFt: 4 },
    { id: 'o.w.stair.s', wallRef: 'f.blk.s', type: 'window', offsetFt: 15.46, widthFt: 4, heightFt: 4 },
    { id: 'o.w.lobby.n', wallRef: 'f.blk.n.e', type: 'window', offsetFt: 8.3383, widthFt: 2, heightFt: 4 },
    { id: 'o.v.toilet2', wallRef: 'f.blk.w', type: 'window', offsetFt: 2.9167, widthFt: 2, heightFt: 3, sillFt: 4 },
  ],

  // -------------------------------------------------------------------------
  // SLABS. A floor's top face sits at its level, so its underside IS the
  // ceiling below and no second slab is needed there.
  // -------------------------------------------------------------------------
  floors: [
    /**
     * FLOORING IS PER ROOM, and the slabs tile the footprint as
     * non-overlapping rectangles rather than one big slab with patches laid
     * over it. Two slabs sharing a plane is the z-fight validateArchitecture
     * exists to catch, so the honest way to get a wooden bedroom floor next to
     * a tiled hall is to cut the slab, not to stack it.
     */
    { id: 'slab.g.toilet1', level: 'ground', polygon: [[3, 2.5], [X_WET_E, 2.5], [X_WET_E, Z_TOILET1_S], [3, Z_TOILET1_S]], material: 'floorBath' },
    { id: 'slab.g.closet', level: 'ground', polygon: [[3, Z_TOILET1_S], [X_WET_E, Z_TOILET1_S], [X_WET_E, Z_CLOSET_S], [3, Z_CLOSET_S]], material: 'floorTile' },
    { id: 'slab.g.bed1', level: 'ground', polygon: [[3, Z_CLOSET_S], [X_BED_E, Z_CLOSET_S], [X_BED_E, 27.5], [3, 27.5]], material: 'floorWood' },
    // The hall, in two pieces: the leg that wraps west past the wet block, and
    // the body that runs the length of the front.
    { id: 'slab.g.hall.w', level: 'ground', polygon: [[X_WET_E, 2.5], [X_BED_E, 2.5], [X_BED_E, Z_CLOSET_S], [X_WET_E, Z_CLOSET_S]], material: 'floorTile' },
    { id: 'slab.g.hall.e', level: 'ground', polygon: [[X_BED_E, 2.5], [31, 2.5], [31, Z_HALL_S], [X_BED_E, Z_HALL_S]], material: 'floorTile' },
    // Plain grey screed under the stair, which is where the storage cupboards
    // stand. The plan does not tile a cupboard.
    { id: 'slab.g.stair', level: 'ground', polygon: [[X_BED_E, Z_HALL_S], [X_STAIR_E, Z_HALL_S], [X_STAIR_E, 27.5], [X_BED_E, 27.5]], material: 'screed' },
    { id: 'slab.g.kitchen', level: 'ground', polygon: [[X_STAIR_E, Z_HALL_S], [31, Z_HALL_S], [31, 27.5], [X_STAIR_E, 27.5]], material: 'floorTile' },
    /**
     * The porch: two feet of covered landing outside the main door, at floor
     * level, with three risers down to the apron. The apron and the path to
     * the road are site, not building, and live in renderers/site.tsx.
     */
    { id: 'slab.g.porch', level: 'ground', polygon: [[31, 2.5], [33, 2.5], [33, 8.4], [31, 8.4]], material: 'terrace' },

    /**
     * FIRST FLOOR. Every piece carries a soffit, which is the ground floor's
     * ceiling — that is what makes "no sky from inside the ground floor" true
     * rather than hoped for.
     *
     * The one hole is the STAIRWELL: no slab over X 15.75..22.25 south of
     * Z 20.25, because the return flight and the half landing are up there and
     * a slab across them would be a ceiling at head height. The roof over the
     * enclosed block still closes it, so the well is a double-height space and
     * not a hole to the sky.
     */
    { id: 'slab.f.terrace.n', level: 'first', soffitMaterial: 'ceiling', polygon: [[3, 2.5], [31, 2.5], [31, Z_T2_N], [3, Z_T2_N]], material: 'terrace' },
    { id: 'slab.f.toilet2', level: 'first', soffitMaterial: 'ceiling', polygon: [[3, Z_T2_N], [X_T2_E, Z_T2_N], [X_T2_E, Z_CLOSET_S], [3, Z_CLOSET_S]], material: 'floorBath' },
    { id: 'slab.f.terrace.m', level: 'first', soffitMaterial: 'ceiling', polygon: [[X_T2_E, Z_T2_N], [31, Z_T2_N], [31, Z_CLOSET_S], [X_T2_E, Z_CLOSET_S]], material: 'terrace' },
    { id: 'slab.f.bed2', level: 'first', soffitMaterial: 'ceiling', polygon: [[3, Z_CLOSET_S], [X_BED_E, Z_CLOSET_S], [X_BED_E, 27.5], [3, 27.5]], material: 'floorWood' },
    { id: 'slab.f.lobby', level: 'first', soffitMaterial: 'ceiling', polygon: [[X_BED_E, Z_CLOSET_S], [X_STAIR_E, Z_CLOSET_S], [X_STAIR_E, Z_HALL_S], [X_BED_E, Z_HALL_S]], material: 'floorTile' },
    /**
     * The step-off at the head of the stair. It has to reach the point the
     * return flight actually arrives at — Z 21.0 — with enough floor beyond
     * for a person to stand on rather than teeter over the void, so it runs to
     * 21.5. The top tread pokes 3/4 in into the slab's own thickness there,
     * which is inside the floor build-up and cannot be seen from either side.
     */
    { id: 'slab.f.arrival', level: 'first', soffitMaterial: 'ceiling', polygon: [[X_BED_E, Z_HALL_S], [X_STAIR_E, Z_HALL_S], [X_STAIR_E, 21.5], [X_BED_E, 21.5]], material: 'floorTile' },
    { id: 'slab.f.terrace.e', level: 'first', soffitMaterial: 'ceiling', polygon: [[X_STAIR_E, Z_CLOSET_S], [31, Z_CLOSET_S], [31, Z_HALL_S], [X_STAIR_E, Z_HALL_S]], material: 'terrace' },
    { id: 'slab.f.sitout', level: 'first', soffitMaterial: 'ceiling', polygon: [[X_STAIR_E, Z_HALL_S], [31, Z_HALL_S], [31, 27.5], [X_STAIR_E, 27.5]], material: 'terrace' },
  ],

  ceilings: [
    {
      /**
       * Flat RCC roof over the enclosed first-floor block only: bed room 2,
       * toilet 2, the lobby and the stairwell. The terrace and the sit-out
       * have no roof, which is what makes them a terrace and a sit-out. The
       * sit-out's pergola is a screen, not a slab, and arrives with the rest
       * of the joinery.
       */
      id: 'roof.first',
      level: 'first',
      soffitMaterial: 'ceiling',
      polygon: [
        [3, Z_T2_N],
        [X_T2_E, Z_T2_N],
        [X_T2_E, Z_CLOSET_S],
        [X_STAIR_E, Z_CLOSET_S],
        [X_STAIR_E, 27.5],
        [3, 27.5],
      ],
      material: 'exterior',
    },
  ],

  // -------------------------------------------------------------------------
  // STAIR. A dog-leg in a 6 ft by 9 ft core between bed room 1 and the
  // kitchen: up the west half heading south, half landing at the south wall,
  // back up the east half heading north.
  //
  // THE BRIEF ASKED FOR A STRAIGHT FLIGHT AND IT DOES NOT FIT. A straight run
  // of 18 risers at a 9 in going needs 12 ft 9 of clear length; the core is
  // 9 ft. The sheet's own drawing — treads across Z 18..24, a blank landing
  // Z 24..27, a stringer down the middle at X 19 — is a dog-leg, and it closes
  // exactly on a 10 ft 6 storey: nine risers of 7 in per flight.
  //
  // It closes on the drawn numbers exactly: eight goings of 9 in is 6 ft, plus
  // a 3 ft half landing, is the 9 ft core. Phase 1 shipped a 2 ft 3 landing to
  // absorb an off-by-one in the builder (it emitted one tread per riser rather
  // than n-1); Phase 2 fixed the builder, because a 2 ft 3 landing is 3 in
  // wider than the walker and the walker got wedged and ejected through the
  // south wall.
  // -------------------------------------------------------------------------
  stairs: [
    {
      id: 'stair.main',
      from: [(X_BED_E + EXT / 2 + 3 / 2), Z_HALL_S], // centre of the west flight
      direction: 'south',
      widthFt: 3,
      levelFrom: 'ground',
      levelTo: 'first',
      shape: 'dogleg',
      turn: 'left',
      landingDepthFt: 3,
      material: 'stair',
    },
  ],

  // -------------------------------------------------------------------------
  // ROOMS. Polygons on the finished faces; dimsFt is what the plan says.
  //
  // These sum to 627 sq ft of carpet on the ground floor. The sheet's 700 is
  // the BUILT-UP area, 28 x 25, and the difference is the walls.
  // -------------------------------------------------------------------------
  rooms: [
    {
      id: 'toilet1',
      nameKey: 'mod.villa.room.toilet1',
      level: 'ground',
      dimsFt: [8, 5.1667],
      polygon: [
        [inW, inN],
        [lo(X_WET_E, THIN), inN],
        [lo(X_WET_E, THIN), lo(Z_TOILET1_S, THIN)],
        [inW, lo(Z_TOILET1_S, THIN)],
      ],
    },
    {
      id: 'closet',
      nameKey: 'mod.villa.room.closet',
      level: 'ground',
      dimsFt: [8, 6],
      polygon: [
        [inW, hi(Z_TOILET1_S, THIN)],
        [lo(X_WET_E, THIN), hi(Z_TOILET1_S, THIN)],
        [lo(X_WET_E, THIN), lo(Z_CLOSET_S)],
        [inW, lo(Z_CLOSET_S)],
      ],
    },
    {
      id: 'bed1',
      nameKey: 'mod.villa.room.bed1',
      level: 'ground',
      dimsFt: [12, 12],
      polygon: [[inW, hi(Z_CLOSET_S)], [lo(X_BED_E), hi(Z_CLOSET_S)], [lo(X_BED_E), inS], [inW, inS]],
    },
    {
      /**
       * ONE ROOM, not two. There is no wall between living and dining and none
       * between dining and kitchen; the plan labels zones inside a single
       * L-shaped hall, 15 ft by 18 ft 8 over its bounding box, and the L is
       * the leg that wraps west past the wet block.
       */
      id: 'hall',
      nameKey: 'mod.villa.room.hall',
      level: 'ground',
      dimsFt: [18.6667, 15],
      polygon: [
        [hi(X_WET_E, THIN), inN],
        [inE, inN],
        [inE, Z_HALL_S],
        [hi(X_BED_E), Z_HALL_S],
        [hi(X_BED_E), lo(Z_CLOSET_S)],
        [hi(X_WET_E, THIN), lo(Z_CLOSET_S)],
      ],
    },
    {
      id: 'kitchen',
      nameKey: 'mod.villa.room.kitchen',
      level: 'ground',
      dimsFt: [8, 9],
      polygon: [[hi(X_STAIR_E), Z_HALL_S], [inE, Z_HALL_S], [inE, inS], [hi(X_STAIR_E), inS]],
    },
    {
      id: 'stairhall',
      nameKey: 'mod.villa.room.stairhall',
      level: 'ground',
      polygon: [[hi(X_BED_E), Z_HALL_S], [lo(X_STAIR_E), Z_HALL_S], [lo(X_STAIR_E), inS], [hi(X_BED_E), inS]],
    },

    // --- First floor ---
    {
      id: 'bed2',
      nameKey: 'mod.villa.room.bed2',
      level: 'first',
      dimsFt: [12, 12],
      polygon: [[inW, hi(Z_CLOSET_S)], [lo(X_BED_E), hi(Z_CLOSET_S)], [lo(X_BED_E), inS], [inW, inS]],
    },
    {
      id: 'toilet2',
      nameKey: 'mod.villa.room.toilet2',
      level: 'first',
      dimsFt: [7, 5.5],
      polygon: [
        [inW, hi(Z_T2_N, EXT)],
        [lo(X_T2_E, EXT), hi(Z_T2_N, EXT)],
        [lo(X_T2_E, EXT), lo(Z_CLOSET_S)],
        [inW, lo(Z_CLOSET_S)],
      ],
    },
    {
      id: 'lobby',
      nameKey: 'mod.villa.room.lobby',
      level: 'first',
      polygon: [
        [hi(X_BED_E), hi(Z_CLOSET_S)],
        [lo(X_STAIR_E, EXT), hi(Z_CLOSET_S)],
        [lo(X_STAIR_E, EXT), Z_HALL_S],
        [hi(X_BED_E), Z_HALL_S],
      ],
    },
    {
      id: 'sitout',
      nameKey: 'mod.villa.room.sitout',
      level: 'first',
      polygon: [
        [hi(X_STAIR_E, EXT), Z_HALL_S],
        [inE, Z_HALL_S],
        [inE, inS],
        [hi(X_STAIR_E, EXT), inS],
      ],
    },
    {
      id: 'terrace',
      nameKey: 'mod.villa.room.terrace',
      level: 'first',
      polygon: [
        [inW, inN],
        [inE, inN],
        [inE, Z_HALL_S],
        [hi(X_STAIR_E, EXT), Z_HALL_S],
        [hi(X_STAIR_E, EXT), hi(Z_CLOSET_S, EXT)],
        [hi(X_T2_E, EXT), hi(Z_CLOSET_S, EXT)],
        [hi(X_T2_E, EXT), lo(Z_T2_N, EXT)],
        [inW, lo(Z_T2_N, EXT)],
      ],
    },
  ],

  /**
   * NO `materials` HERE. They import JPEGs, and this file has to stay
   * importable by plain Node — `scripts/plan-render.mjs` reads it with no
   * bundler to resolve an asset path. The table is attached in index.ts,
   * exactly the way scene.renderers are, and for the same reason.
   */
}
