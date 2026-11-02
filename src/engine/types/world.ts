/**
 * The world: module-defined facts the procedure machine reasons about.
 *
 * The engine never inspects a key by name. It stores the map, applies the
 * patches a module's step effects return, and hands it back to module-supplied
 * predicates. That is what keeps "isolatorOpen" and "lockApplied" out of the
 * engine and makes the next trade module config-only.
 *
 * Everything here is plain JSON, so a whole attempt can be replayed from its
 * action log — which is what makes a scored assessment defensible.
 */

export type Vec3 = [number, number, number]

export type WorldValue = boolean | number | string

export type World = Record<string, WorldValue>

/** One thing the trainee did. `at` is supplied by the caller so the reducer stays pure. */
export interface ProcedureAction {
  pointId: string
  payload?: Record<string, WorldValue>
  at: number
}

export const cloneWorld = (world: World): World => ({ ...world })

/** Apply a patch without mutating the original. */
export const patchWorld = (world: World, patch: Partial<World> | undefined | null): World =>
  patch ? ({ ...world, ...patch } as World) : world

/** Read a boolean flag. Anything missing or non-boolean reads false. */
export const flag = (world: World, key: string): boolean => world[key] === true

/** Read a numeric fact. */
export const num = (world: World, key: string, fallback = 0): number => {
  const value = world[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

/** Read a string fact. */
export const text = (world: World, key: string, fallback = ''): string => {
  const value = world[key]
  return typeof value === 'string' ? value : fallback
}
