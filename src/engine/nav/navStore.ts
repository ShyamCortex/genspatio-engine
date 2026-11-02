/**
 * Where the trainee is standing, and the flights between stations.
 *
 * Same shape as the tutor: an async sequence over the camera director with a
 * cancellation token, because Stop/Reset must always be one frame away. The
 * pure part (routing) lives in graph.ts; this is the impure shell that owns
 * timing and dispatch.
 *
 * Arrival is reported to the procedure machine through the station's
 * arrivalPointId — the ordinary dispatch path, so movement lands in the action
 * log and the module's rules can reason about position like any other fact.
 */

import { create } from 'zustand'
import type { ModuleConfig } from '../types/module'
import { findStation } from '../types/module'
import { travelSteps } from './travel'
import { routeBetween } from './graph'
import { flyTo, releaseCamera } from '../scene/cameraDirector'
import { appState } from '../state/appStore'
import { sessionState } from '../state/sessionStore'
import { playArriveEvent, playTravelEvent } from '../audio/mixer'

const TRAVEL_MS = 900

interface NavState {
  /** Null until a module with stations resets us. */
  stationId: string | null
  traveling: boolean

  /** Stand at the starting station without a flight. New attempt, new feet. */
  reset: (config: ModuleConfig) => void
  goTo: (config: ModuleConfig, stationId: string) => void
  stop: () => void
}

let token = 0

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

export const useNavStore = create<NavState>((set, get) => ({
  stationId: null,
  traveling: false,

  reset: (config) => {
    token++
    releaseCamera()
    set({ stationId: config.stations?.[0]?.id ?? null, traveling: false })
  },

  goTo: (config, targetId) => {
    const { stationId, traveling } = get()
    if (traveling || appState().frozen) return
    if (!stationId || stationId === targetId) return
    const target = findStation(config, targetId)
    if (!target) return

    const route = routeBetween(config.navGraph ?? {}, stationId, targetId)
    if (!route) return

    const run = ++token
    set({ traveling: true })

    // Footsteps for exactly as long as the whole walk takes.
    const totalMs = route
      .slice(1)
      .reduce((sum, legId) => sum + (findStation(config, legId)?.travelMs ?? TRAVEL_MS), 0)
    playTravelEvent(config, totalMs)

    void (async () => {
      let standing = stationId
      for (const legId of route.slice(1)) {
        const leg = findStation(config, legId)
        const here = findStation(config, standing)
        if (!leg || !here || token !== run) return
        const duration = leg.travelMs ?? TRAVEL_MS

        // Fly to the standpoint's eye, looking where it looks: the flight
        // ends exactly on the pose the camera controller resumes at.
        //
        // The look leads the walk slightly (lookLead), because that is what
        // people do — you turn towards where you are heading before you get
        // there. Tours do NOT ask for this: a tour beat has to land on the
        // framing it authored, not arrive already looking past it.
        //
        // A leg that changes storey is more than one flight: travelSteps
        // expands it along the stair so the eye rises with the treads. On the
        // stair the look does NOT lead — it is already aimed one waypoint
        // ahead, and leading on top of that overshoots the turn.
        for (const step of travelSteps(config, here, leg, duration)) {
          if (token !== run) return
          flyTo(step.position, step.lookAt, step.durationMs, {
            lookLead: step.onStair ? 1 : 1.35,
          })
          await sleep(step.durationMs)
        }
        if (token !== run) return
        standing = legId
        set({ stationId: legId })
      }
      releaseCamera()
      set({ traveling: false })
      playArriveEvent(config)

      // Arrival is a fact the procedure may care about.
      if (target.arrivalPointId) {
        sessionState().dispatchPoint(config, target.arrivalPointId)
      }
    })()
  },

  stop: () => {
    token++
    releaseCamera()
    set({ traveling: false })
  },
}))

export const navState = () => useNavStore.getState()
