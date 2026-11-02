/**
 * THE MODULE CONTRACT, applied to every module the build discovers.
 *
 * Nothing here names a trade. Drop a new folder into src/modules and it is
 * held to all of this on the next test run — locale parity, id integrity,
 * camera safety at every standpoint, readable sightlines, valid ambient,
 * audio, shafts, probes and visibility sets, and the draw-call budget.
 *
 * Trade-specific expectations (what the contactor hum keys off, which rule
 * the coworker fires) live in that module's own test files. This file is the
 * floor every module stands on.
 */

import { describe, expect, it } from 'vitest'
import { MODULES } from './registry'
import {
  LOCALES,
  referencedPointIds,
  resolveFeatures,
  totalStepPoints,
  validateFeatures,
} from '@engine/types/module'
import type { ModuleConfig } from '@engine/types/module'
import { validateAmbient, ambientDrawCallEstimate } from '@engine/scene/ambient'
import { validateEnvironment, environmentDrawCallEstimate } from '@engine/scene/environmentManifest'
import { validateLightShafts } from '@engine/scene/lightShafts'
import { validateProbes } from '@engine/scene/probes'
import { validateVisibleSets } from '@engine/scene/visibility'
import { auditReadability } from '@engine/scene/readability'
import { buildArchitecture, validateArchitecture } from '@engine/architecture/build'
import { collidersOf } from '@engine/architecture/derive'
import { validateNavigation } from '@engine/nav/graph'
import { validatePlacement, placementDrawCallEstimate } from '@engine/placement/placement'
import { validateWeathering } from '@engine/scene/weathering'
import { resolveStandpoint, baseAngles, pointInAABB } from '@engine/camera/standpoint'
import { TIERS } from '@engine/scene/tiers'
import { startExplore, startProcedure } from '@engine/machine/procedure'

it('the build carries at least one module', () => {
  expect(MODULES.length).toBeGreaterThan(0)
})

