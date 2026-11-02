/**
 * Lighting and environment.
 *
 * The single biggest step from "flat 3D" to "photograph of a workshop" is
 * image-based lighting: metal needs something to reflect. Rather than ship an
 * HDRI — megabytes of base64 in a file that has to open off a USB stick —
 * three's RoomEnvironment builds a small studio procedurally and PMREM turns it
 * into a prefiltered probe. Costs a few hundred milliseconds once, and zero
 * bytes in the bundle.
 */

import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js'
import { useThree } from '@react-three/fiber'
import type { QualityTier } from '../types/module'
import type { Vec3 } from '../types/world'
import { TIERS } from './tiers'

export function StudioEnvironment({
  intensity = 1,
  hdriUrl,
  fallbackUrl,
  background = false,
}: {
  intensity?: number
  /** Equirect .hdr (data URI in the single-file build). Omitted = RoomEnvironment. */
  hdriUrl?: string
  /**
   * Also SHOW the map behind the scene, not only light with it.
   *
   * An interior lit by a sky wants the sky in its windows; a workshop wants a
   * flat backdrop and would be actively worse with a horizon in it. So this is
   * opt-in per module, and it needs a PURE SKY map — a location HDRI carries
   * its own ground, which would sit at the wrong height over the module's.
   */
  background?: boolean
  /**
   * Loaded instead if `hdriUrl` fails — the STUDIO 4K map falls back to the
   * bundled 1K rather than leaving the metal with nothing to reflect.
   */
  fallbackUrl?: string
}) {
  const scene = useThree((s) => s.scene)
  const gl = useThree((s) => s.gl)

  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl)
    pmrem.compileEquirectangularShader()
    let target: THREE.WebGLRenderTarget | null = null
    let cancelled = false

    // The GLOBAL environment is also published on scene.userData so the
    // station-probe system can fall back to it (and light its captures by
    // it) after it has swapped scene.environment to a local probe.
    const publish = (texture: THREE.Texture) => {
      scene.environment = texture
      scene.userData.globalEnvironment = texture
    }

    /** The raw equirect, kept for the backdrop; PMREM's output is prefiltered. */
    let sky: THREE.Texture | null = null

    const loadHdri = (url: string, fallback?: string) => {
      // A real place to reflect: the machine-shop HDRI is what makes the
      // metal read as metal. PMREM prefilters it once at load.
      new RGBELoader().load(
        url,
        (texture) => {
          if (cancelled) {
            texture.dispose()
            return
          }
          target = pmrem.fromEquirectangular(texture)
          publish(target.texture)
          if (background) {
            texture.mapping = THREE.EquirectangularReflectionMapping
            sky = texture
            scene.background = texture
          } else {
            texture.dispose()
          }
        },
        undefined,
        () => {
          if (cancelled) return
          console.warn(`[environment] failed to load ${url.slice(0, 64)}…`)
          if (fallback) loadHdri(fallback)
        },
      )
    }

    if (hdriUrl) {
      loadHdri(hdriUrl, fallbackUrl !== hdriUrl ? fallbackUrl : undefined)
    } else {
      const room = new RoomEnvironment()
      target = pmrem.fromScene(room, 0.04)
      publish(target.texture)
      room.dispose?.()
    }

    return () => {
      cancelled = true
      scene.environment = null
      delete scene.userData.globalEnvironment
      if (sky) {
        if (scene.background === sky) scene.background = null
        sky.dispose()
      }
      target?.texture.dispose()
      pmrem.dispose()
    }
  }, [scene, gl, hdriUrl, fallbackUrl, background])

  useEffect(() => {
    scene.environmentIntensity = intensity
  }, [scene, intensity])

  return null
}

/**
 * The ONE realtime light of an HDRI-lit scene: the sun through the skylights,
 * with the only shadow map in the frame. Ambient and bounce come from the
 * environment map — there is no fill and no hemisphere here, by design.
 */
export function SunLight({
  position,
  intensity,
  shadows,
  quality,
  target,
  radius,
}: {
  position: Vec3
  intensity: number
  shadows: boolean
  quality: QualityTier
  /** What the shadow frustum is centred on. Default the origin. */
  target?: Vec3
  /** Half-extent of the shadow frustum, metres. Default 8. */
  radius?: number
}) {
  const size = TIERS[quality].shadowMapSize
  const r = radius ?? 8
  const ref = useRef<THREE.DirectionalLight>(null)

  // A directional light shadows around its TARGET, and the target is a real
  // Object3D that has to be in the scene graph for its matrix to update.
  useEffect(() => {
    const light = ref.current
    if (!light || !target) return
    light.target.position.set(...target)
    light.parent?.add(light.target)
    light.target.updateMatrixWorld()
  }, [target])

  return (
    <directionalLight
      // Remount on size change: three does not rebuild an allocated shadow
      // map when mapSize changes underneath it.
      key={`${size}:${r}`}
      ref={ref}
      position={position}
      intensity={intensity}
      castShadow={shadows}
      shadow-mapSize-width={size}
      shadow-mapSize-height={size}
      shadow-camera-left={-r}
      shadow-camera-right={r}
      shadow-camera-top={r}
      shadow-camera-bottom={-r}
      shadow-camera-near={1}
      shadow-camera-far={r * 5 + 20}
      shadow-bias={-0.0012}
      shadow-normalBias={0.02}
    />
  )
}

interface KeyLightProps {
  color: string
  /** Shadows are the most expensive thing in this scene; the guard turns them off. */
  shadows: boolean
  quality: QualityTier
}

/**
 * One directional key light with a tight shadow frustum, plus a soft fill.
 *
 * A tight frustum matters more than a big shadow map: the scene is about 14
 * units wide, so a 1024 map over exactly that area is sharper than a 2048 map
 * over a default 100-unit box, and a quarter of the memory.
 */
export function KeyLight({ color, shadows, quality }: KeyLightProps) {
  const size = TIERS[quality].shadowMapSize

  return (
    <>
      <directionalLight
        key={size}
        position={[4.5, 7.5, 6]}
        intensity={2.1}
        castShadow={shadows}
        shadow-mapSize-width={size}
        shadow-mapSize-height={size}
        shadow-camera-left={-8}
        shadow-camera-right={8}
        shadow-camera-top={7}
        shadow-camera-bottom={-4}
        shadow-camera-near={1}
        shadow-camera-far={26}
        shadow-bias={-0.0012}
        shadow-normalBias={0.02}
      />
      {/* Fill from the opposite side so the shadowed faces are not black. */}
      <directionalLight position={[-6, 3.5, 4]} intensity={0.45} />
      <hemisphereLight args={['#ffffff', color, 0.35]} />
    </>
  )
}
