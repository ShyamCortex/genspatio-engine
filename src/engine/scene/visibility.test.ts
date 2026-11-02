import { describe, expect, it } from 'vitest'
import type { ModuleConfig, StationConfig } from '../types/module'
import {
  CULL_RADIUS_DEFAULT,
  computeVisibleSets,
  rendersAt,
  stationSees,
  stepObjectIds,
  validateVisibleSets,
  visibilityCandidates,
  visibleSetOf,
} from './visibility'
import { probeRunsAtTier, validateProbes } from './probes'
import { LOTO_BASE } from '../../modules/loto/config/base'
import { FIRE_BASE } from '../../modules/fire-response/config/base'

/** A narrow standpoint at the origin: ±0.6 yaw, looking down −Z. */
const NARROW: StationConfig = {
  id: 'narrow',
  position: [0, 0, 0],
  eyeHeight: 1.65,
  defaultLookAt: [0, 1.65, -4],
  yawLimits: [-0.6, 0.6],
  pitchLimits: [-0.4, 0.3],
  dollyRange: [-0.3, 0.6],
  labelKey: 'x',
}

describe('stationSees', () => {
  it('sees what sits in front of it', () => {
    expect(stationSees(NARROW, 45, [0, 1.5, -3], 0.5)).toBe(true)
  })

  it('cannot see behind itself when the yaw clamp forbids turning', () => {
    expect(stationSees(NARROW, 45, [0, 1.5, 6], 0.5)).toBe(false)
  })

  it('finds things reachable only at the edge of the swing', () => {
    // ~50° off the default view: outside the raw frustum, inside yaw+fov.
    expect(stationSees(NARROW, 45, [-4, 1.5, -3.2], 0.5)).toBe(true)
  })

  it('a big enough radius is seen even mostly off-axis', () => {
    expect(stationSees(NARROW, 45, [5, 1.5, -4], 4.5)).toBe(true)
  })

  it('treats standing next to something as seeing it', () => {
    expect(stationSees(NARROW, 45, [0.3, 1.6, 0.2], 0.3)).toBe(true)
  })

  it('respects the far cutoff', () => {
    expect(stationSees(NARROW, 45, [0, 1.5, -80], 0.5)).toBe(true)
    expect(stationSees(NARROW, 45, [0, 1.5, -80], 0.5, { far: 40 })).toBe(false)
  })
})

describe('stepObjectIds', () => {
  it('collects the lock step’s parents: shelf tools and the isolator', () => {
    // Step 3 of LOTO is lock: hasp pickup/fit, padlock pickup/fit.
    const ids = stepObjectIds(LOTO_BASE, 3)
    expect(ids).toEqual(new Set(['hasp', 'isolator', 'padlock']))
  })

  it('collects a single-action step’s one parent', () => {
    expect(stepObjectIds(LOTO_BASE, 0)).toEqual(new Set(['noticeBoard']))
  })

  it('is empty out of range — no procedure, nothing protected', () => {
    expect(stepObjectIds(LOTO_BASE, -1).size).toBe(0)
    expect(stepObjectIds(LOTO_BASE, 99).size).toBe(0)
  })
})

describe('rendersAt', () => {
  const set = new Set(['a'])
  it('renders everything when no set is in force', () => {
    expect(rendersAt('b', null)).toBe(true)
  })
  it('culls what the set omits', () => {
    expect(rendersAt('b', set)).toBe(false)
    expect(rendersAt('a', set)).toBe(true)
  })
  it('never culls a protected id', () => {
    expect(rendersAt('b', set, new Set(['b']))).toBe(true)
  })
})

describe('visibleSetOf', () => {
  it('is null for stations without sets — which is BOTH shipped modules', () => {
    expect(visibleSetOf(LOTO_BASE, 'view')).toBeNull()
    for (const station of FIRE_BASE.stations ?? []) {
      expect(visibleSetOf(FIRE_BASE, station.id)).toBeNull()
    }
    expect(visibleSetOf(LOTO_BASE, null)).toBeNull()
  })
})

/**
 * WHY NEITHER MODULE SHIPS VISIBILITY SETS — a measured decision, not an
 * oversight, and this test is here to overturn it automatically if the
 * geometry ever changes enough to make culling worth its config.
 *
 * The standpoint-culling premise is that a clamped camera cannot see much of
 * the room, so most of it need not be drawn. Measured against the real
 * configs, that premise does not hold here: both rooms are small relative to
 * their stations' swing (yaw limits of ±1.2 to ±2.4 rad plus the fov's own
 * half-angle put 200°+ of the room inside every standpoint's envelope), so
 * the widest station sees EVERYTHING and nothing is dead weight anywhere.
 *
 * Committing sets that cull nothing would cost config bulk and a regenerate
 * step on every layout change, and buy zero draw calls. So `visibleSet` stays
 * unset — the engine treats that as "render everything", exactly as before —
 * and the machinery waits for a module that earns it: a long hall with narrow
 * standpoints, where the far end genuinely leaves the frustum union.
 */
