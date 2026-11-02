import { describe, expect, it } from 'vitest'
import type { ModuleConfig } from '../types/module'
import { auditReadability, occluderBoxes } from './readability'
import { LOTO_BASE } from '../../modules/loto/config/base'
import { FIRE_BASE } from '../../modules/fire-response/config/base'

describe('occluderBoxes', () => {
  it('boxes every instance, scaled, and gives planes a token thickness', () => {
    const boxes = occluderBoxes([
      {
        id: 'crate',
        primitive: { kind: 'box', size: [1, 2, 1], color: '#888' },
        position: [0, 1, 0],
        instances: [{ position: [5, 1, 0], scale: 2 }],
      },
      {
        id: 'sheet',
        primitive: { kind: 'plane', size: [2, 2, 0], color: '#888' },
        position: [0, 1, -4],
      },
    ])
    expect(boxes).toHaveLength(3)
    expect(boxes[0].min).toEqual([-0.5, 0, -0.5])
    expect(boxes[1].max).toEqual([6, 3, 1])
    expect(boxes[2].max[2] - boxes[2].min[2]).toBeCloseTo(0.06, 6)
  })
})

describe('auditReadability', () => {
  it('catches a crate parked in front of a step target', () => {
    // One station only: with nowhere else to stand, a blocked line is a
    // hard issue by definition.
    const config: ModuleConfig = {
      ...LOTO_BASE,
      stations: (LOTO_BASE.stations ?? []).slice(0, 1),
      environment: [
        {
          id: 'offending-crate',
          // Dead centre of the line from the view station to the isolator.
          primitive: { kind: 'box', size: [1.4, 2.4, 1.4], color: '#888' },
          position: [-0.5, 1.2, 1.6],
        },
      ],
    }
    const report = auditReadability(config)
    const blockers = new Set(report.issues.map((issue) => issue.blockerId))
    expect(blockers).toContain('offending-crate')
    // And it names the step and point, so the fix is a lookup, not a hunt.
    const hit = report.issues.find((issue) => issue.blockerId === 'offending-crate')!
    expect(hit.pointId).toBeTruthy()
    expect(hit.stepId).toBeTruthy()
  })

  it('ignores boxes the target itself sits inside — contact is not occlusion', () => {
    const config: ModuleConfig = {
      ...LOTO_BASE,
      environment: [
        {
          id: 'housing',
          primitive: { kind: 'box', size: [8, 4, 3], color: '#888' },
          position: [0, 1.5, -2.5],
        },
      ],
    }
    // Every wall-mounted target is inside this giant box; none may be
    // reported as blocked by it.
    const report = auditReadability(config)
    expect(report.issues.filter((i) => i.blockerId === 'housing')).toHaveLength(0)
  })

  // -------------------------------------------------------------------------
  // THE PART-D CONTRACT, held for both shipped modules: no clutter may stand
  // between any station and any step target. This test IS the audit report;
  // a placement regression fails CI with the exact blocker named.
  // -------------------------------------------------------------------------

  it('LOTO: every step target is clear from the working standpoint', () => {
    const report = auditReadability(LOTO_BASE)
    expect(report.checked).toBeGreaterThan(50)
    expect(report.issues).toEqual([])
    // Stronger than the hard rule asks: the clutter is placed so every
    // target is clear from EVERY station, not merely from one.
    expect(report.detail).toEqual([])
  })

  it('fire-response: every step target is clear from at least one station', () => {
    const report = auditReadability(FIRE_BASE)
    expect(report.checked).toBeGreaterThan(40)
    expect(report.issues).toEqual([])
  })
})
