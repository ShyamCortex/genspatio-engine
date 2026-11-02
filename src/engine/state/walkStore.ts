/**
 * WHICH WAY THE CAMERA IS BEING DRIVEN, and the handshake between the two.
 *
 * Two modes and one transition. The store holds only what both the 3D layer
 * and the DOM controls need to agree on; the camera's actual pose lives in the
 * controller's refs, because a pose that went through React would be a pose
 * that re-rendered the tree sixty times a second.
 */

import { create } from 'zustand'
import type { Vec3 } from '../types/world'

export type WalkMode = 'orbit' | 'walk'

/**
 * A scripted move between the two modes.
 *
 * `entering` runs the camera from wherever the orbit left it to the porch,
 * holds while the front door swings, then hands over to walking inside.
 * `leaving` reverses it. Anything but 'none' means the controller owns the
 * camera and input is ignored, which is what stops someone walking off mid
 * dolly.
 */
export type Transition = 'none' | 'entering' | 'leaving'

interface WalkStore {
  mode: WalkMode
  transition: Transition
  /** Progress through the current transition, 0..1. */
  t: number
  /** Where walking should resume, metres. Null = spawn at the entry station. */
  resumeAt: Vec3 | null
  resumeYaw: number
  /** Bumped to ask the walker to jump to a bookmark; the id is `bookmark`. */
  bookmarkKey: number
  bookmark: string | null
  /** 0..1 black-out used to hide a bookmark jump. */
  fade: number
  /**
   * Which storey the walker is standing on, or null outside.
   *
   * Written from the frame loop but only when it CHANGES — room hover volumes
   * stack, so this has to be live, and a store write per frame would re-render
   * the tree sixty times a second to say the same thing.
   */
  level: string | null

  setMode(mode: WalkMode): void
  beginEnter(): void
  beginLeave(): void
  setTransition(transition: Transition, t: number): void
  finishTransition(mode: WalkMode): void
  goToBookmark(stationId: string): void
  setFade(fade: number): void
  rememberWalk(position: Vec3, yaw: number): void
  setLevel(level: string | null): void
}

export const useWalkStore = create<WalkStore>((set) => ({
  // Exterior orbit is where a walkthrough opens: the whole house, from the
  // road, in the morning. Nobody sells a plot from inside a bedroom.
  mode: 'orbit',
  transition: 'none',
  t: 0,
  resumeAt: null,
  resumeYaw: 0,
  bookmarkKey: 0,
  bookmark: null,
  fade: 0,
  level: null,

  setMode: (mode) => set({ mode, transition: 'none', t: 0 }),
  beginEnter: () => set({ transition: 'entering', t: 0 }),
  beginLeave: () => set({ transition: 'leaving', t: 0 }),
  setTransition: (transition, t) => set({ transition, t }),
  finishTransition: (mode) => set({ mode, transition: 'none', t: 0 }),
  goToBookmark: (bookmark) =>
    set((s) => ({ bookmark, bookmarkKey: s.bookmarkKey + 1, mode: 'walk' })),
  setFade: (fade) => set({ fade }),
  rememberWalk: (resumeAt, resumeYaw) => set({ resumeAt, resumeYaw }),
  setLevel: (level) => set((s) => (s.level === level ? s : { level })),
}))

export const walkState = () => useWalkStore.getState()