describe.each(MODULES.map((m) => [m.id, m] as [string, ModuleConfig]))(
  'module contract: %s',
  (_id, config) => {
    const features = resolveFeatures(config)

    it('declares a feature set that mounts everything it authored', () => {
      expect(validateFeatures(config)).toEqual([])
    })

    it('declares the identity the engine and score sheet need', () => {
      expect(config.id).toMatch(/^[a-z0-9-]+$/)
      for (const key of [config.titleKey, config.subtitleKey, config.instituteLineKey]) {
        expect(key, 'title/subtitle/institute keys are required').toBeTruthy()
      }
    })

    it('ships every locale, with matching keys and no empty strings', () => {
      for (const locale of LOCALES) {
        expect(config.locales[locale], `missing ${locale}`).toBeDefined()
      }
      const keys = (locale: (typeof LOCALES)[number]) => Object.keys(config.locales[locale]).sort()
      const base = keys('en')
      expect(base.length).toBeGreaterThan(0)
      for (const locale of LOCALES) {
        expect(keys(locale), `${locale} key set differs from en`).toEqual(base)
        for (const [key, value] of Object.entries(config.locales[locale])) {
          expect(value.trim(), `${locale}.${key} is empty`).not.toBe('')
        }
      }
    })

    it('resolves every key the scene, points and procedure reference', () => {
      const en = config.locales.en
      const missing: string[] = []
      const check = (key?: string) => {
        if (key && !(key in en)) missing.push(key)
      }
      for (const object of config.scene.objects) check(object.labelKey)
      for (const point of config.points) check(point.labelKey)
      for (const station of config.stations ?? []) check(station.labelKey)
      for (const step of config.procedure.steps) {
        check(step.titleKey)
        check(step.instructionKey)
        check(step.hintKey)
        for (const action of step.actions) check(action.labelKey)
      }
      for (const rule of config.procedure.rules) {
        check(rule.titleKey)
        check(rule.explanationKey)
      }
      // Engine-owned keys (tutor.*, brief.*) are allowed to come from the
      // engine bundle, so only module-namespaced keys are held here.
      expect(missing.filter((key) => key.startsWith('mod.'))).toEqual([])
    })

    it('wires every renderer, object and point id to something real', () => {
      const objectIds = new Set(config.scene.objects.map((o) => o.id))
      expect(objectIds.size, 'duplicate scene object id').toBe(config.scene.objects.length)

      for (const object of config.scene.objects) {
        expect(
          config.scene.renderers[object.renderer],
          `object ${object.id} names renderer "${object.renderer}", which does not exist`,
        ).toBeDefined()
      }
      const pointIds = new Set(config.points.map((p) => p.id))
      expect(pointIds.size, 'duplicate point id').toBe(config.points.length)
      for (const point of config.points) {
        expect(objectIds.has(point.objectId), `point ${point.id} rides unknown object`).toBe(true)
      }
      for (const id of referencedPointIds(config)) {
        expect(pointIds.has(id), `procedure references unknown point ${id}`).toBe(true)
      }
      for (const step of config.procedure.steps) {
        for (const ruleId of step.onEnterRuleIds ?? []) {
          expect(
            config.procedure.rules.some((r) => r.id === ruleId),
            `step ${step.id} names unknown rule ${ruleId}`,
          ).toBe(true)
        }
      }
    })

    it('adds up to the score it advertises, and can be started', () => {
      // A module with no step engine is started by startExplore instead, and
      // owes the step machinery nothing: no points to add up, no pass mark.
      if (!features.procedure) {
        const state = startExplore(config, 0)
        expect(state.status).toBe('running')
        expect(state.world).toEqual(config.procedure.initialWorld)
        return
      }
      expect(totalStepPoints(config)).toBe(config.scoring.total)
      expect(config.scoring.passMark).toBeLessThanOrEqual(config.scoring.total)
      const { state } = startProcedure(config, 0)
      expect(state.status).toBe('running')
      expect(state.stepIndex).toBe(0)
    })

    it('passes every scene-data validator', () => {
      expect(validateEnvironment(config.environment)).toEqual([])
      expect(validateAmbient(config.ambient)).toEqual([])
      expect(validateLightShafts(config.scene.lightShafts)).toEqual([])
      expect(validateProbes(config.stations)).toEqual([])
      expect(validateVisibleSets(config)).toEqual([])
      expect(validateArchitecture(config.architecture)).toEqual([])
      expect(validateNavigation(config)).toEqual([])
      expect(validatePlacement(config)).toEqual([])
    })

    it('keeps every standpoint out of the walls, across its whole envelope', () => {
      const colliders = collidersOf(config)
      for (const station of config.stations ?? []) {
        const base = baseAngles(station)
        const yl = station.yawLimits ?? [-2.4, 2.4]
        const pl = station.pitchLimits ?? [-0.6, 0.5]
        const dl = station.dollyRange ?? [-0.3, 0.6]
        for (let yaw = yl[0]; yaw <= yl[1]; yaw += 0.2) {
          for (let pitch = pl[0]; pitch <= pl[1]; pitch += 0.15) {
            for (const dolly of dl) {
              const pose = resolveStandpoint(
                station,
                { yawOffset: yaw, pitch: base.pitch + pitch, dolly },
                config.sceneBounds,
                colliders,
              )
              for (const value of [...pose.position, ...pose.target]) {
                expect(Number.isFinite(value), `${station.id} produced a non-finite pose`).toBe(true)
              }
              for (const box of colliders ?? []) {
                expect(
                  pointInAABB(pose.position, box),
                  `${station.id} put the camera inside a collider at yaw ${yaw.toFixed(2)}`,
                ).toBe(false)
              }
            }
          }
        }
      }
    })

    it('leaves every step target visible — no clutter in a sightline', () => {
      expect(auditReadability(config).issues).toEqual([])
    })

    it('fits the LOW draw-call budget on dressing alone', () => {
      // Dressing and particle fields are the countable part; renderers are
      // code. Holding the config half well under the tier budget is what
      // leaves room for the hero objects.
      const dressing =
        environmentDrawCallEstimate(config) + ambientDrawCallEstimate(config.ambient)
      expect(dressing).toBeLessThan(TIERS.low.drawCallBudget / 2)
    })

    it('fits the MEDIUM budget with every anchor filled at once', () => {
      // Nobody furnishes every room, but the budget has to hold for the
      // person who does. Dressing, plus one architecture batch per material,
      // plus a fully furnished house.
      const architectureBatches = new Set(
        (config.architecture && buildArchitecture(config.architecture).panels.map((p) => p.material)) ??
          [],
      ).size
      const worstCase =
        environmentDrawCallEstimate(config) +
        ambientDrawCallEstimate(config.ambient) +
        architectureBatches +
        placementDrawCallEstimate(config)
      expect(worstCase).toBeLessThan(TIERS.medium.drawCallBudget)
    })

    it('declares only sane weathering, wherever it declares any', () => {
      for (const prop of config.environment ?? []) {
        if (prop.wear !== undefined) {
          expect(prop.wear, `${prop.id} wear outside 0..1`).toBeGreaterThanOrEqual(0)
          expect(prop.wear, `${prop.id} wear outside 0..1`).toBeLessThanOrEqual(1)
        }
      }
      // The shader-layer validator, exercised on a representative recipe so a
      // future module gets the same check for free.
      expect(validateWeathering({ edgeWear: 0.5, grime: 0.4, dust: 0.3 })).toEqual([])
    })
  },
)
