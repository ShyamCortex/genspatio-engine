/**
 * The tour as data. The old tutor walked the procedure in code; the port has
 * to walk it identically as config.tour — and the proof is mechanical: the
 * tour's ghost actions, fed through the real machine, must complete the
 * procedure with a clean pass.
 */

import { describe, expect, it } from 'vitest'
import { LOTO_BASE as config } from '../../modules/loto/config/base'
import { ENFORCE_POLICY, replay } from '../machine/procedure'
import { makeTranslate } from '../i18n/I18nProvider'
import { establishingShot } from './framing'
import { narrationText, stripLeadingNumber } from './tutorStore'

const tour = config.tour!

describe('the LOTO tour, ported to config.tour', () => {
  it('exists, and opens and closes on the establishing shot', () => {
    expect(tour.length).toBeGreaterThan(0)
    const wide = establishingShot(config)
    expect(tour[0].cameraTo).toEqual(wide)
    expect(tour[tour.length - 1].cameraTo).toEqual(wide)
    expect(narrationText(makeTranslate(config, 'en'), tour[0])).toContain('Welcome')
  })

  it('performs exactly the whole procedure, in order', () => {
    const expected = config.procedure.steps.flatMap((step) =>
      step.actions.map((action) => action.pointId),
    )
    const ghosts = tour.map((shot) => shot.ghostAction).filter(Boolean)
    expect(ghosts).toEqual(expected)
  })

  it('ghost actions replayed through the real machine give a clean pass', () => {
    const actions = tour
      .filter((shot) => shot.ghostAction)
      .map((shot, i) => ({ pointId: shot.ghostAction!, at: i }))
    const state = replay(config, actions, ENFORCE_POLICY)
    expect(state.status).toBe('passed')
    expect(state.violations).toEqual([])
  })

  it('narrates every shot in resolvable English', () => {
    const t = makeTranslate(config, 'en')
    for (const shot of tour) {
      const line = narrationText(t, shot)
      expect(line, shot.id).not.toBe('')
      // A key that failed to resolve comes back as itself.
      expect(line, shot.id).not.toMatch(/^mod\.loto\./)
      expect(line, shot.id).not.toMatch(/tutor\.(intro|step|outro)/)
    }
  })

  it('never narrates "Step 4. 4." — the title number is stripped', () => {
    const t = makeTranslate(config, 'en')
    for (const shot of tour.filter((s) => s.id?.startsWith('step-'))) {
      expect(narrationText(t, shot)).not.toMatch(/Step \d+\. \d/)
    }
  })

  it('keeps stepIndex in procedure order for the progress readout', () => {
    let last = 0
    for (const shot of tour) {
      if (shot.stepIndex === undefined) continue
      expect(shot.stepIndex).toBeGreaterThanOrEqual(last)
      last = shot.stepIndex
    }
    expect(last).toBe(config.procedure.steps.length - 1)
  })

  it('frames every shot with finite coordinates', () => {
    for (const shot of tour) {
      if (!shot.cameraTo) continue
      for (const v of [...shot.cameraTo.position, ...shot.cameraTo.target]) {
        expect(Number.isFinite(v), shot.id).toBe(true)
      }
    }
  })
})

describe('narration resolution', () => {
  it('joins multiple lines into one utterance', () => {
    const t = makeTranslate(config, 'en')
    const step = tour.find((s) => s.id === 'step-notify')!
    const line = narrationText(t, step)
    expect(line).toMatch(/^Step 1\. /)
    expect(line.split('. ').length).toBeGreaterThan(1)
  })

  it('supports the narrationKey shorthand', () => {
    const t = makeTranslate(config, 'en')
    expect(narrationText(t, { narrationKey: 'tutor.outro' })).toContain('procedure')
  })

  it('strips leading numbers only when asked', () => {
    expect(stripLeadingNumber('4. Lock it off')).toBe('Lock it off')
    const t = makeTranslate(config, 'en')
    const withNumber = narrationText(t, {
      narration: [{ key: 'tutor.step', params: { index: 2, title: { key: config.procedure.steps[1].titleKey } } }],
    })
    // Without stripLeadingNumber the raw numbered title is kept.
    expect(withNumber).toMatch(/Step 2\. \d/)
  })
})
