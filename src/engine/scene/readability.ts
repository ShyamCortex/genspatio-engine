/**
 * The readability audit — PURE.
 *
 * READABILITY OVERRIDES REALISM: from the standpoint a step is worked at,
 * every point that step needs must have a clear line of sight — no drum, no
 * pallet, no decorative anything between the trainee's eye and the thing
 * they are being asked to click. Clutter that breaks this rule is a bug in
 * placement, and placement is config — so the audit is a pure function of
 * config, and a test can hold every module to it forever.
 *
 * What is checked: the segment from each station's default eye to the world
 * position of every point a step references (actions, alternatives, focus),
 * against the axis-aligned box of every environment prop instance. Scene
 * objects are NOT occluders here — they are the lesson, placed deliberately;
 * this audit polices the dressing.
 *
 * Multi-station modules work steps from their own standpoints, and the
 * config does not bind steps to stations — so the hard rule is "clear from
 * AT LEAST ONE station", and the per-station detail is returned for the
 * softer judgement calls (a point visible only from across the hall is
 * legal, and worth knowing about).
 */

import type { EnvironmentProp, ModuleConfig } from '../types/module'
import type { Vec3 } from '../types/world'
import { eyePosition, pointInAABB, segmentEntryT } from '../camera/standpoint'
import { pointWorldPosition } from '../tutor/framing'

export interface SightBlock {
  stationId: string
  stepId: string
  pointId: string
  /** Environment prop id standing in the way. */
  blockerId: string
}

export interface ReadabilityReport {
  /** Points blocked from EVERY station during their step — hard failures. */
  issues: SightBlock[]
  /** Every individual blocked sightline, for the softer judgement calls. */
  detail: SightBlock[]
  /** Sightlines examined, so an empty report can be told from a vacuous one. */
  checked: number
}

interface Box {
  id: string
  min: Vec3
  max: Vec3
}

/** Every prop instance as a conservative AABB (rotation ignored on purpose:
 *  a rotated box's true footprint is SMALLER than its axis-aligned hull, so
 *  the audit can only over-report, never miss). */
export function occluderBoxes(props: EnvironmentProp[] | undefined): Box[] {
  const boxes: Box[] = []
  for (const prop of props ?? []) {
    if (!prop.primitive) continue
    const [sx, sy, sz] = prop.primitive.size
    const transforms = [
      { position: prop.position, scale: prop.scale },
      ...(prop.instances ?? []),
    ]
    for (const t of transforms) {
      const k = t.scale ?? 1
      // Planes are sheets: give them a token thickness.
      const half: Vec3 =
        prop.primitive.kind === 'plane'
          ? [(sx / 2) * k, (sy / 2) * k, 0.03]
          : [(sx / 2) * k, (sy / 2) * k, (sz / 2) * k]
      boxes.push({
        id: prop.id,
        min: [t.position[0] - half[0], t.position[1] - half[1], t.position[2] - half[2]],
        max: [t.position[0] + half[0], t.position[1] + half[1], t.position[2] + half[2]],
      })
    }
  }
  return boxes
}

export function auditReadability(config: ModuleConfig): ReadabilityReport {
  const stations = config.stations ?? []
  const boxes = occluderBoxes(config.environment)
  const detail: SightBlock[] = []
  const issues: SightBlock[] = []
  let checked = 0

  for (const step of config.procedure.steps) {
    const pointIds = new Set<string>()
    for (const action of step.actions) {
      pointIds.add(action.pointId)
      for (const alt of action.altPointIds ?? []) pointIds.add(alt)
    }
    for (const id of step.focusPointIds ?? []) pointIds.add(id)

    for (const pointId of pointIds) {
      const point = config.points.find((p) => p.id === pointId)
      if (!point) continue
      const target = pointWorldPosition(config, point)
      if (!target) continue

      let clearFromSomewhere = stations.length === 0
      const blockedHere: SightBlock[] = []

      for (const station of stations) {
        const eye = eyePosition(station)
        checked++
        let blocked = false
        for (const box of boxes) {
          // A box the eye or the target sits inside cannot meaningfully
          // block the line — that is contact, not occlusion.
          if (pointInAABB(eye, box, 0.05) || pointInAABB(target, box, 0.05)) continue
          const t = segmentEntryT(eye, target, box)
          if (t !== null && t > 0.02 && t < 0.98) {
            blocked = true
            blockedHere.push({ stationId: station.id, stepId: step.id, pointId, blockerId: box.id })
          }
        }
        if (!blocked) clearFromSomewhere = true
      }

      detail.push(...blockedHere)
      if (!clearFromSomewhere) {
        // Report each distinct blocker once at the hard level.
        const seen = new Set<string>()
        for (const block of blockedHere) {
          if (seen.has(block.blockerId)) continue
          seen.add(block.blockerId)
          issues.push(block)
        }
      }
    }
  }

  return { issues, detail, checked }
}
