import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import type { WeatheringLayers } from './weathering'
import { applyWeathering, validateWeathering, weatheringKey } from './weathering'

/** The include anchors the patch relies on, as a minimal fake shader. */
const fakeShader = () => ({
  uniforms: {} as Record<string, { value: unknown }>,
  vertexShader: '#include <common>\nvoid main(){\n#include <worldpos_vertex>\n}',
  fragmentShader:
    '#include <common>\nvoid main(){\n#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <metalnessmap_fragment>\n}',
})

const LAYERS: WeatheringLayers = {
  edgeWear: 0.6,
  grime: 0.4,
  dust: 0.3,
  smudge: { center: [0, 0.12, 0], radius: 0.1 },
  roughnessVariation: 0.15,
  seed: 3,
}

describe('applyWeathering', () => {
  it('injects every layer into the program and registers its uniforms', () => {
    const material = new THREE.MeshStandardMaterial()
    applyWeathering(material, LAYERS)

    const shader = fakeShader()
    material.onBeforeCompile!(shader as never, null as never)

    // The mask block computes before colour, and the modifiers land after
    // their respective include anchors — order is the correctness here.
    const frag = shader.fragmentShader
    expect(frag.indexOf('float wWear')).toBeGreaterThan(frag.indexOf('#include <color_fragment>'))
    expect(frag.indexOf('uWearColor, wWear')).toBeGreaterThan(frag.indexOf('float wWear'))
    expect(frag.indexOf('roughnessFactor = mix(roughnessFactor, uWearRoughness')).toBeGreaterThan(
      frag.indexOf('#include <roughnessmap_fragment>'),
    )
    expect(frag.indexOf('metalnessFactor = mix(metalnessFactor, uWearMetalness')).toBeGreaterThan(
      frag.indexOf('#include <metalnessmap_fragment>'),
    )
    expect(shader.vertexShader).toContain('vWeatherLocal = transformed')
    expect(shader.vertexShader).toContain('mat3(modelMatrix) * objectNormal')

    for (const name of [
      'uWearAmt', 'uWearColor', 'uGrimeAmt', 'uGrimeBase', 'uDustAmt',
      'uSmudgeCenter', 'uSmudgeRadius', 'uRoughVar', 'uWeatherSeed',
    ]) {
      expect(shader.uniforms[name], name).toBeDefined()
    }
    expect(shader.uniforms.uWearAmt.value).toBe(0.6)
    expect(shader.uniforms.uSmudgeAmt.value).toBe(0.8) // smudge default intensity
  })

  it('zeroes the smudge when none is declared, rather than smudging origin', () => {
    const material = new THREE.MeshStandardMaterial()
    applyWeathering(material, { edgeWear: 0.5 })
    const shader = fakeShader()
    material.onBeforeCompile!(shader as never, null as never)
    expect(shader.uniforms.uSmudgeAmt.value).toBe(0)
  })

  it('separates weathered programs from unweathered ones', () => {
    const material = new THREE.MeshStandardMaterial()
    applyWeathering(material, LAYERS)
    expect(material.customProgramCacheKey()).toBe('weathered')
    expect(new THREE.MeshStandardMaterial().customProgramCacheKey()).not.toBe('weathered')
  })
})

describe('weatheringKey', () => {
  it('is stable for equal layers and distinct for different ones', () => {
    expect(weatheringKey({ ...LAYERS })).toBe(weatheringKey({ ...LAYERS }))
    expect(weatheringKey({ ...LAYERS, seed: 4 })).not.toBe(weatheringKey(LAYERS))
    expect(weatheringKey(undefined)).toBe('')
  })
})

describe('validateWeathering', () => {
  it('accepts the sane and rejects the impossible', () => {
    expect(validateWeathering(LAYERS)).toEqual([])
    expect(validateWeathering({ edgeWear: 1.4 })).toHaveLength(1)
    expect(validateWeathering({ smudge: { center: [0, 0, 0], radius: 0 } })).toHaveLength(1)
    expect(validateWeathering({ grimeHeight: -1 })).toHaveLength(1)
    expect(validateWeathering({ dust: -0.1, grime: 2 })).toHaveLength(2)
  })
})
