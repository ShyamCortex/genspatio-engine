/**
 * Placement: the snapping, and the validator that stops furniture being
 * authored into a wall.
 */

import { describe, expect, it } from 'vitest'
import type { AnchorDef, ModuleConfig, VariantDef } from '../types/module'
import { FT } from '../architecture/build'
import { anchorsInRoom, placedTransform, validatePlacement } from './placement'
import villaModule from '../../modules/villa-30x40-east'

const variant = (over: Partial<VariantDef> = {}): VariantDef => ({
  id: 'v',
  labelKey: 'k',
  model: 'sofa',
  dimsFt: [6, 3, 2.5],
  ...over,
})

const anchor = (over: Partial<AnchorDef> = {}): AnchorDef => ({
  id: 'a',
  roomRef: 'hall',
  type: 'floor',
  position: [10, 20],
  category: 'sofa',
  categoryKey: 'k',
  variants: [variant()],
  ...over,
})

describe('placedTransform', () => {
  it('stands a floor piece ON the slab, not through it', () => {
    const t = placedTransform(anchor(), variant({ dimsFt: [6, 3, 2.5] }), 0)
    // dimsFt is [w, d, h]; the emitted size is [w, h, d] in metres.
    expect(t.size[0]).toBeCloseTo(6 * FT)
    expect(t.size[1]).toBeCloseTo(2.5 * FT)
    expect(t.size[2]).toBeCloseTo(3 * FT)
    // Its base is exactly on the floor.
    expect(t.position[1] - t.size[1] / 2).toBeCloseTo(0)
  })

  it('puts a floor piece on the upper storey when that is where its room is', () => {
    const t = placedTransform(anchor(), variant(), 10 * FT)
    expect(t.position[1] - t.size[1] / 2).toBeCloseTo(10 * FT)
  })

  it('hangs a wall piece by its BASE, at the height a fitter would measure', () => {
    const t = placedTransform(
      anchor({ type: 'wall', heightFt: 4 }),
      variant({ dimsFt: [4, 0.3, 2.3] }),
      0,
    )
    expect(t.position[1] - t.size[1] / 2).toBeCloseTo(4 * FT)
  })

  it('turns the piece to face where the anchor says', () => {
    // +Z is south and rotationY 0 faces +Z, so east is a quarter turn.
    expect(placedTransform(anchor({ facing: 'south' }), variant(), 0).rotationY).toBeCloseTo(0)
    expect(placedTransform(anchor({ facing: 'east' }), variant(), 0).rotationY).toBeCloseTo(Math.PI / 2)
    expect(placedTransform(anchor({ facing: 'north' }), variant(), 0).rotationY).toBeCloseTo(Math.PI)
    expect(placedTransform(anchor({ facing: 'west' }), variant(), 0).rotationY).toBeCloseTo(-Math.PI / 2)
  })

  it('lands on the anchor in plan, converted to metres', () => {
    const t = placedTransform(anchor({ position: [22, 17] }), variant(), 0)
    expect(t.position[0]).toBeCloseTo(22 * FT)
    expect(t.position[2]).toBeCloseTo(17 * FT)
  })
})

describe('validatePlacement', () => {
  const withAnchors = (anchors: AnchorDef[]): ModuleConfig =>
    ({
      ...villaModule,
      placement: { anchors, renderers: villaModule.placement!.renderers },
    }) as ModuleConfig

  it('accepts the villa as authored', () => {
    expect(validatePlacement(villaModule)).toEqual([])
  })

  it('is nothing at all for a module with no placement', () => {
    expect(validatePlacement({ ...villaModule, placement: undefined } as ModuleConfig)).toEqual([])
  })

  it('catches an anchor in a room that does not exist', () => {
    const issues = validatePlacement(withAnchors([anchor({ roomRef: 'ballroom' })]))
    expect(issues.join(' ')).toMatch(/unknown room "ballroom"/)
  })

  it('catches an anchor standing outside the room it claims', () => {
    // Well outside the hall, and outside the plot entirely.
    const issues = validatePlacement(withAnchors([anchor({ position: [80, 80] })]))
    expect(issues.join(' ')).toMatch(/outside room hall/)
  })

  it('catches a wall anchor that does not say how high it hangs', () => {
    const issues = validatePlacement(
      withAnchors([anchor({ type: 'wall', position: [25, 8], heightFt: undefined })]),
    )
    expect(issues.join(' ')).toMatch(/does not say how high it hangs/)
  })

  it('catches a variant naming a renderer that does not exist', () => {
    const issues = validatePlacement(
      withAnchors([anchor({ position: [25, 8], variants: [variant({ model: 'hovercraft' })] })]),
    )
    expect(issues.join(' ')).toMatch(/does not exist/)
  })

  it('accepts a .glb url without a renderer, because the loader owns that', () => {
    const issues = validatePlacement(
      withAnchors([
        anchor({ position: [25, 8], variants: [variant({ model: 'assets/villa/sofa.glb' })] }),
      ]),
    )
    expect(issues).toEqual([])
  })

  it('catches furniture larger than the room it stands in', () => {
    const issues = validatePlacement(
      withAnchors([anchor({ position: [25, 8], variants: [variant({ dimsFt: [40, 40, 3] })] })]),
    )
    expect(issues.join(' ')).toMatch(/larger than room/)
  })

  it('catches two anchors competing for one category in one room', () => {
    const issues = validatePlacement(
      withAnchors([
        anchor({ id: 'a1', position: [25, 8] }),
        anchor({ id: 'a2', position: [26, 9] }),
      ]),
    )
    expect(issues.join(' ')).toMatch(/two "sofa" anchors/)
  })
})

