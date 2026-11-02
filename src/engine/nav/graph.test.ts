import { describe, expect, it } from 'vitest'
import type { ModuleConfig, NavGraph } from '../types/module'
import { neighbours, routeBetween, validateNavigation } from './graph'
import { makeConfig } from '../machine/fixtures'

//   bench — rack — door
//     |            |
//     +--- safe ---+
const GRAPH: NavGraph = {
  bench: ['rack', 'safe'],
  rack: ['bench', 'door'],
  door: ['rack', 'safe'],
  safe: ['bench', 'door'],
}

const station = (id: string) => ({
  id,
  position: [0, 0, 4] as [number, number, number],
  defaultLookAt: [0, 1, 0] as [number, number, number],
  labelKey: `t.${id}`,
})

function navConfig(overrides: Partial<ModuleConfig> = {}): ModuleConfig {
  return makeConfig({
    stations: ['bench', 'rack', 'door', 'safe'].map(station),
    navGraph: GRAPH,
    ...overrides,
  })
}

describe('routeBetween', () => {
  it('routes along a direct edge', () => {
    expect(routeBetween(GRAPH, 'bench', 'rack')).toEqual(['bench', 'rack'])
  })

  it('routes the fewest legs, not the authoring order', () => {
    expect(routeBetween(GRAPH, 'bench', 'door')).toHaveLength(3)
  })

  it('is already there when from equals to', () => {
    expect(routeBetween(GRAPH, 'rack', 'rack')).toEqual(['rack'])
  })

  it('returns null when no route exists — never a teleport', () => {
    expect(routeBetween({ a: ['b'], b: [], c: [] }, 'a', 'c')).toBeNull()
  })

  it('respects direction on a one-way edge', () => {
    const oneWay: NavGraph = { a: ['b'], b: [] }
    expect(routeBetween(oneWay, 'a', 'b')).toEqual(['a', 'b'])
    expect(routeBetween(oneWay, 'b', 'a')).toBeNull()
  })

  it('lists neighbours, empty for an unknown station', () => {
    expect(neighbours(GRAPH, 'bench')).toEqual(['rack', 'safe'])
    expect(neighbours(GRAPH, 'nowhere')).toEqual([])
  })
})

describe('validateNavigation', () => {
  it('accepts a well-formed graph', () => {
    expect(validateNavigation(navConfig())).toEqual([])
  })

  it('accepts a module with no stations at all', () => {
    expect(validateNavigation(makeConfig())).toEqual([])
  })

  it('flags an edge pointing at no station', () => {
    const config = navConfig({ navGraph: { ...GRAPH, bench: ['rack', 'attic'] } })
    expect(validateNavigation(config).join(' ')).toContain('attic')
  })

  it('flags a station unreachable from the starting station', () => {
    const config = navConfig({
      stations: [...['bench', 'rack', 'door', 'safe'].map(station), station('island')],
    })
    expect(validateNavigation(config).join(' ')).toContain('island')
  })

  it('flags an arrivalPointId that is not an interaction point', () => {
    const config = navConfig()
    config.stations![1] = { ...config.stations![1], arrivalPointId: 'ghost-point' }
    expect(validateNavigation(config).join(' ')).toContain('ghost-point')
  })

  it('flags a duplicate station id', () => {
    const config = navConfig({
      stations: [station('bench'), station('bench'), station('rack'), station('door'), station('safe')],
    })
    expect(validateNavigation(config).some((p) => p.includes('duplicate'))).toBe(true)
  })
})
