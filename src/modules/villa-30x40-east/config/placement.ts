/**
 * WHERE FURNITURE GOES, and what may go there.
 *
 * The house ships FURNISHED, the way the sheet furnishes it. These anchors are
 * both the arrangement and the offer: each names the variant the plan draws,
 * and the furnish panel lists the alternatives so an agent standing in the
 * room can swap a 6-seat table for a 4 while a buyer watches. Nothing survives
 * a reload — the next visitor gets the plan's arrangement back.
 *
 * FEET, in the same site coordinates as architecture.ts — +X east toward the
 * road, +Z south, origin at the plot's north-west corner. `facing` is the
 * direction the piece LOOKS, so a wall piece faces away from its wall.
 *
 * Every position below is taken from where the plan sheet draws that piece,
 * not from where a room's centre happens to be, and every anchor names the
 * VARIANT the plan draws as its `defaultVariant`. The house therefore arrives
 * furnished the way the sheet furnishes it — a 6-seat table, an L-sofa, a
 * double-door fridge — and the furnish panel is for changing your mind rather
 * than for building the house from nothing. Positions are checked against
 * their room's polygon by validatePlacement, so a piece cannot be authored
 * into a wall.
 */

import type { AnchorDef } from '@engine/types/placement'

/**
 * Room extents worth having to hand while reading the positions below
 * (finished faces, feet — from architecture.ts):
 *
 *   toilet1   X  3.500..11.500   Z  3.000.. 8.167
 *   closet    X  3.500..11.500   Z  8.500..14.500
 *   bed1      X  3.500..15.500   Z 15.000..27.000
 *   hall      X 11.833..30.500   Z  3.000..18.000   (L: west leg stops at 14.5)
 *   kitchen   X 22.500..30.500   Z 18.000..27.000
 *   stairhall X 16.000..22.000   Z 18.000..27.000
 *   bed2      X  3.500..15.500   Z 15.000..27.000   (first)
 *   toilet2   X  3.500..10.417   Z  9.083..14.500   (first)
 *   lobby     X 16.000..22.000   Z 14.500..18.000   (first)
 *   sitout    X 22.500..30.500   Z 18.000..27.000   (first)
 */

