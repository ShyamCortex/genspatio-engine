/**
 * The post chain — cheap on purpose, and tiered.
 *
 *   LOW    — SMAA only. Nothing else earns its milliseconds on the target
 *            machine.
 *   MEDIUM — + bloom (luminance-thresholded: only HDR emissives cross it),
 *            vignette, and chromatic aberration confined to the frame edges.
 *   HIGH   — + N8AO at half resolution, the only screen-space effect allowed.
 *
 * Nothing marches rays and nothing else reads the frame twice — the deal
 * that keeps integrated graphics at 60. Mounted only when a module declares
 * config.scene.post; without it there is no composer at all.
 */

import {
  EffectComposer,
  SMAA,
  Bloom,
  Vignette,
  ChromaticAberration,
  DepthOfField,
  N8AO,
  Noise,
} from '@react-three/postprocessing'
import * as THREE from 'three'
import type { ModuleConfig } from '../types/module'
import { useAppStore } from '../state/appStore'
import { useSessionStore } from '../state/sessionStore'
import { TIERS } from './tiers'

export function PostFX({ config }: { config: ModuleConfig }) {
  const post = config.scene.post
  const quality = useAppStore((s) => s.quality)
  // STUDIO-only: subtle DOF while a step has the camera inspecting one small
  // object — the one moment shallow focus helps instead of distracting.
  const inspecting = useSessionStore((s) =>
    Boolean(
      s.procedure &&
        s.procedure.status === 'running' &&
        config.procedure.steps[s.procedure.stepIndex]?.inspect,
    ),
  )
  if (!post) return null

  const spec = TIERS[quality]

  return (
    <EffectComposer key={`${quality}:${inspecting}`} multisampling={0}>
      <SMAA />
      {spec.ambientOcclusion ? (
        // Full resolution is the benchmark's (and STUDIO's) setting; every
        // tier below runs the half-res compromise.
        <N8AO halfRes={!spec.aoFullRes} aoRadius={1.4} intensity={2.2} distanceFalloff={0.6} />
      ) : (
        <></>
      )}
      {spec.dof && inspecting ? (
        <DepthOfField focusDistance={0.012} focalLength={0.035} bokehScale={2.4} />
      ) : (
        <></>
      )}
      {spec.bloom && post.bloom ? (
        <Bloom mipmapBlur intensity={0.45} luminanceThreshold={1.0} luminanceSmoothing={0.15} radius={0.7} />
      ) : (
        <></>
      )}
      {spec.bloom && post.vignette ? <Vignette darkness={0.5} offset={0.3} /> : <></>}
      {spec.bloom && post.chromaticAberration ? (
        <ChromaticAberration
          offset={new THREE.Vector2(0.0009, 0.0006)}
          radialModulation
          modulationOffset={0.45}
        />
      ) : (
        <></>
      )}
      {/* Film grain, benchmark value — the last trace of digital cleanliness
          off the frame. HIGH-tier and above. */}
      {spec.grain && post.grain ? <Noise opacity={0.06} /> : <></>}
    </EffectComposer>
  )
}
