/**
 * Layered material weathering — a patch on MeshStandardMaterial.
 *
 * A real painted enclosure is never one material. Its edges are worn to bare
 * metal where hands and trolleys catch them; grime settles low and in the
 * shadow of every downward face; dust sits only on surfaces that face up;
 * the one place people grab is smudged half-gloss; and roughness varies
 * everywhere, because nothing ages evenly. Uniform surfaces are the second
 * loudest tell of a rendered object (sharp edges are the first).
 *
 * All of it is computed in the shader from geometry alone — no baked maps:
 *
 *   edge wear — an object-space curvature proxy: on axis-aligned primitives
 *               the normal leaves the cardinal axes exactly on bevels and
 *               corners, which is exactly where paint chips;
 *   grime     — object-local height falloff plus world-down facing;
 *   dust      — world-up facing;
 *   smudge    — a gaussian patch around an object-local point (the handle,
 *               the latch), glossier and slightly darker than its surround;
 *   variation — low-frequency roughness noise over everything.
 *
 * Masks use OBJECT-LOCAL positions and object-space normals so weathering is
 * painted onto the part — a rotating handle carries its wear with it instead
 * of swimming through a world-space pattern. Only "up" (dust) and "down"
 * (grime) are world-space, because gravity is.
 *
 * Deterministic by construction: value noise from position, no time, no
 * randomness — the same object weathers identically every run and under the
 * path tracer.
 */

import * as THREE from 'three'
import type { Vec3 } from '../types/world'

export interface WeatheringLayers {
  /** 0..1. Bare-metal edge chipping on bevels and corners. */
  edgeWear?: number
  /** What shows through: colour/roughness/metalness of the bared metal. */
  wearColor?: string
  wearRoughness?: number
  wearMetalness?: number

  /** 0..1. Low-and-under grime accumulation. */
  grime?: number
  grimeColor?: string
  /** Object-local y where grime starts (default: the object's origin). */
  grimeBase?: number
  /** Metres of local height over which grime fades out. Default 0.5. */
  grimeHeight?: number

  /** 0..1. Dust film on upward faces. */
  dust?: number
  dustColor?: string

  /** Fingerprint/grease patch where the part is touched. */
  smudge?: {
    /** Object-local centre of the touched zone. */
    center: Vec3
    /** Falloff radius, metres. */
    radius: number
    /** 0..1 strength. Default 0.8. */
    intensity?: number
    /** How much glossier the greased patch is. Default 0.25. */
    gloss?: number
  }

  /** ± roughness noise amplitude over the whole surface. Default 0.12. */
  roughnessVariation?: number

  /** Decorrelates identical parts so no two weather alike. */
  seed?: number
}

/** Stable identity for material caching. */
export const weatheringKey = (layers: WeatheringLayers | undefined): string =>
  layers ? JSON.stringify(layers) : ''

const GLSL_HELPERS = /* glsl */ `
  varying vec3 vWeatherLocal;
  varying vec3 vWeatherNormalObj;
  varying vec3 vWeatherNormalWorld;
  uniform float uWearAmt;
  uniform vec3 uWearColor;
  uniform float uWearRoughness;
  uniform float uWearMetalness;
  uniform float uGrimeAmt;
  uniform vec3 uGrimeColor;
  uniform float uGrimeBase;
  uniform float uGrimeHeight;
  uniform float uDustAmt;
  uniform vec3 uDustColor;
  uniform vec3 uSmudgeCenter;
  uniform float uSmudgeRadius;
  uniform float uSmudgeAmt;
  uniform float uSmudgeGloss;
  uniform float uRoughVar;
  uniform float uWeatherSeed;

  float wHash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
  float wNoise3(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float n000 = wHash(i);
    float n100 = wHash(i + vec3(1.0, 0.0, 0.0));
    float n010 = wHash(i + vec3(0.0, 1.0, 0.0));
    float n110 = wHash(i + vec3(1.0, 1.0, 0.0));
    float n001 = wHash(i + vec3(0.0, 0.0, 1.0));
    float n101 = wHash(i + vec3(1.0, 0.0, 1.0));
    float n011 = wHash(i + vec3(0.0, 1.0, 1.0));
    float n111 = wHash(i + vec3(1.0, 1.0, 1.0));
    return mix(
      mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
      mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
      f.z
    );
  }
`

/**
 * The mask block: computed once per fragment, consumed by the colour,
 * roughness and metalness injections that follow it in main().
 */
const GLSL_MASKS = /* glsl */ `
  vec3 wNObj = normalize(vWeatherNormalObj);
  vec3 wNWorld = normalize(vWeatherNormalWorld);
  vec3 wAbsN = abs(wNObj);
  // Curvature proxy: zero on any cardinal face, rising on bevels and corners.
  float wEdgeness = 1.0 - max(wAbsN.x, max(wAbsN.y, wAbsN.z));
  float wSeeded = uWeatherSeed * 17.31;
  float wNoiseFine = wNoise3(vWeatherLocal * 24.0 + wSeeded);
  float wNoiseCoarse = wNoise3(vWeatherLocal * 3.1 + wSeeded * 0.7);
  float wWear = uWearAmt * smoothstep(0.04, 0.28, wEdgeness)
    * smoothstep(0.32, 0.72, 0.45 * wNoiseFine + 0.35 * wNoiseCoarse + 0.5 * smoothstep(0.04, 0.4, wEdgeness));
  float wGrime = clamp(
    uGrimeAmt * (
      (1.0 - smoothstep(0.0, max(uGrimeHeight, 1e-3), vWeatherLocal.y - uGrimeBase)) * (0.45 + 0.55 * wNoiseCoarse)
      + 0.45 * clamp(-wNWorld.y, 0.0, 1.0)
    ), 0.0, 1.0);
  float wDust = uDustAmt * smoothstep(0.55, 0.95, wNWorld.y) * (0.55 + 0.45 * wNoiseCoarse);
  vec3 wToSmudge = vWeatherLocal - uSmudgeCenter;
  float wSmudge = uSmudgeAmt
    * exp(-dot(wToSmudge, wToSmudge) / max(uSmudgeRadius * uSmudgeRadius, 1e-6))
    * (0.7 + 0.3 * wNoiseFine);
`

