/**
 * Hydrating a generated spec inside LOTO's room.
 *
 * A generated module is a ModuleSpec (what must be done, in which order, what
 * goes wrong) standing in a room that already exists. The room is LOTO's: its
 * objects, standpoints, colliders, renderers, lighting, dressing and ambient
 * life, all unchanged. This file is the one place that says how a spec borrows
 * it, so every `src/modules/gen-*` folder's index.ts is the same three lines.
 *
 * Two things are NOT borrowed as they are, because they name things a smaller
 * procedure may not have:
 *
 *   audio  — LOTO's sounds are bound to its own point and rule ids. A generated
 *            module has fewer of both, and validateModuleConfig() rejects a
 *            sound on a point that does not exist, so the sounds are filtered
 *            down to the ones that still have a point or rule to hang on.
 *   tour   — LOTO's tour names LOTO's steps. buildTour() derives a tour from
 *            whatever procedure it is given (that is how LOTO's own is made),
 *            so the Tutor narrates the generated steps instead.
 *
 * Environment, ambient and the scene's look are plain presentation and pass
 * through. Ambient elements read LOTO world keys (`motorRunning`...); a
 * generated spec seeds every LOTO key, which is also what keeps the renderers
 * animating (the 0c catalog finding), so they resolve.
 */

import type { LocaleBundle, LocaleCode, ModuleConfig } from '@engine/types/module'
import { lotoModule } from '@modules/loto'
import { buildTour } from '@modules/loto/config/tour'
import { hydrateSpec } from './hydrate'

export function hydrateOnLotoRoom(
  spec: unknown,
  locales: Record<LocaleCode, LocaleBundle>,
): ModuleConfig {
  const room = lotoModule
  const { camera: _camera, objects: _objects, renderers: _renderers, ...look } = room.scene
  const config = hydrateSpec(spec, room.scene.renderers, {
    locales,
    presentation: { scene: look, environment: room.environment, ambient: room.ambient },
  })

  const pointIds = new Set(config.points.map((p) => p.id))
  const ruleIds = new Set(config.procedure.rules.map((r) => r.id))
  const events = room.audio?.events
  const keep = <T>(table: Record<string, T> | undefined, ids: Set<string>) =>
    Object.fromEntries(Object.entries(table ?? {}).filter(([id]) => ids.has(id)))

  const withAudio: ModuleConfig = room.audio
    ? {
        ...config,
        audio: {
          ...room.audio,
          events: {
            ...events,
            onPoint: keep(events?.onPoint, pointIds),
            onRule: keep(events?.onRule, ruleIds),
          },
        },
      }
    : config

  return { ...withAudio, tour: buildTour(withAudio) }
}
