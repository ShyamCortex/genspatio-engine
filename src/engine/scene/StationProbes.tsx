/**
 * Per-standpoint reflection probes — config.stations[].probe.
 *
 * The scene-wide environment map is shot from wherever the HDRI was authored;
 * a person standing at the panel sees the panel's own wall in the chrome of
 * the isolator handle, not a machine shop's far corner. So on first arrival
 * at a probed station the engine takes one cube capture from the standpoint's
 * eye, PMREM-filters it, caches it for the session, and swaps
 * scene.environment to it. Leave for an unprobed station and the global IBL
 * comes back.
 *
 * Costs: one six-face render per station per session (a few ms, during the
 * arrival beat) and ~130KB of GPU memory at the default 128px. UI meshes
 * (hotspot rings, floor markers) flag themselves `userData.noProbe` and sit
 * the capture out — a reflection with pulsing rings baked into it would be
 * worse than none.
 *
 * A failed capture keeps the global environment: reflection quality must
 * never take the procedure down.
 */

import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { useThree } from '@react-three/fiber'
import type { ModuleConfig, StationConfig, StationProbe } from '../types/module'
import { findStation } from '../types/module'
import { eyePosition } from '../camera/standpoint'
import { useNavStore } from '../nav/navStore'
import { useAppStore } from '../state/appStore'
import { PROBE_RESOLUTION_DEFAULT, probeRunsAtTier } from './probes'

export function StationProbes({ config }: { config: ModuleConfig }) {
  const hasProbes = config.stations?.some((s) => s.probe) ?? false
  if (!hasProbes) return null
  return <ProbeRunner config={config} />
}

function ProbeRunner({ config }: { config: ModuleConfig }) {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const stationId = useNavStore((s) => s.stationId)
  const traveling = useNavStore((s) => s.traveling)
  const quality = useAppStore((s) => s.quality)

  const cache = useRef(new Map<string, THREE.WebGLRenderTarget>())

  useEffect(() => {
    const targets = cache.current
    return () => {
      for (const target of targets.values()) target.dispose()
      targets.clear()
    }
  }, [])

  useEffect(() => {
    // Mid-flight the camera is nowhere; capture on landing, not en route.
    if (traveling || !stationId) return
    const station = findStation(config, stationId)
    const probe = station?.probe
    // Published by StudioEnvironment; the fallback when there is no probe.
    // (If the HDRI finishes loading AFTER a probe swapped in, the global env
    // briefly wins until the next station change — rare, and self-healing.)
    const globalEnv = (scene.userData.globalEnvironment as THREE.Texture | undefined) ?? null

    if (!station || !probe || !probeRunsAtTier(probe, quality)) {
      if (globalEnv) scene.environment = globalEnv
      return
    }

    let target = cache.current.get(station.id)
    if (!target) {
      target = captureProbe(gl, scene, station, probe, globalEnv) ?? undefined
      if (target) cache.current.set(station.id, target)
    }
    if (target) scene.environment = target.texture
  }, [config, gl, scene, stationId, traveling, quality])

  return null
}

function captureProbe(
  gl: THREE.WebGLRenderer,
  scene: THREE.Scene,
  station: StationConfig,
  probe: StationProbe,
  globalEnv: THREE.Texture | null,
): THREE.WebGLRenderTarget | null {
  const resolution = probe.resolution ?? PROBE_RESOLUTION_DEFAULT
  const cubeTarget = new THREE.WebGLCubeRenderTarget(resolution, { type: THREE.HalfFloatType })
  const cubeCamera = new THREE.CubeCamera(0.08, 120, cubeTarget)
  cubeCamera.position.set(...eyePosition(station))

  // UI meshes sit the capture out.
  const hidden: THREE.Object3D[] = []
  scene.traverse((object) => {
    if (object.visible && object.userData.noProbe) {
      object.visible = false
      hidden.push(object)
    }
  })
  // The capture itself is lit by the GLOBAL environment, whatever is currently
  // swapped in — a probe photographing another probe compounds error.
  const previousEnv = scene.environment
  if (globalEnv) scene.environment = globalEnv

  let result: THREE.WebGLRenderTarget | null = null
  try {
    scene.add(cubeCamera)
    cubeCamera.update(gl, scene)
    scene.remove(cubeCamera)
    const pmrem = new THREE.PMREMGenerator(gl)
    result = pmrem.fromCubemap(cubeTarget.texture)
    pmrem.dispose()
  } catch (error) {
    console.warn(`[probes] capture failed at station ${station.id}`, error)
  } finally {
    scene.environment = previousEnv
    for (const object of hidden) object.visible = true
    cubeTarget.dispose()
  }
  return result
}