describe('the villa, furnished', () => {
  it('offers something in every room the brief named', () => {
    for (const room of ['hall', 'kitchen', 'bed1', 'bed2', 'closet', 'sitout']) {
      expect(anchorsInRoom(villaModule, room).length, `${room} has no anchors`).toBeGreaterThan(0)
    }
  })

  it('offers the variants the brief asked for', () => {
    const cats = (room: string) => anchorsInRoom(villaModule, room).map((a) => a.category)
    // Living and dining are zones of one room on this plan, so their
    // furniture hangs off one node.
    expect(cats('hall')).toEqual(expect.arrayContaining(['tv', 'sofa', 'coffee', 'dining']))
    expect(cats('kitchen')).toEqual(expect.arrayContaining(['fridge', 'counter', 'storage']))
    // Bed room 1 has the walk-in instead of a wardrobe; bed room 2 has the run
    // along its west wall.
    expect(cats('bed1')).toEqual(expect.arrayContaining(['bed', 'tv']))
    expect(cats('bed2')).toEqual(expect.arrayContaining(['bed', 'wardrobe', 'tv']))
    expect(cats('closet')).toEqual(expect.arrayContaining(['shelving', 'wardrobe']))

    const tv = anchorsInRoom(villaModule, 'hall').find((a) => a.category === 'tv')!
    expect(tv.variants.map((v) => v.id)).toEqual(['43', '55', '65'])
    const sofa = anchorsInRoom(villaModule, 'hall').find((a) => a.category === 'sofa')!
    expect(sofa.variants.map((v) => v.id)).toEqual(['2seat', '3seat', 'lshape'])
  })

  it('keeps every placed piece inside its room, not just its centre', () => {
    // The anchor's centre is validated; this is the corners, which is what
    // actually pokes through a wall.
    const rooms = new Map(
      (villaModule.architecture?.rooms ?? []).map((r) => [
        r.id,
        r.polygon.reduce(
          (acc, [x, z]) => ({
            minX: Math.min(acc.minX, x),
            maxX: Math.max(acc.maxX, x),
            minZ: Math.min(acc.minZ, z),
            maxZ: Math.max(acc.maxZ, z),
          }),
          { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity },
        ),
      ]),
    )
    // Three inches of grace: furniture stands against a wall, not in it.
    const TOL = 0.25
    // The terrace is an L and its bounding box is not the room, so a corner
    // test there would be meaningless; every other room is a rectangle.
    for (const a of villaModule.placement!.anchors) {
      if (a.roomRef === 'terrace') continue
      const box = rooms.get(a.roomRef)!
      for (const v of a.variants) {
        const [w, d] = v.dimsFt
        // Half-extents along the plan axes, after the facing turn.
        const eastWest = a.facing === 'east' || a.facing === 'west' ? d / 2 : w / 2
        const northSouth = a.facing === 'east' || a.facing === 'west' ? w / 2 : d / 2
        const label = `${a.id}/${v.id}`
        expect(a.position[0] - eastWest, `${label} pokes out west`).toBeGreaterThanOrEqual(box.minX - TOL)
        expect(a.position[0] + eastWest, `${label} pokes out east`).toBeLessThanOrEqual(box.maxX + TOL)
        expect(a.position[1] - northSouth, `${label} pokes out north`).toBeGreaterThanOrEqual(box.minZ - TOL)
        expect(a.position[1] + northSouth, `${label} pokes out south`).toBeLessThanOrEqual(box.maxZ + TOL)
      }
    }
  })
})
