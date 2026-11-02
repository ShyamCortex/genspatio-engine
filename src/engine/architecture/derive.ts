/**
 * What the rest of the engine asks the architecture for.
 *
 * The build is pure and deterministic but not free — a two-storey house is a
 * few hundred panels of arithmetic — and the camera resolver runs it every
 * frame's worth of input. So it is memoised per ModuleConfig object, which is
 * created once at boot and never mutated. A module with no `architecture`
 * block never builds anything and every accessor here degrades to what the
 * config said on its own.
 */

import type { AABB, LevelDef, ModuleConfig } from '../types/module'
import type { Vec3 } from '../types/world'
import type { BuiltArchitecture, BuiltRoom } from './build'
import { buildArchitecture, roomAtPosition } from './build'

const cache = new WeakMap<ModuleConfig, BuiltArchitecture | null>()

/** The built building, or null for a module that declares none. */
export function architectureOf(config: ModuleConfig): BuiltArchitecture | null {
  const hit = cache.get(config)
  if (hit !== undefined) return hit
  const built = config.architecture ? buildArchitecture(config.architecture) : null
  cache.set(config, built)
  return built
}

/**
 * Every collider the camera must respect: the ones the module authored by
 * hand, plus the ones its walls imply.
 *
 * This is THE reader — nothing should reach for `config.colliders` directly,
 * or a module would be safe in the sweep test and walk through its own walls
 * at runtime.
 */
export function collidersOf(config: ModuleConfig): AABB[] | undefined {
  const built = architectureOf(config)
  if (!built) return config.colliders
  if (!config.colliders?.length) return built.colliders
  return [...config.colliders, ...built.colliders]
}

/** Every room volume, across every level. */
export function roomsOf(config: ModuleConfig): BuiltRoom[] {
  return architectureOf(config)?.rooms ?? []
}

/** Which room a world position is standing in, if any. See roomAtPosition. */
export function roomAt(config: ModuleConfig, position: [number, number, number]): BuiltRoom | null {
  return roomAtPosition(roomsOf(config), position)
}

/** Every storey the module declares, in the order it declared them. */
export function levelsOf(config: ModuleConfig): LevelDef[] {
  return config.architecture?.levels ?? []
}

export function levelOf(config: ModuleConfig, levelId: string | undefined): LevelDef | undefined {
  return levelId ? levelsOf(config).find((l) => l.id === levelId) : undefined
}

/**
 * The FEET path up or down a stair between two storeys, in metres.
 *
 * This is what makes "the eye height follows the stair" true rather than
 * aspirational: the flights are already a polyline in the built stair, so
 * walking them is following that polyline, and a flight of stairs cannot
 * disagree with the walk up it. Returns null when no stair joins the two
 * levels, and the caller must treat that as "cannot walk there" rather than
 * flying through the slab.
 */
export function stairPathBetween(
  config: ModuleConfig,
  fromLevel: string,
  toLevel: string,
): Vec3[] | null {
  const built = architectureOf(config)
  if (!built) return null

  for (const stair of built.stairs) {
    const up = stair.levelFrom === fromLevel && stair.levelTo === toLevel
    const down = stair.levelTo === fromLevel && stair.levelFrom === toLevel
    if (!up && !down) continue

    // The segments' own ends, in order, deduplicated where one flight starts
    // exactly where the last one finished.
    const points: Vec3[] = [stair.segments[0].from]
    for (const segment of stair.segments) points.push(segment.to)
    return up ? points : [...points].reverse()
  }
  return null
}
