/**
 * What is currently in the house.
 *
 * IN MEMORY ONLY, on purpose. This is a showroom: someone furnishes a living
 * room, decides against the L-shaped sofa, and the next visitor should get the
 * empty house rather than the last one's taste. Nothing is written to storage
 * and a reload starts over.
 *
 * The shape is an anchor id → variant id map, so "swap" and "place" are the
 * same operation and "remove" is a delete. There is no separate placed-item
 * record to fall out of step with the anchors.
 */

import { create } from 'zustand'
import { play } from '../audio/sfx'

interface PlacementState {
  /** anchorId → variantId. Absent = that anchor is empty. */
  placed: Record<string, string>
  /** Which category row the furnish panel has open, if any. */
  openCategory: string | null
  /** Whether the panel is expanded at all. */
  open: boolean

  /** Put every anchor's `defaultVariant` in place. Idempotent per anchor set. */
  seed: (anchors: Array<{ id: string; defaultVariant?: string }>) => void
  place: (anchorId: string, variantId: string) => void
  remove: (anchorId: string) => void
  clearAll: () => void
  setOpen: (open: boolean) => void
  toggleCategory: (category: string | null) => void
}

export const usePlacementStore = create<PlacementState>((set, get) => ({
  placed: {},
  openCategory: null,
  open: false,

  /**
   * The furniture the plan draws, before anybody has chosen anything.
   *
   * Runs once when the placement layer mounts. It does NOT overwrite whatever
   * is already placed, so a hot reload during development does not undo the
   * arrangement someone was looking at, and clearing an anchor by hand stays
   * cleared until the page reloads.
   */
  seed: (anchors) => {
    const placed = { ...get().placed }
    let changed = false
    for (const anchor of anchors) {
      if (anchor.defaultVariant && !(anchor.id in placed)) {
        placed[anchor.id] = anchor.defaultVariant
        changed = true
      }
    }
    if (changed) set({ placed })
  },

  // Placing and swapping are the same write; the difference is only whether
  // something was there before.
  place: (anchorId, variantId) => {
    play('click')
    set({ placed: { ...get().placed, [anchorId]: variantId } })
  },

  remove: (anchorId) => {
    const next = { ...get().placed }
    if (!(anchorId in next)) return
    delete next[anchorId]
    play('latch')
    set({ placed: next })
  },

  clearAll: () => set({ placed: {} }),

  setOpen: (open) => set({ open, openCategory: open ? get().openCategory : null }),

  toggleCategory: (category) =>
    set({ openCategory: get().openCategory === category ? null : category }),
}))

export const placementState = () => usePlacementStore.getState()
