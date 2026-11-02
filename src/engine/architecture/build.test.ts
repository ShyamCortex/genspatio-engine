/**
 * The ArchitectureBuilder, held to what a building has to be true about.
 *
 * Two halves: small hand-made fixtures that pin one behaviour each, and the
 * villa's real layout, which is where the interesting failures live.
 */

import { describe, expect, it } from 'vitest'
import type { ArchitectureConfig } from '../types/architecture'
import {
  FT,
  buildArchitecture,
  decomposeToRects,
  pointInPolygon,
  polygonAreaFt,
  roomAtPosition,
  validateArchitecture,
} from './build'
import { VILLA_ARCHITECTURE } from '../../modules/villa-30x40-east/config/architecture'

/** One 10 ft wall on one 10 ft storey — the smallest useful building. */
const oneWall = (over: Partial<ArchitectureConfig> = {}): ArchitectureConfig => ({
  levels: [{ id: 'g', levelFt: 0, heightFt: 10 }],
  walls: [{ id: 'w', level: 'g', from: [0, 0], to: [10, 0], thicknessFt: 0.5 }],
  openings: [],
  floors: [],
  ...over,
})

describe('plan geometry', () => {
  it('measures a rectangle and finds its inside', () => {
    const square: Array<[number, number]> = [[0, 0], [10, 0], [10, 4], [0, 4]]
    expect(polygonAreaFt(square)).toBeCloseTo(40)
    expect(pointInPolygon([5, 2], square)).toBe(true)
    expect(pointInPolygon([11, 2], square)).toBe(false)
  })

  it('measures an L the same either way round the loop', () => {
    const el: Array<[number, number]> = [[0, 0], [10, 0], [10, 4], [4, 4], [4, 10], [0, 10]]
    expect(polygonAreaFt(el)).toBeCloseTo(40 + 24)
    expect(polygonAreaFt([...el].reverse())).toBeCloseTo(64)
    expect(pointInPolygon([7, 7], el)).toBe(false)
  })

  it('decomposes an L into rectangles that do not overlap', () => {
    const el: Array<[number, number]> = [[0, 0], [10, 0], [10, 4], [4, 4], [4, 10], [0, 10]]
    const rects = decomposeToRects(el)
    expect(rects.length).toBeGreaterThan(1)
    const area = rects.reduce((s, r) => s + (r.maxX - r.minX) * (r.maxZ - r.minZ), 0)
    expect(area).toBeCloseTo(64)
    // Overlapping slab rectangles at one Y is exactly the z-fight we are here
    // to avoid, so the decomposition itself must not create any.
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i]
        const b = rects[j]
        const overlap =
          Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX) > 1e-9 &&
          Math.min(a.maxZ, b.maxZ) - Math.max(a.minZ, b.minZ) > 1e-9
        expect(overlap, `rect ${i} overlaps rect ${j}`).toBe(false)
      }
    }
  })

  it('keeps a plain rectangle as one box', () => {
    expect(decomposeToRects([[0, 0], [10, 0], [10, 4], [0, 4]])).toHaveLength(1)
  })
})

