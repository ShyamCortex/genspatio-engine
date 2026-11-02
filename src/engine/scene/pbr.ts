/**
 * Physically-based surfaces.
 *
 * Materials are cached and shared: a scene with sixteen objects and four
 * surface types uploads four texture sets, not sixteen. On the integrated
 * graphics this has to run on, texture memory and draw-call state changes are
 * the budget, not triangles.
 *
 * The engine knows how to *build* a surface; it does not know what a rusty
 * motor looks like. Modules supply the maps and the tints.
 */

import * as THREE from 'three'
import type { WeatheringLayers } from './weathering'
import { applyWeathering, weatheringKey } from './weathering'

/** Three JPEGs: base colour, OpenGL-convention normal, and packed AO/rough/metal. */
export interface SurfaceMaps {
  /** Stable id used for caching. */
  id: string
  diff: string
  nor: string
  /** Ambient occlusion in R, roughness in G, metalness in B. */
  arm: string
}

export interface SurfaceOptions {
  color?: string
  /**
   * Texture tiling. Big surfaces need more, small parts need less.
   *
   * A single number tiles both axes equally — correct only on a square face.
   * Box faces carry UV 0..1 whatever their aspect, so a 32×9m wall tiled
   * uniformly stretches its texels three and a half times in one direction.
   * Pass `[u, v]` to match the tiling to the face and keep texel density even
   * across the room.
   */
  repeat?: number | [number, number]
  roughness?: number
  metalness?: number
  normalScale?: number
  envMapIntensity?: number
  emissive?: string
  emissiveIntensity?: number
  transparent?: boolean
  opacity?: number
  flatShading?: boolean
}

const loader = new THREE.TextureLoader()

const textureCache = new Map<string, THREE.Texture>()
const materialCache = new Map<string, THREE.MeshStandardMaterial>()
const allMaterials: THREE.MeshStandardMaterial[] = []

let qualityTier: 'high' | 'low' = 'high'

function loadTexture(url: string, srgb: boolean, repeat: [number, number]): THREE.Texture {
  const key = `${url}|${repeat[0]}x${repeat[1]}|${srgb}`
  const hit = textureCache.get(key)
  if (hit) return hit

  const texture = loader.load(url)
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(repeat[0], repeat[1])
  if (srgb) texture.colorSpace = THREE.SRGBColorSpace
  // Anisotropy is nearly free and is what stops floors turning to mush at a
  // grazing angle, which is exactly how the floor is seen here.
  /**
   * ANISOTROPY 8, not 4.
   *
   * A floor seen at a grazing angle is the one place the difference is
   * obvious: at 4 the tile grid a few metres ahead of a walker smears into a
   * grey wash, and a buyer looking down the length of a hall is looking at
   * exactly that. Three clamps this to whatever the GPU actually supports, so
   * asking for more than a machine has costs nothing.
   */
  texture.anisotropy = 8
  textureCache.set(key, texture)
  return texture
}

/**
 * A shared, cached MeshStandardMaterial. Pass `null` maps for a plain tinted
 * surface — small parts like indicator lamps and buttons read better without
 * texture detail fighting their colour.
 *
 * `weathering` layers procedural edge wear, grime, dust and smudge over the
 * base (weathering.ts). Weathered materials are cached like any other — two
 * parts asking for identical layers share one material, and one shader
 * program serves them all.
 */
export function surface(
  maps: SurfaceMaps | null,
  options: SurfaceOptions = {},
  weathering?: WeatheringLayers,
): THREE.MeshStandardMaterial {
  const {
    color = '#ffffff',
    repeat = 1,
    roughness = 1,
    metalness = maps ? 1 : 0,
    normalScale = 1,
    envMapIntensity = 1,
    emissive = '#000000',
    emissiveIntensity = 0,
    transparent = false,
    opacity = 1,
    flatShading = false,
  } = options

  const tiling: [number, number] = Array.isArray(repeat) ? repeat : [repeat, repeat]

  const key = JSON.stringify([
    maps?.id ?? 'plain',
    color,
    tiling,
    roughness,
    metalness,
    normalScale,
    envMapIntensity,
    emissive,
    emissiveIntensity,
    transparent,
    opacity,
    flatShading,
    weatheringKey(weathering),
  ])
  const hit = materialCache.get(key)
  if (hit) return hit

  const material = new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    envMapIntensity,
    emissive,
    emissiveIntensity,
    transparent,
    opacity,
    flatShading,
  })

  if (maps) {
    material.map = loadTexture(maps.diff, true, tiling)
    // aoMap needs a second UV set; the primitives here have uv only, so the AO
    // channel is left to the roughness/metalness pair rather than faked.
    const armTexture = loadTexture(maps.arm, false, tiling)
    material.roughnessMap = armTexture
    material.metalnessMap = armTexture

    // The normal map is always resolved and stashed, even when the scene is
    // currently running degraded. Building it only in the high tier would mean
    // any material first created during a slow patch could never get its detail
    // back when the machine recovered.
    const normal = loadTexture(maps.nor, false, tiling)
    material.normalScale = new THREE.Vector2(normalScale, normalScale)
    if (qualityTier === 'high') {
      material.normalMap = normal
    } else {
      stashedNormals.set(material.uuid, normal)
    }
  }

  if (weathering) applyWeathering(material, weathering)

  materialCache.set(key, material)
  allMaterials.push(material)
  return material
}

/**
 * Step the surfaces down when the frame-rate guard says the machine cannot
 * keep up. Dropping normal maps is the cheapest meaningful saving: the surfaces
 * keep their colour and their roughness, they just stop being bumpy.
 */
export function setSurfaceQuality(tier: 'high' | 'low'): void {
  if (tier === qualityTier) return
  qualityTier = tier
  for (const material of allMaterials) {
    if (tier === 'low') {
      if (material.normalMap) {
        stashedNormals.set(material.uuid, material.normalMap)
        material.normalMap = null
      }
    } else {
      const saved = stashedNormals.get(material.uuid)
      if (saved) {
        material.normalMap = saved
        stashedNormals.delete(material.uuid)
      }
    }
    material.needsUpdate = true
  }
}

/** Normal maps parked while the scene is running in reduced quality. */
const stashedNormals = new Map<string, THREE.Texture>()

export function disposeSurfaces(): void {
  for (const material of allMaterials) material.dispose()
  for (const texture of textureCache.values()) texture.dispose()
  allMaterials.length = 0
  materialCache.clear()
  textureCache.clear()
}