describe('does standpoint culling pay for the shipped modules?', () => {
  const savings = (config: ModuleConfig) => {
    const sets = computeVisibleSets(config)
    const total = config.scene.objects.length + (config.environment ?? []).length
    const worst = Math.max(...Object.values(sets).map((list) => list.length))
    return { total, worst, saved: total - worst }
  }

  it('LOTO: the widest standpoint sees the whole bay, so culling saves nothing', () => {
    const { total, worst, saved } = savings(LOTO_BASE)
    expect(worst).toBe(total)
    expect(saved).toBe(0)
  })

  it('fire-response: the same, even across its 32m hall', () => {
    const { total, worst, saved } = savings(FIRE_BASE)
    expect(worst).toBe(total)
    expect(saved).toBe(0)
  })
})

describe('computeVisibleSets', () => {
  it('LOTO’s single standpoint sees every scene object', () => {
    // The instructor spot faces the whole layout; a sweep that culled any
    // interactive object would be lying. (Environment dressing may or may
    // not make the set — that is the sweep doing its job.)
    const seen = new Set(computeVisibleSets(LOTO_BASE).view)
    for (const object of LOTO_BASE.scene.objects) {
      expect(seen, `station "view" must see ${object.id}`).toContain(object.id)
    }
  })

  it('a narrow synthetic station culls what it cannot swing to', () => {
    const config: ModuleConfig = {
      ...LOTO_BASE,
      scene: {
        ...LOTO_BASE.scene,
        camera: { ...LOTO_BASE.scene.camera, fov: 45 },
        objects: [
          { id: 'ahead', renderer: 'x', position: [0, 1.5, -3] },
          { id: 'behind', renderer: 'x', position: [0, 1.5, 6], cullRadius: 0.4 },
        ],
      },
      environment: [
        {
          id: 'side-prop',
          primitive: { kind: 'box', size: [0.5, 0.5, 0.5], color: '#888' },
          position: [20, 1, 0],
          instances: [{ position: [-2, 1, -3] }],
        },
      ],
      stations: [NARROW],
    }
    const sets = computeVisibleSets(config)
    expect(sets.narrow).toContain('ahead')
    expect(sets.narrow).not.toContain('behind')
    // One instance in view keeps the whole instanced prop.
    expect(sets.narrow).toContain('side-prop')
  })

  it('scales the default radius by the object’s own scale', () => {
    const candidates = visibilityCandidates({
      ...LOTO_BASE,
      scene: {
        ...LOTO_BASE.scene,
        objects: [{ id: 'big', renderer: 'x', position: [0, 0, 0], scale: 2 }],
      },
      environment: [],
    })
    expect(candidates[0].radius).toBe(CULL_RADIUS_DEFAULT * 2)
  })
})

describe('validation', () => {
  it('both real configs pass — no sets, no probes, nothing to complain about', () => {
    expect(validateVisibleSets(LOTO_BASE)).toEqual([])
    expect(validateVisibleSets(FIRE_BASE)).toEqual([])
    expect(validateProbes(LOTO_BASE.stations)).toEqual([])
    expect(validateProbes(FIRE_BASE.stations)).toEqual([])
  })

  it('flags unknown ids and empty sets', () => {
    const config: ModuleConfig = {
      ...LOTO_BASE,
      stations: [
        { ...NARROW, id: 'a', visibleSet: ['panel', 'no-such-thing'] },
        { ...NARROW, id: 'b', visibleSet: [] },
      ],
    }
    const problems = validateVisibleSets(config)
    expect(problems).toHaveLength(2)
    expect(problems[0]).toContain('no-such-thing')
    expect(problems[1]).toContain('render nothing')
  })

  it('flags probe resolutions that are not sane powers of two', () => {
    const bad = (resolution: number) =>
      validateProbes([{ ...NARROW, probe: { resolution } }])
    expect(bad(100)).toHaveLength(1)
    expect(bad(1024)).toHaveLength(1)
    expect(bad(16)).toHaveLength(1)
    expect(bad(128)).toEqual([])
  })
})

describe('probeRunsAtTier', () => {
  it('defaults to medium and above — LITE keeps the global probe', () => {
    expect(probeRunsAtTier({}, 'low')).toBe(false)
    expect(probeRunsAtTier({}, 'medium')).toBe(true)
    expect(probeRunsAtTier({}, 'high')).toBe(true)
  })
  it('honours an explicit minTier', () => {
    expect(probeRunsAtTier({ minTier: 'high' }, 'medium')).toBe(false)
    expect(probeRunsAtTier({ minTier: 'low' }, 'low')).toBe(true)
  })
})