describe('walls and openings', () => {
  it('emits one panel for a wall with no openings, in metres', () => {
    const built = buildArchitecture(oneWall())
    expect(built.panels).toHaveLength(1)
    const p = built.panels[0]
    expect(p.size[0]).toBeCloseTo(10 * FT)
    expect(p.size[1]).toBeCloseTo(10 * FT)
    expect(p.size[2]).toBeCloseTo(0.5 * FT)
    expect(p.position[0]).toBeCloseTo(5 * FT)
    expect(p.position[1]).toBeCloseTo(5 * FT)
  })

  it('splits a wall around a door instead of cutting it', () => {
    const built = buildArchitecture(
      oneWall({
        openings: [
          { id: 'd', wallRef: 'w', type: 'door', offsetFt: 5, widthFt: 3, heightFt: 7 },
        ],
      }),
    )
    const kinds = built.panels.map((p) => p.kind)
    expect(kinds).toContain('pier')
    expect(kinds).toContain('lintel')
    // A door reaches the floor, so there is no wall under it.
    expect(kinds).not.toContain('sill')
    expect(kinds).toContain('doorLeaf')

    const piers = built.panels.filter((p) => p.kind === 'pier')
    expect(piers).toHaveLength(2)
    // 10 ft of wall minus a 3 ft hole is 7 ft of pier, wherever it is split.
    const pierLength = piers.reduce((s, p) => s + p.size[0], 0)
    expect(pierLength).toBeCloseTo(7 * FT)
  })

  it('puts wall under a window sill and glass in the hole', () => {
    const built = buildArchitecture(
      oneWall({
        openings: [
          { id: 'v', wallRef: 'w', type: 'window', offsetFt: 5, widthFt: 4, heightFt: 4, sillFt: 3 },
        ],
      }),
    )
    const sill = built.panels.find((p) => p.kind === 'sill')
    expect(sill).toBeDefined()
    expect(sill!.size[1]).toBeCloseTo(3 * FT)
    const glass = built.panels.find((p) => p.kind === 'glass')
    expect(glass).toBeDefined()
    expect(glass!.material).toBe('glass')
  })

  it('leaves a passage with no leaf and no glass', () => {
    const built = buildArchitecture(
      oneWall({
        openings: [
          { id: 'p', wallRef: 'w', type: 'passage', offsetFt: 5, widthFt: 4, heightFt: 7 },
        ],
      }),
    )
    expect(built.panels.some((p) => p.kind === 'doorLeaf' || p.kind === 'glass')).toBe(false)
  })
})

describe('colliders', () => {
  it('leaves a gap where a door is, so a doorway can be walked through', () => {
    const built = buildArchitecture(
      oneWall({
        openings: [
          { id: 'd', wallRef: 'w', type: 'door', offsetFt: 5, widthFt: 3, heightFt: 7 },
        ],
      }),
    )
    expect(built.colliders).toHaveLength(2)
    // Mid-doorway is inside no collider.
    const inGap = built.colliders.some(
      (c) => 5 * FT > c.min[0] && 5 * FT < c.max[0] && 0 > c.min[2] && 0 < c.max[2],
    )
    expect(inGap).toBe(false)
  })

  it('keeps a window solid full height, so nobody drifts out of one', () => {
    const built = buildArchitecture(
      oneWall({
        openings: [
          { id: 'v', wallRef: 'w', type: 'window', offsetFt: 5, widthFt: 4, heightFt: 4, sillFt: 3 },
        ],
      }),
    )
    expect(built.colliders).toHaveLength(1)
    const c = built.colliders[0]
    expect(c.max[0] - c.min[0]).toBeCloseTo(10 * FT)
    expect(c.max[1] - c.min[1]).toBeCloseTo(10 * FT)
  })

  it('honours noCollide', () => {
    const config = oneWall()
    config.walls[0].noCollide = true
    expect(buildArchitecture(config).colliders).toHaveLength(0)
  })
})

describe('slabs', () => {
  it('hangs a floor below its level, so the storey under it gets a ceiling', () => {
    const built = buildArchitecture(
      oneWall({
        levels: [
          { id: 'g', levelFt: 0, heightFt: 10 },
          { id: 'f', levelFt: 10, heightFt: 10 },
        ],
        floors: [
          { id: 's', level: 'f', polygon: [[0, 0], [10, 0], [10, 10], [0, 10]], thicknessFt: 0.5 },
        ],
      }),
    )
    const slab = built.panels.find((p) => p.kind === 'slab')!
    // Top face at exactly 10 ft: the floor you stand on upstairs.
    expect(slab.position[1] + slab.size[1] / 2).toBeCloseTo(10 * FT)
  })
})

