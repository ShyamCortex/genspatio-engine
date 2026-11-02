import { describe, expect, it } from 'vitest'
import type { EnvironmentProp } from '../types/module'
import { environmentDrawCallEstimate, validateEnvironment } from './environmentManifest'
import { makeConfig } from '../machine/fixtures'

const box = (id: string, extra: Partial<EnvironmentProp> = {}): EnvironmentProp => ({
  id,
  primitive: { kind: 'box', size: [1, 1, 1], color: '#888888' },
  position: [0, 0, 0],
  ...extra,
})

describe('validateEnvironment', () => {
  it('accepts a well-formed manifest, and no manifest at all', () => {
    expect(validateEnvironment(undefined)).toEqual([])
    expect(
      validateEnvironment([
        box('shelf'),
        box('pillar', { instances: [{ position: [2, 0, 0] }, { position: [4, 0, 0] }] }),
        { id: 'sign', url: 'assets/fire-response/sign.glb', position: [0, 2, 0] },
      ]),
    ).toEqual([])
  })

  it('flags a prop with neither url nor primitive', () => {
    expect(validateEnvironment([{ id: 'ghost', position: [0, 0, 0] }]).join(' ')).toContain(
      'ghost',
    )
  })

  it('flags a remote url — the build must run offline', () => {
    const problems = validateEnvironment([
      { id: 'cdn', url: 'https://cdn.example.com/x.glb', position: [0, 0, 0] },
    ])
    expect(problems.join(' ')).toContain('remote')
  })

  it('flags duplicate ids and non-positive instance scales', () => {
    const problems = validateEnvironment([
      box('a'),
      box('a'),
      box('b', { instances: [{ position: [0, 0, 0], scale: 0 }] }),
    ])
    expect(problems.some((p) => p.includes('duplicate'))).toBe(true)
    expect(problems.some((p) => p.includes('scale'))).toBe(true)
  })

  it('accepts a well-formed catenary and in-range wear', () => {
    expect(
      validateEnvironment([
        {
          id: 'hose',
          primitive: { kind: 'catenary', size: [0.03, 0.8, 6], color: '#222222' },
          position: [0, 3, 0],
          wear: 0.5,
        },
        box('drum', { wear: 0 }),
        box('rack', { wear: 1 }),
      ]),
    ).toEqual([])
  })

  it('flags a degenerate catenary — it would fail silently at runtime', () => {
    const problems = validateEnvironment([
      {
        id: 'invisible',
        primitive: { kind: 'catenary', size: [0, 0.5, 4], color: '#222222' },
        position: [0, 3, 0],
      },
      {
        id: 'pointlike',
        primitive: { kind: 'catenary', size: [0.02, 0.5, 0], color: '#222222' },
        position: [0, 3, 0],
      },
      {
        id: 'inverted',
        primitive: { kind: 'catenary', size: [0.02, -1, 4], color: '#222222' },
        position: [0, 3, 0],
      },
    ])
    expect(problems.some((p) => p.includes('invisible') && p.includes('radius'))).toBe(true)
    expect(problems.some((p) => p.includes('pointlike') && p.includes('span'))).toBe(true)
    expect(problems.some((p) => p.includes('inverted') && p.includes('sag'))).toBe(true)
  })

  it('flags out-of-range wear', () => {
    const problems = validateEnvironment([box('grimy', { wear: 1.5 }), box('clean', { wear: -0.2 })])
    expect(problems.some((p) => p.includes('grimy') && p.includes('wear'))).toBe(true)
    expect(problems.some((p) => p.includes('clean') && p.includes('wear'))).toBe(true)
  })
})

describe('environmentDrawCallEstimate', () => {
  it('counts one draw call per prop regardless of instance count', () => {
    const config = makeConfig({
      environment: [box('a'), box('b', { instances: Array(30).fill({ position: [0, 0, 0] }) })],
    })
    expect(environmentDrawCallEstimate(config)).toBe(2)
  })

  it('is zero for a module without an environment', () => {
    expect(environmentDrawCallEstimate(makeConfig())).toBe(0)
  })
})