const GLSL_COLOR = /* glsl */ `
  diffuseColor.rgb = mix(diffuseColor.rgb, uWearColor, wWear);
  diffuseColor.rgb = mix(diffuseColor.rgb, uGrimeColor, wGrime * 0.8);
  diffuseColor.rgb = mix(diffuseColor.rgb, uDustColor, wDust * 0.45);
  diffuseColor.rgb *= 1.0 - wSmudge * 0.1;
`

const GLSL_ROUGHNESS = /* glsl */ `
  roughnessFactor = mix(roughnessFactor, uWearRoughness, wWear);
  roughnessFactor = min(roughnessFactor + wGrime * 0.22 + wDust * 0.3, 1.0);
  roughnessFactor = mix(roughnessFactor, max(roughnessFactor - uSmudgeGloss, 0.05), wSmudge);
  roughnessFactor = clamp(roughnessFactor + uRoughVar * (wNoiseCoarse - 0.5) * 2.0, 0.03, 1.0);
`

const GLSL_METALNESS = /* glsl */ `
  metalnessFactor = mix(metalnessFactor, uWearMetalness, wWear);
`

const GLSL_VERTEX = /* glsl */ `
  vWeatherLocal = transformed;
  vWeatherNormalObj = objectNormal;
  vWeatherNormalWorld = normalize(mat3(modelMatrix) * objectNormal);
`

const GLSL_VERTEX_DECL = /* glsl */ `
  varying vec3 vWeatherLocal;
  varying vec3 vWeatherNormalObj;
  varying vec3 vWeatherNormalWorld;
`

/**
 * Patch a standard material in place. Call once, before first render; the
 * layers' values live in uniforms, so they could later be animated without a
 * recompile (a door that wears as the module is replayed is one uniform away).
 */
export function applyWeathering(
  material: THREE.MeshStandardMaterial,
  layers: WeatheringLayers,
): void {
  const smudge = layers.smudge
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uWearAmt: { value: layers.edgeWear ?? 0 },
      uWearColor: { value: new THREE.Color(layers.wearColor ?? '#8f9499') },
      uWearRoughness: { value: layers.wearRoughness ?? 0.35 },
      uWearMetalness: { value: layers.wearMetalness ?? 0.9 },
      uGrimeAmt: { value: layers.grime ?? 0 },
      uGrimeColor: { value: new THREE.Color(layers.grimeColor ?? '#22201c') },
      uGrimeBase: { value: layers.grimeBase ?? 0 },
      uGrimeHeight: { value: layers.grimeHeight ?? 0.5 },
      uDustAmt: { value: layers.dust ?? 0 },
      uDustColor: { value: new THREE.Color(layers.dustColor ?? '#b8b2a4') },
      uSmudgeCenter: { value: new THREE.Vector3(...(smudge?.center ?? [0, 0, 0])) },
      uSmudgeRadius: { value: smudge?.radius ?? 0.1 },
      uSmudgeAmt: { value: smudge ? (smudge.intensity ?? 0.8) : 0 },
      uSmudgeGloss: { value: smudge?.gloss ?? 0.25 },
      uRoughVar: { value: layers.roughnessVariation ?? 0.12 },
      uWeatherSeed: { value: layers.seed ?? 0 },
    })

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${GLSL_VERTEX_DECL}`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>\n${GLSL_VERTEX}`)

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${GLSL_HELPERS}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${GLSL_MASKS}\n${GLSL_COLOR}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${GLSL_ROUGHNESS}`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${GLSL_METALNESS}`)
  }
  // One program serves every weathered material (they differ only in uniform
  // values); without this the renderer would reuse the UNWEATHERED program.
  material.customProgramCacheKey = () => 'weathered'
}

/** Loud-in-tests validation, same doctrine as every other config surface. */
export function validateWeathering(layers: WeatheringLayers): string[] {
  const problems: string[] = []
  const inUnit = (v: number | undefined, name: string) => {
    if (v !== undefined && (v < 0 || v > 1)) problems.push(`${name} ${v} outside 0..1`)
  }
  inUnit(layers.edgeWear, 'edgeWear')
  inUnit(layers.grime, 'grime')
  inUnit(layers.dust, 'dust')
  inUnit(layers.smudge?.intensity, 'smudge.intensity')
  if (layers.smudge && layers.smudge.radius <= 0) {
    problems.push(`smudge.radius ${layers.smudge.radius} must be positive`)
  }
  if (layers.grimeHeight !== undefined && layers.grimeHeight <= 0) {
    problems.push(`grimeHeight ${layers.grimeHeight} must be positive`)
  }
  return problems
}