describe('stairs', () => {
  const stairConfig: ArchitectureConfig = {
    levels: [
      { id: 'g', levelFt: 0, heightFt: 10 },
      { id: 'f', levelFt: 10, heightFt: 10 },
    ],
    walls: [],
    openings: [],
    floors: [],
    stairs: [
      {
        id: 's',
        from: [0, 0],
        direction: 'south',
        widthFt: 3.5,
        levelFrom: 'g',
        levelTo: 'f',
        shape: 'dogleg',
        goingFt: 0.667,
      },
    ],
  }

  it('derives the riser from the storey so the flight lands on the floor', () => {
    const stair = buildArchitecture(stairConfig).stairs[0]
    expect(stair.rise).toBeCloseTo(10 * FT)
    expect(stair.riser * stair.steps).toBeCloseTo(10 * FT)
    // The last segment must arrive at the upper level, not near it.
    const last = stair.segments[stair.segments.length - 1]
    expect(last.to[1]).toBeCloseTo(10 * FT)
  })

  it('turns back on itself for a dogleg, with a level half landing', () => {
    const stair = buildArchitecture(stairConfig).stairs[0]
    expect(stair.segments).toHaveLength(3)
    expect(stair.segments[1].landing).toBe(true)
    expect(stair.segments[1].from[1]).toBeCloseTo(stair.segments[1].to[1])
    // The two flights travel in opposite directions along Z.
    const a = stair.segments[0].to[2] - stair.segments[0].from[2]
    const b = stair.segments[2].to[2] - stair.segments[2].from[2]
    expect(Math.sign(a)).toBe(-Math.sign(b))
  })

  it('is climbable: the steps themselves pitch under 42 degrees', () => {
    /**
     * RISER OVER GOING, which is the stair's pitch and the number a building
     * code is about. NOT the slope of the travel segment: a flight of n risers
     * covers n-1 goings, so the line from the bottom nosing to the landing is
     * always a little steeper than the steps under it, and measuring that
     * would condemn a stair that is perfectly comfortable to walk.
     */
    const stair = buildArchitecture(stairConfig).stairs[0]
    const pitch = (Math.atan2(stair.riser, stair.going) * 180) / Math.PI
    expect(pitch, `steps pitch at ${pitch.toFixed(1)}°`).toBeLessThan(42)
  })

  it('spans one going fewer than it has risers', () => {
    // The surface at the top of the last riser is the landing, not a tread of
    // this flight. Emitting it anyway is what used to push the landing 9 in
    // past the wall the stair stands against.
    const built = buildArchitecture(stairConfig)
    const stair = built.stairs[0]
    const treads = built.panels.filter((p) => p.kind === 'tread' && p.id.includes('.f1.'))
    const risers = built.panels.filter((p) => p.kind === 'riser' && p.id.includes('.f1.'))
    expect(treads.length).toBe(risers.length - 1)
    const run = Math.hypot(
      stair.segments[0].to[0] - stair.segments[0].from[0],
      stair.segments[0].to[2] - stair.segments[0].from[2],
    )
    expect(run).toBeCloseTo(risers.length - 1 === 0 ? 0 : (risers.length - 1) * stair.going, 6)
  })
})

describe('validation', () => {
  it('accepts a sound building', () => {
    expect(validateArchitecture(oneWall())).toEqual([])
    expect(validateArchitecture(undefined)).toEqual([])
  })

  it('catches an opening that runs off the end of its wall', () => {
    const issues = validateArchitecture(
      oneWall({
        openings: [{ id: 'd', wallRef: 'w', type: 'door', offsetFt: 9.5, widthFt: 3, heightFt: 7 }],
      }),
    )
    expect(issues.join(' ')).toMatch(/runs off wall/)
  })

  it('catches a door narrower than the minimum', () => {
    const issues = validateArchitecture(
      oneWall({
        openings: [{ id: 'd', wallRef: 'w', type: 'door', offsetFt: 5, widthFt: 2, heightFt: 7 }],
      }),
    )
    expect(issues.join(' ')).toMatch(/under the 2.5 ft minimum/)
  })

  it('catches two openings overlapping on one wall', () => {
    const issues = validateArchitecture(
      oneWall({
        openings: [
          { id: 'a', wallRef: 'w', type: 'window', offsetFt: 4, widthFt: 4, heightFt: 4 },
          { id: 'b', wallRef: 'w', type: 'window', offsetFt: 6, widthFt: 4, heightFt: 4 },
        ],
      }),
    )
    expect(issues.join(' ')).toMatch(/overlap on wall/)
  })

  it('catches two slabs sharing a plane over the same ground', () => {
    const square: Array<[number, number]> = [[0, 0], [10, 0], [10, 10], [0, 10]]
    const issues = validateArchitecture(
      oneWall({
        floors: [
          { id: 'a', level: 'g', polygon: square },
          { id: 'b', level: 'g', polygon: square },
        ],
      }),
    )
    expect(issues.join(' ')).toMatch(/z-fighting/)
  })

  it('catches a room whose stated size disagrees with its polygon', () => {
    const issues = validateArchitecture(
      oneWall({
        rooms: [
          {
            id: 'r',
            nameKey: 'k',
            level: 'g',
            dimsFt: [12, 12],
            polygon: [[0, 0], [8, 0], [8, 8], [0, 8]],
          },
        ],
      }),
    )
    expect(issues.join(' ')).toMatch(/but its polygon is/)
  })
})