export const VILLA_ANCHORS: AnchorDef[] = [
  // -------------------------------------------------------------------------
  // HALL — living and dining are zones of one room, so their anchors are too.
  // The TV and console run along the NORTH wall, TV toward the west end and
  // console toward the east, exactly as the sheet lays them out.
  // -------------------------------------------------------------------------
  {
    id: 'hall.tv',
    defaultVariant: '55',
    roomRef: 'hall',
    type: 'wall',
    position: [17, 3.2],
    facing: 'south',
    heightFt: 3.6,
    category: 'tv',
    categoryKey: 'mod.villa.cat.tv',
    variants: [
      { id: '43', labelKey: 'mod.villa.var.tv43', model: 'tv', dimsFt: [3.2, 0.3, 1.85] },
      { id: '55', labelKey: 'mod.villa.var.tv55', model: 'tv', dimsFt: [4.05, 0.3, 2.35] },
      { id: '65', labelKey: 'mod.villa.var.tv65', model: 'tv', dimsFt: [4.75, 0.32, 2.75] },
    ],
  },
  {
    id: 'hall.console',
    defaultVariant: 'wide',
    roomRef: 'hall',
    type: 'floor',
    position: [25, 3.6],
    facing: 'south',
    category: 'console',
    categoryKey: 'mod.villa.cat.console',
    variants: [
      { id: 'low', labelKey: 'mod.villa.var.consoleLow', model: 'console', dimsFt: [4.5, 1.4, 1.6] },
      { id: 'wide', labelKey: 'mod.villa.var.consoleWide', model: 'console', dimsFt: [6, 1.4, 1.6] },
    ],
  },
  {
    // Facing the TV across the living zone.
    id: 'hall.sofa',
    defaultVariant: 'lshape',
    roomRef: 'hall',
    type: 'floor',
    position: [17, 9.5],
    facing: 'north',
    category: 'sofa',
    categoryKey: 'mod.villa.cat.sofa',
    variants: [
      {
        id: '2seat',
        labelKey: 'mod.villa.var.sofa2',
        model: 'sofa',
        dimsFt: [4.9, 2.9, 2.7],
        params: { seats: 2 },
      },
      {
        id: '3seat',
        labelKey: 'mod.villa.var.sofa3',
        model: 'sofa',
        dimsFt: [7.2, 2.9, 2.7],
        params: { seats: 3 },
      },
      {
        id: 'lshape',
        labelKey: 'mod.villa.var.sofaL',
        model: 'sofa',
        dimsFt: [7.2, 2.9, 2.7],
        params: { seats: 3, shape: 'l' },
      },
    ],
  },
  {
    id: 'hall.coffee',
    defaultVariant: 'wood',
    roomRef: 'hall',
    type: 'floor',
    position: [17, 6.8],
    facing: 'north',
    category: 'coffee',
    categoryKey: 'mod.villa.cat.coffee',
    variants: [
      { id: 'wood', labelKey: 'mod.villa.var.coffeeWood', model: 'coffee', dimsFt: [3.4, 2, 1.5] },
      {
        id: 'glass',
        labelKey: 'mod.villa.var.coffeeGlass',
        model: 'coffee',
        dimsFt: [3.4, 1.5, 1.5],
        params: { top: 'glass' },
      },
    ],
  },
  {
    // The dining zone: the south-east end of the hall, next to the kitchen
    // it opens straight into. The sheet puts the table here, not in a room.
    id: 'hall.dining',
    defaultVariant: '6seat',
    roomRef: 'hall',
    type: 'floor',
    position: [27, 13.5],
    facing: 'west',
    category: 'dining',
    categoryKey: 'mod.villa.cat.dining',
    variants: [
      {
        id: '4seat',
        labelKey: 'mod.villa.var.dining4',
        model: 'dining',
        dimsFt: [5.6, 4.6, 2.5],
        params: { seats: 4 },
      },
      {
        id: '6seat',
        labelKey: 'mod.villa.var.dining6',
        model: 'dining',
        dimsFt: [7.6, 4.6, 2.5],
        params: { seats: 6 },
      },
    ],
  },

  // -------------------------------------------------------------------------
  // KITCHEN — an L against the east and south walls, with the sink under the
  // one window the kitchen has (east). No door: it is open to the dining zone.
  // -------------------------------------------------------------------------
  {
    id: 'kitchen.counter',
    defaultVariant: 'appliances',
    roomRef: 'kitchen',
    type: 'floor',
    position: [29.6, 22.5],
    facing: 'west',
    category: 'counter',
    categoryKey: 'mod.villa.cat.counter',
    variants: [
      {
        id: 'bare',
        labelKey: 'mod.villa.var.counterBare',
        model: 'counter',
        dimsFt: [7, 2, 2.95],
      },
      {
        id: 'appliances',
        labelKey: 'mod.villa.var.counterAppliances',
        model: 'counter',
        dimsFt: [7, 2, 2.95],
        params: { appliances: 3 },
      },
    ],
  },
  {
    id: 'kitchen.fridge',
    defaultVariant: 'double',
    roomRef: 'kitchen',
    type: 'floor',
    position: [23.6, 25.8],
    facing: 'north',
    category: 'fridge',
    categoryKey: 'mod.villa.cat.fridge',
    variants: [
      {
        id: 'single',
        labelKey: 'mod.villa.var.fridgeSingle',
        model: 'fridge',
        dimsFt: [2, 2.1, 5.4],
        params: { doors: 1 },
      },
      {
        id: 'double',
        labelKey: 'mod.villa.var.fridgeDouble',
        model: 'fridge',
        dimsFt: [2.3, 2.3, 5.9],
        params: { doors: 2 },
      },
    ],
  },
  {
    /**
     * STORAGE. The plan labels it as a run of cupboards at the foot of the
     * stair, against the stair core's wall, opening into the kitchen — not as
     * an enclosed room. The brief called it a small room; the sheet draws
     * joinery, so joinery is what this is.
     */
    id: 'kitchen.storage',
    defaultVariant: 'tall',
    roomRef: 'kitchen',
    type: 'floor',
    position: [23.4, 20.5],
    facing: 'east',
    category: 'storage',
    categoryKey: 'mod.villa.cat.storage',
    variants: [
      {
        id: 'tall',
        labelKey: 'mod.villa.var.storageTall',
        model: 'shelving',
        dimsFt: [4.8, 1.6, 7],
        params: { shelves: 6 },
      },
      {
        id: 'half',
        labelKey: 'mod.villa.var.storageHalf',
        model: 'shelving',
        dimsFt: [4.8, 1.6, 3.4],
        params: { shelves: 2 },
      },
    ],
  },

  // -------------------------------------------------------------------------
  // BED ROOM 1 — no wardrobe: it has a walk-in closet instead, which is the
  // whole point of the plan's west block.
  // -------------------------------------------------------------------------
  {
    // Head against the south wall, facing north into the room.
    id: 'bed1.bed',
    defaultVariant: 'queen',
    roomRef: 'bed1',
    type: 'floor',
    position: [7, 23.5],
    facing: 'north',
    category: 'bed',
    categoryKey: 'mod.villa.cat.bed',
    variants: [
      {
        id: 'queen',
        labelKey: 'mod.villa.var.bedQueen',
        model: 'bed',
        dimsFt: [5, 6.6, 3.1],
        params: { pillows: 2 },
      },
      {
        id: 'king',
        labelKey: 'mod.villa.var.bedKing',
        model: 'bed',
        dimsFt: [6, 6.6, 3.1],
        params: { pillows: 2 },
      },
      {
        id: 'single',
        labelKey: 'mod.villa.var.bedSingle',
        model: 'bed',
        dimsFt: [3.2, 6.3, 3.1],
        params: { pillows: 1 },
      },
    ],
  },
  {
    // On the partition toward the walk-in closet, which is where the sheet
    // draws the letters TV.
    id: 'bed1.tv',
    defaultVariant: '43',
    roomRef: 'bed1',
    type: 'wall',
    position: [8.9, 15.2],
    facing: 'south',
    heightFt: 3.9,
    category: 'tv',
    categoryKey: 'mod.villa.cat.tv',
    variants: [
      { id: '32', labelKey: 'mod.villa.var.tv32', model: 'tv', dimsFt: [2.4, 0.28, 1.4] },
      { id: '43', labelKey: 'mod.villa.var.tv43', model: 'tv', dimsFt: [3.2, 0.3, 1.85] },
    ],
  },

  // -------------------------------------------------------------------------
  // WALK-IN CLOSET — racks down both long walls, as drawn. Open shelving on
  // one side and hanging on the other, which is what a walk-in is for, and
  // which is also how they stay two distinct categories: an anchor set may
  // not offer the same category twice in one room, because the furnish panel
  // would then have two identical entries and no way to say which is which.
  // -------------------------------------------------------------------------
  {
    id: 'closet.shelves',
    defaultVariant: 'open6',
    roomRef: 'closet',
    type: 'floor',
    position: [7.5, 9.3],
    facing: 'south',
    category: 'shelving',
    categoryKey: 'mod.villa.cat.shelving',
    variants: [
      {
        id: 'open4',
        labelKey: 'mod.villa.var.shelving4',
        model: 'shelving',
        dimsFt: [6.4, 1.6, 6.5],
        params: { shelves: 4 },
      },
      {
        id: 'open6',
        labelKey: 'mod.villa.var.shelving6',
        model: 'shelving',
        dimsFt: [6.4, 1.6, 7],
        params: { shelves: 6 },
      },
    ],
  },
  {
    id: 'closet.hanging',
    defaultVariant: '3door',
    roomRef: 'closet',
    type: 'floor',
    position: [7.5, 13.7],
    facing: 'north',
    category: 'wardrobe',
    categoryKey: 'mod.villa.cat.wardrobe',
    variants: [
      {
        id: '2door',
        labelKey: 'mod.villa.var.wardrobe2',
        model: 'wardrobe',
        dimsFt: [4, 1.8, 7],
        params: { doors: 2 },
      },
      {
        id: '3door',
        labelKey: 'mod.villa.var.wardrobe3',
        model: 'wardrobe',
        dimsFt: [6.4, 1.8, 7],
        params: { doors: 3 },
      },
    ],
  },

  // -------------------------------------------------------------------------
  // BED ROOM 2 (first floor) — a wardrobe run along the WEST wall rather than
  // a walk-in, which is the only way its plan differs from the room below.
  // -------------------------------------------------------------------------
  {
    id: 'bed2.bed',
    defaultVariant: 'queen',
    roomRef: 'bed2',
    type: 'floor',
    position: [7, 23.5],
    facing: 'north',
    category: 'bed',
    categoryKey: 'mod.villa.cat.bed',
    variants: [
      {
        id: 'queen',
        labelKey: 'mod.villa.var.bedQueen',
        model: 'bed',
        dimsFt: [5, 6.6, 3.1],
        params: { pillows: 2 },
      },
      {
        id: 'king',
        labelKey: 'mod.villa.var.bedKing',
        model: 'bed',
        dimsFt: [6, 6.6, 3.1],
        params: { pillows: 2 },
      },
    ],
  },
  {
    id: 'bed2.wardrobe',
    defaultVariant: '3door',
    roomRef: 'bed2',
    type: 'floor',
    position: [4.6, 20],
    facing: 'east',
    category: 'wardrobe',
    categoryKey: 'mod.villa.cat.wardrobe',
    variants: [
      {
        id: '2door',
        labelKey: 'mod.villa.var.wardrobe2',
        model: 'wardrobe',
        dimsFt: [4, 2, 7],
        params: { doors: 2 },
      },
      {
        id: '3door',
        labelKey: 'mod.villa.var.wardrobe3',
        model: 'wardrobe',
        dimsFt: [6, 2, 7],
        params: { doors: 3 },
      },
    ],
  },
  {
    id: 'bed2.tv',
    defaultVariant: '43',
    roomRef: 'bed2',
    type: 'wall',
    position: [8.9, 15.2],
    facing: 'south',
    heightFt: 3.9,
    category: 'tv',
    categoryKey: 'mod.villa.cat.tv',
    variants: [
      { id: '32', labelKey: 'mod.villa.var.tv32', model: 'tv', dimsFt: [2.4, 0.28, 1.4] },
      { id: '43', labelKey: 'mod.villa.var.tv43', model: 'tv', dimsFt: [3.2, 0.3, 1.85] },
    ],
  },

  // -------------------------------------------------------------------------
  // COVERED SIT-OUT — two lounge chairs behind the batten screen, looking back
  // across the terrace. The screen itself is joinery and arrives with Phase 4.
  // -------------------------------------------------------------------------
  {
    id: 'sitout.seating',
    defaultVariant: 'pair',
    roomRef: 'sitout',
    type: 'floor',
    position: [26.5, 22],
    facing: 'north',
    category: 'seating',
    categoryKey: 'mod.villa.cat.seating',
    variants: [
      {
        id: 'pair',
        labelKey: 'mod.villa.var.seatingPair',
        model: 'terraceSeating',
        dimsFt: [6, 2.6, 2.7],
        params: { style: 'pair' },
      },
      {
        id: 'bench',
        labelKey: 'mod.villa.var.seatingBench',
        model: 'terraceSeating',
        dimsFt: [5, 2, 2.9],
      },
    ],
  },
]
