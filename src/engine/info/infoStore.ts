/**
 * What the pointer is currently on, and where on screen it is.
 *
 * A store rather than component state because the thing that DETECTS the
 * target lives inside the Canvas and the thing that DRAWS the card lives in
 * the DOM overlay above it — text stays in the DOM in this engine, crisp on a
 * projector and translatable.
 *
 * Touch pins: a tap has no hover to end it, so a tap-set card holds for a few
 * seconds and then lets go. A mouse-set card follows the pointer and clears
 * the moment it leaves.
 */

import { create } from 'zustand'
import type { InfoCard } from './info'

const PIN_MS = 4000

interface InfoState {
  card: InfoCard | null
  /** Client coordinates of the pointer when the card was set. */
  x: number
  y: number
  /** Set by a tap: holds itself for a moment instead of tracking a pointer. */
  pinned: boolean
  /** Identity of the current target, so re-hovering the same thing is a no-op. */
  targetId: string | null

  show: (targetId: string, card: InfoCard, x: number, y: number, pinned?: boolean) => void
  moveTo: (x: number, y: number) => void
  clear: (targetId?: string) => void
}

let pinTimer: ReturnType<typeof setTimeout> | null = null

export const useInfoStore = create<InfoState>((set, get) => ({
  card: null,
  x: 0,
  y: 0,
  pinned: false,
  targetId: null,

  show: (targetId, card, x, y, pinned = false) => {
    if (pinTimer) clearTimeout(pinTimer)
    set({ card, x, y, pinned, targetId })
    if (pinned) {
      pinTimer = setTimeout(() => {
        if (useInfoStore.getState().targetId === targetId) useInfoStore.getState().clear(targetId)
      }, PIN_MS)
    }
  },

  moveTo: (x, y) => {
    if (get().card && !get().pinned) set({ x, y })
  },

  /**
   * Clearing is guarded by target id: a pointer crossing from one room volume
   * to the next fires the new target's enter before the old one's leave, and
   * an unguarded clear would blank the card that had just been set.
   */
  clear: (targetId) => {
    if (targetId !== undefined && get().targetId !== targetId) return
    if (pinTimer) clearTimeout(pinTimer)
    pinTimer = null
    set({ card: null, targetId: null, pinned: false })
  },
}))

export const infoState = () => useInfoStore.getState()
