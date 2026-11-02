/**
 * The pure parts of Tutor mode: how it frames a shot, and how it words a line.
 *
 * The tour itself is an async loop over speech and timers, which is not
 * something to unit-test; these are the bits that can be wrong silently.
 */

import { describe, expect, it } from 'vitest'
import { establishingShot, pointWorldPosition, shotFor } from './framing'
import { stripLeadingNumber } from './tutorStore'
import { estimateDuration } from './speech'
import { LOTO_BASE as config } from '../../modules/loto/config/base'
import { PT } from '../../modules/loto/config/ids'

const pointOf = (id: string) => {
  const point = config.points.find((p) => p.id === id)
  if (!point) throw new Error(`no point ${id}`)
  return point
}

describe('framing', () => {
  it('places a point in world space relative to its object', () => {
    const point = pointOf(PT.isolatorHandle)
    const object = config.scene.objects.find((o) => o.id === point.objectId)!
    const world = pointWorldPosition(config, point)!

    expect(world[0]).toBeCloseTo(object.position[0] + point.offset[0], 5)
    expect(world[1]).toBeCloseTo(object.position[1] + point.offset[1], 5)
    expect(world[2]).toBeCloseTo(object.position[2] + point.offset[2], 5)
  })

  it('respects a rotated parent object', () => {
    const rotated = {
      ...config,
      scene: {
        ...config.scene,
        objects: [{ id: 'r', renderer: 'x', position: [0, 0, 0] as [number, number, number], rotationY: Math.PI / 2 }],
      },
      points: [
        {
          id: 'p',
          objectId: 'r',
          offset: [1, 0, 0] as [number, number, number],
          labelKey: 'k',
          kind: 'button' as const,
        },
      ],
    }
    const world = pointWorldPosition(rotated, rotated.points[0])!
    // A quarter turn about Y sends local +X to world -Z.
    expect(world[0]).toBeCloseTo(0, 5)
    expect(world[2]).toBeCloseTo(-1, 5)
  })

  it('returns null for a point whose object is missing', () => {
    expect(
      pointWorldPosition(config, { ...pointOf(PT.notice), objectId: 'nope' }),
    ).toBeNull()
  })

  it('stands the camera in front of the point, looking at it', () => {
    for (const id of [PT.notice, PT.isolatorHandle, PT.panelTerminals, PT.allClear]) {
      const point = pointOf(id)
      const focus = pointWorldPosition(config, point)!
      const shot = shotFor(config, point)!

      expect(shot.target).toEqual(focus)
      // In front (this is a wall-facing workshop, approached from +Z)...
      expect(shot.position[2]).toBeGreaterThan(focus[2])
      // ...above eye level of the point, and never inside the back wall.
      expect(shot.position[1]).toBeGreaterThan(focus[1])
      expect(shot.position[2]).toBeGreaterThan(-3)
    }
  })

  it('swings the camera towards the middle of the room, not dead-on', () => {
    const left = shotFor(config, pointOf(PT.notice))! // far left of the scene
    const right = shotFor(config, pointOf(PT.provingTerminals))! // right of centre
    const leftFocus = pointWorldPosition(config, pointOf(PT.notice))!
    const rightFocus = pointWorldPosition(config, pointOf(PT.provingTerminals))!

    // Each shot steps back towards the centre line, so they lean opposite ways.
    expect(left.position[0] - leftFocus[0]).toBeGreaterThan(0)
    expect(right.position[0] - rightFocus[0]).toBeLessThan(0)
  })

  it('has an establishing shot that differs from the fixed view', () => {
    const shot = establishingShot(config)
    expect(shot.target).toEqual(config.scene.camera.target)
    expect(shot.position).not.toEqual(config.scene.camera.position)
  })

  it('can frame every point the procedure uses', () => {
    for (const step of config.procedure.steps) {
      for (const action of step.actions) {
        const point = config.points.find((p) => p.id === action.pointId)!
        expect(shotFor(config, point), action.pointId).not.toBeNull()
      }
    }
  })
})

describe('narration wording', () => {
  it('drops the number the step title already carries', () => {
    expect(stripLeadingNumber('4. Lock it off')).toBe('Lock it off')
    expect(stripLeadingNumber('1) Notify')).toBe('Notify')
    expect(stripLeadingNumber('  8.  Restore')).toBe('Restore')
  })

  it('leaves a title that has no number alone', () => {
    expect(stripLeadingNumber('Lock it off')).toBe('Lock it off')
    expect(stripLeadingNumber('మూడు అడుగులు')).toBe('మూడు అడుగులు')
  })

  it('never produces "Step 4. 4." for any step in the module', () => {
    for (const step of config.procedure.steps) {
      const english = config.locales.en[step.titleKey]
      expect(stripLeadingNumber(english), step.id).not.toMatch(/^\d/)
    }
  })
})

describe('speech pacing', () => {
  it('gives longer lines more time', () => {
    const short = estimateDuration('Press STOP')
    const long = estimateDuration(
      'Prove the tester on a known live source, then test the panel terminals, then prove the tester again.',
    )
    expect(long).toBeGreaterThan(short)
  })

  it('never returns a duration too short to read', () => {
    expect(estimateDuration('Go')).toBeGreaterThanOrEqual(1000)
  })
})
