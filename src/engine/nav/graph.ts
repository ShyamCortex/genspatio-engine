/**
 * Station graph routing — PURE.
 *
 * The nav graph is adjacency only: which stations connect. Movement follows
 * graph edges so the camera never cuts across the room (or through a wall the
 * module authored around), and BFS gives the fewest-legs route, which on a
 * projector reads as "walking there" rather than "sightseeing".
 */

import type { ModuleConfig, NavGraph } from '../types/module'
import { findPoint } from '../types/module'

export const neighbours = (graph: NavGraph, stationId: string): string[] =>
  graph[stationId] ?? []

/**
 * Fewest-edges route from one station to another, both ends included.
 * Null when no route exists — the caller must treat that as "cannot go",
 * never as "teleport".
 */
export function routeBetween(graph: NavGraph, from: string, to: string): string[] | null {
  if (from === to) return [from]

  const cameFrom = new Map<string, string>()
  const queue = [from]
  const seen = new Set([from])

  while (queue.length > 0) {
    const current = queue.shift()!
    for (const next of graph[current] ?? []) {
      if (seen.has(next)) continue
      seen.add(next)
      cameFrom.set(next, current)
      if (next === to) {
        const path = [to]
        let node = to
        while (node !== from) {
          node = cameFrom.get(node)!
          path.unshift(node)
        }
        return path
      }
      queue.push(next)
    }
  }
  return null
}

/**
 * Config-integrity check, in the same spirit as referencedPointIds: a typo in
 * a station id must be a failing test, not a button that silently goes nowhere.
 */
export function validateNavigation(config: ModuleConfig): string[] {
  const problems: string[] = []
  const stations = config.stations ?? []
  const graph = config.navGraph ?? {}
  const ids = new Set(stations.map((s) => s.id))

  if (stations.length === 0) {
    if (Object.keys(graph).length > 0) problems.push('navGraph present but no stations declared')
    return problems
  }

  for (const station of stations) {
    if (stations.filter((s) => s.id === station.id).length > 1) {
      problems.push(`duplicate station id: ${station.id}`)
    }
    if (station.arrivalPointId && !findPoint(config, station.arrivalPointId)) {
      problems.push(`station ${station.id} arrivalPointId ${station.arrivalPointId} is not a point`)
    }
  }

  for (const [from, targets] of Object.entries(graph)) {
    if (!ids.has(from)) problems.push(`navGraph key ${from} is not a station`)
    for (const to of targets) {
      if (!ids.has(to)) problems.push(`navGraph edge ${from} -> ${to} points at no station`)
    }
  }

  // Every station must be reachable from the first (the starting station), or
  // part of the module can never be visited.
  const origin = stations[0].id
  for (const station of stations) {
    if (routeBetween(graph, origin, station.id) === null) {
      problems.push(`station ${station.id} is unreachable from ${origin}`)
    }
  }

  return problems
}