// ---------------------------------------------------------------------------

describe('the villa, as built', () => {
  const built = buildArchitecture(VILLA_ARCHITECTURE)

  it('has no validation issues at all', () => {
    expect(validateArchitecture(VILLA_ARCHITECTURE)).toEqual([])
  })

  it('builds both storeys', () => {
    expect(new Set(built.panels.map((p) => p.level))).toEqual(new Set(['ground', 'first']))
    expect(built.rooms.filter((r) => r.level === 'ground').length).toBeGreaterThanOrEqual(6)
    expect(built.rooms.filter((r) => r.level === 'first').length).toBeGreaterThanOrEqual(5)
  })

  it('holds every briefed room dimension', () => {
    const dims = Object.fromEntries(built.rooms.map((r) => [r.id, r.dimsFt]))
    // Every pair is [east-west, north-south], read straight off the sheet.
    expect(dims.bed1).toEqual([12, 12])
    expect(dims.bed2).toEqual([12, 12])
    expect(dims.closet).toEqual([8, 6])
    expect(dims.toilet1).toEqual([8, 5.1667])
    expect(dims.toilet2).toEqual([7, 5.5])
    expect(dims.kitchen).toEqual([8, 9])
    // Living and dining are one L-shaped hall; 15 x 18'8" is its bounding box.
    expect(dims.hall).toEqual([18.6667, 15])
  })

  it('draws each of those rooms at the size it claims', () => {
    for (const room of built.rooms) {
      if (!room.dimsFt) continue
      const nominal = room.dimsFt[0] * room.dimsFt[1]
      expect(
        Math.abs(room.areaSqFt - nominal),
        `${room.id}: ${room.areaSqFt.toFixed(1)} sq ft drawn vs ${nominal.toFixed(1)} claimed`,
      ).toBeLessThan(Math.max(6, nominal * 0.08))
    }
  })

  it('gives every door at least 2 ft 6 in', () => {
    for (const o of VILLA_ARCHITECTURE.openings) {
      if (o.type === 'window') continue
      expect(o.widthFt, `${o.id} is ${o.widthFt} ft`).toBeGreaterThanOrEqual(2.5)
    }
  })

  it('faces east: the front wall carries the main door and the hall window', () => {
    const front = VILLA_ARCHITECTURE.openings.filter((o) => o.wallRef === 'g.e')
    expect(front.map((o) => o.id)).toContain('o.main')
    const hall = front.find((o) => o.id === 'o.w.hall.e')!
    // The money view: the sheet draws it 4 ft wide, and it is the one opening
    // in the house that starts at sill 1 ft 6 rather than 3 ft.
    expect(hall.sillFt).toBe(1.5)
    expect(hall.widthFt * hall.heightFt).toBeGreaterThan(20)
  })

  it('puts the main door at the north end of the front wall, by the porch', () => {
    const main = VILLA_ARCHITECTURE.openings.find((o) => o.id === 'o.main')!
    // g.e runs north to south from Z 2.75, so a small offset is the north end.
    // The porch and the paved apron outside are drawn on that same end.
    expect(main.offsetFt).toBeLessThan(4)
  })

  it('runs a climbable stair from the ground floor to the first', () => {
    expect(built.stairs).toHaveLength(1)
    const stair = built.stairs[0]
    expect(stair.levelFrom).toBe('ground')
    expect(stair.levelTo).toBe('first')
    expect(stair.segments[0].from[1]).toBeCloseTo(0)
    expect(stair.segments[stair.segments.length - 1].to[1]).toBeCloseTo(10.5 * FT)
    for (const s of stair.segments) {
      if (s.landing) continue
      const run = Math.hypot(s.to[0] - s.from[0], s.to[2] - s.from[2])
      expect((Math.atan2(s.to[1] - s.from[1], run) * 180) / Math.PI).toBeLessThan(42)
    }
  })

  it('fits inside the plot it was drawn on', () => {
    // 40 ft x 30 ft, in metres, with a little slack for wall half-thicknesses.
    expect(built.bounds.min[0]).toBeGreaterThan(-0.1)
    expect(built.bounds.min[2]).toBeGreaterThan(-0.6)
    expect(built.bounds.max[0]).toBeLessThan(40 * FT + 0.6)
    expect(built.bounds.max[2]).toBeLessThan(30 * FT + 0.6)
  })

  it('answers which room a point is in, on the right storey', () => {
    const inRoom = (x: number, y: number, z: number) =>
      roomAtPosition(built.rooms, [x * FT, y * FT, z * FT])?.id

    expect(inRoom(9, 1, 21)).toBe('bed1')
    expect(inRoom(7, 1, 11)).toBe('closet')
    expect(inRoom(7, 1, 5)).toBe('toilet1')
    expect(inRoom(20, 1, 8)).toBe('hall')
    expect(inRoom(26, 1, 22)).toBe('kitchen')
    expect(inRoom(9, 11, 21)).toBe('bed2')
    // Standing on the terrace at exactly the first-floor level is the case
    // that used to answer 'hall' — the room whose CEILING that is.
    expect(inRoom(20, 10.5, 8)).toBe('terrace')
    expect(inRoom(20, 12, 8)).toBe('terrace')
    // A foot below is still the hall, which is the point.
    expect(inRoom(20, 9.5, 8)).toBe('hall')
    // Off the plot entirely.
    expect(inRoom(38, 1, 15)).toBeUndefined()
  })

  it('is the built-up area the sheet prints: 700 down, 300 up', () => {
    /**
     * THE PLAN'S OWN NUMBERS, and they are BUILT-UP areas, not carpet.
     * No sum of room areas can reach 700 — the walls take the difference, and
     * the ground floor carpets at about 625. So the gate is the footprint.
     *
     * Ground: the floor slabs tile the envelope without overlapping (which
     * validateArchitecture proves separately), so their areas add up to it.
     * The porch is outside the envelope and is not built-up area.
     */
    const ground = (VILLA_ARCHITECTURE.floors ?? [])
      .filter((f) => f.level === 'ground' && f.id !== 'slab.g.porch')
      .reduce((sum, f) => sum + polygonAreaFt(f.polygon), 0)
    expect(ground).toBeCloseTo(700, 1)

    // First: the enclosed block only. Its roof is drawn over exactly that
    // outline, so the roof is the measurement. Terrace and sit-out are open
    // to the sky and do not count, which is why 300 and not 700.
    const enclosed = polygonAreaFt(VILLA_ARCHITECTURE.ceilings![0].polygon)
    expect(Math.abs(enclosed - 300)).toBeLessThan(300 * 0.05)
  })

  it('draws the whole house in one call per material', () => {
    const materials = new Set(built.panels.map((p) => p.material))
    // Two storeys, 200-odd panels, and the layer merges each material's
    // geometry into a single mesh — so this number IS the building's draw
    // calls. The ceiling guards against material sprawl, not against the
    // budget; the budget itself is checked in the module contract with a
    // fully furnished house.
    expect(materials.size).toBeLessThanOrEqual(20)
    expect(built.panels.length).toBeGreaterThan(100)
  })
})
