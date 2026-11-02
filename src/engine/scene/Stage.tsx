/**
 * The 3D stage plus everything layered over it in the DOM.
 *
 * All text lives in the DOM rather than in the scene: crisp at any projector
 * resolution, translatable, selectable, and free to render.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import * as THREE from 'three'
import { Canvas, useThree } from '@react-three/fiber'
import type { InteractionPoint, ModuleConfig } from '../types/module'
import { findTool, resolveFeatures } from '../types/module'
import type { World } from '../types/world'
import { text } from '../types/world'
import { useAppStore, paletteForView } from '../state/appStore'
import { useT } from '../i18n/I18nProvider'
import { PALETTES } from '../theme/tokens'
import { CameraRig } from './cameraRig'
import { QualityGuard } from './controllers'
import { ObjectLayer } from './ObjectLayer'
import { EnvironmentLayer } from './EnvironmentLayer'
import { ArchitectureLayer } from '../architecture/ArchitectureLayer'
import { RoomVolumes } from '../info/RoomVolumes'
import { PlacementLayer } from '../placement/PlacementLayer'
import { InfoCardView } from '../info/InfoCardView'
import { infoState } from '../info/infoStore'
import { AmbientLayer } from './AmbientLayer'
import { LightShaftLayer } from './LightShaftLayer'
import { ContactShadows } from './ContactShadows'
import { ConsequenceFX } from './ConsequenceFX'
import { AudioLayer } from '../audio/AudioLayer'
import { KeyLight, StudioEnvironment, SunLight } from './environment'
import { rendererBackend } from './backend'
import { PostFX } from './PostFX'
import { TickDriver, moduleNeedsTick } from './TickDriver'
import { ContinuousTargets } from '../interaction/ContinuousTargets'
import { StandpointCamera } from '../camera/StandpointCamera'
import { WalkCamera } from '../camera/WalkCamera'
import { DoorLayer } from '../architecture/DoorLayer'
import { OcclusionFade } from '../camera/OcclusionFade'
import { StationHotspots } from '../nav/StationHotspots'
import { StationProbes } from './StationProbes'
import { stepObjectIds, visibleSetOf } from './visibility'
import { studioHdriUrl } from '../state/studioAssets'
import { useNavStore } from '../nav/navStore'
import { useWalkStore } from '../state/walkStore'
import { useSessionStore } from '../state/sessionStore'
import { useTutorStore } from '../tutor/tutorStore'
import { play, setMotorRunning } from '../audio/sfx'

interface StageProps {
  config: ModuleConfig
  world: World
  focusPointIds: string[]
  donePointIds: string[]
  showHotspots?: boolean
  bare?: boolean
  children?: ReactNode
  onActivate: (pointId: string) => void
}

export function Stage({
  config,
  world,
  focusPointIds,
  donePointIds,
  showHotspots = true,
  bare,
  children,
  onActivate,
}: StageProps) {
  const t = useT()
  /** Which camera system this module wants. See ModuleFeatures.walk. */
  const walkthrough = resolveFeatures(config).walk
  const teachView = useAppStore((s) => s.teachView)
  const quality = useAppStore((s) => s.quality)
  const frozen = useAppStore((s) => s.frozen)
  const viewResetKey = useAppStore((s) => s.viewResetKey)
  const palette = PALETTES[paletteForView(teachView)]

  // What the tour is calling out, if one is running.
  const tutorRunning = useTutorStore((s) => s.running)
  const tourFocusMeshId = useTutorStore((s) => s.focusMeshId)
  const tourHighlight = useTutorStore((s) => s.highlight)

  // Per-standpoint visibility. Null = no culling: stations without sets, a
  // module without stations, and every frame of a travel flight (a set
  // popping mid-flight is worse than drawing everything for 900ms). The
  // current step's targets are protected from culling unconditionally.
  const stationId = useNavStore((s) => s.stationId)
  const traveling = useNavStore((s) => s.traveling)
  const stepIndex = useSessionStore((s) =>
    s.procedure && s.procedure.status === 'running' ? s.procedure.stepIndex : -1,
  )
  const visibleSet = useMemo(
    () => (traveling ? null : visibleSetOf(config, stationId)),
    [config, stationId, traveling],
  )

  // Which storey the trainee is standing on. Room hover volumes stack, so
  // only this level's are mounted — otherwise the terrace box sits over the
  // living room and answers for it.
  const walkLevel = useWalkStore((s) => s.level)
  const standingLevel = useMemo(
    () =>
      walkthrough
        ? walkLevel
        : (config.stations?.find((s) => s.id === stationId)?.level ?? null),
    [config, stationId, walkthrough, walkLevel],
  )

  // A card left hanging while the pointer is somewhere else entirely — mid
  // walk, or after a floor change — reads as a bug.
  useEffect(() => {
    infoState().clear()
  }, [stationId, traveling, frozen])
  const protectedObjectIds = useMemo(() => stepObjectIds(config, stepIndex), [config, stepIndex])

  // The 4K environment is a STUDIO-only, sibling-directory asset: resolved
  // once when the tier is first entered, null everywhere else.
  const [studioHdri, setStudioHdri] = useState<string | null>(null)
  useEffect(() => {
    if (quality !== 'studio' || !config.scene.environmentHdri) {
      setStudioHdri(null)
      return
    }
    let cancelled = false
    void studioHdriUrl().then((url) => {
      if (!cancelled) setStudioHdri(url)
    })
    return () => {
      cancelled = true
    }
  }, [quality, config])

  const [hovered, setHovered] = useState<InteractionPoint | null>(null)

  const handleActivate = useCallback(
    (point: InteractionPoint) => {
      if (frozen) return
      play('click')
      onActivate(point.id)
    },
    [frozen, onActivate],
  )

  // What is in the trainee's hand is a world fact under a key the MODULE
  // names (config.inventory). No inventory config, no chip — the engine has
  // no key of its own to guess with.
  const equippedKey = config.inventory?.equippedKey
  const carrying = equippedKey ? text(world, equippedKey) : ''
  const shadowsOn = quality !== 'low'

  return (
    <div className={`stage ${bare ? 'stage--bare' : ''}`}>
      <Canvas
        className="stage__canvas"
        // Ceiling only — the QualityGuard clamps to the ACTIVE tier's cap
        // every tier change (1 / 1.5 / 1.5 / 2).
        dpr={[1, 2]}
        shadows={shadowsOn ? 'soft' : false}
        gl={{
          antialias: true,
          powerPreference: 'high-performance',
          alpha: false,
          // Filmic tone mapping is what stops the bright metal blowing out to
          // pure white under image-based lighting.
          toneMapping: THREE.ACESFilmicToneMapping,
          // A module may pin its exposure (scene.exposure) to match a
          // reference; Teach view keeps its usual 15% lift on top, because a
          // projector eats brightness whatever the module wants.
          toneMappingExposure: config.scene.exposure
            ? config.scene.exposure * (teachView ? 1.15 : 1)
            : teachView
              ? 1.15
              : 1.0,
        }}
        camera={{
          position: config.scene.camera.position,
          fov: config.scene.camera.fov,
          // Tight near plane: a standpoint camera lives close to geometry,
          // and a wall 30cm away must not be sliced open.
          near: 0.08,
          far: 120,
        }}
        aria-label={t('a11y.canvas')}
      >
        {/* Fog and background share a colour, so the far end of a hall
            dissolves into haze instead of silhouetting against the clear. */}
        {/* A module showing its sky owns the backdrop; a flat colour here
            would be drawn over it every frame. */}
        {!config.scene.skybox && (
          <color attach="background" args={[config.scene.fog?.color ?? palette.sceneBg]} />
        )}
        {config.scene.fog && (
          <fogExp2 attach="fog" args={[config.scene.fog.color, config.scene.fog.density]} />
        )}

        <StudioEnvironment
          // The HDRI carries all fill light, so it runs hotter; the legacy
          // rig keeps its original numbers for modules without one.
          intensity={
            config.scene.environmentHdri ? (teachView ? 0.85 : 1.1) : teachView ? 0.75 : 1
          }
          // STUDIO swaps in the 4K sibling-directory map when the manifest
          // offers one; every other tier keeps the bundled 1K, offline.
          hdriUrl={studioHdri ?? config.scene.environmentHdri}
          fallbackUrl={config.scene.environmentHdri}
          background={config.scene.skybox}
        />
        {config.scene.environmentHdri ? (
          // HDRI-lit scene: the image is the ambience, the sun is the only light.
          <SunLight
            position={config.scene.sun?.position ?? [4, 12, 5]}
            intensity={config.scene.sun?.intensity ?? 2.4}
            shadows={shadowsOn}
            quality={quality}
            target={config.scene.sun?.target}
            radius={config.scene.sun?.radius}
          />
        ) : (
          <KeyLight color={palette.floor} shadows={shadowsOn} quality={quality} />
        )}

        {walkthrough ? (
          /**
           * Walkthrough modules: free walking inside, orbit outside, and NO
           * occlusion fade. A house you can see through is not a house you
           * are selling, and the fade is the standpoint camera's third safety
           * net against a wall it could not otherwise avoid — a walker simply
           * does not walk into walls.
           */
          <WalkCamera config={config} />
        ) : config.stations?.length ? (
          // Standpoint modules: the camera is a person at the current station.
          <>
            <StandpointCamera config={config} />
            <OcclusionFade config={config} />
            <StationProbes config={config} />
          </>
        ) : (
          // A module with no stations keeps the fixed authored view.
          <CameraRig camera={config.scene.camera} resetKey={viewResetKey} />
        )}
        <QualityGuard />
        <BackendProbe />
        <SceneBridge />
        {moduleNeedsTick(config) && (
          <>
            <TickDriver config={config} />
            <ContinuousTargets config={config} palette={palette} />
          </>
        )}

        <ArchitectureLayer config={config} />
        {walkthrough && <DoorLayer config={config} />}
        {/* Room hover volumes for the storey being stood on. Frozen means the
            instructor is talking over a still scene, so nothing responds. */}
        {/* Room hover belongs to someone who is IN a room. Orbiting the
            outside of a house and being told the elevation is the living
            room is a category error, so the volumes come off out there. */}
        {!frozen && (!walkthrough || standingLevel) && (
          <RoomVolumes config={config} level={standingLevel} />
        )}
        <PlacementLayer config={config} />
        <EnvironmentLayer config={config} visibleSet={visibleSet} />
        <AmbientLayer config={config} world={world} />
        <LightShaftLayer config={config} />
        <ContactShadows config={config} />
        <AudioLayer config={config} world={world} />
        {resolveFeatures(config).consequences && <ConsequenceFX config={config} />}

        <ObjectLayer
          config={config}
          world={world}
          palette={palette}
          focusPointIds={focusPointIds}
          donePointIds={donePointIds}
          teachView={teachView}
          quality={quality}
          showHotspots={showHotspots && !frozen}
          onHover={setHovered}
          onActivate={handleActivate}
          tourFocusMeshId={tutorRunning ? tourFocusMeshId : null}
          tourHighlight={tutorRunning ? tourHighlight : 'none'}
          visibleSet={visibleSet}
          protectedObjectIds={protectedObjectIds}
        />

        {config.stations?.length && !walkthrough ? (
          <StationHotspots config={config} palette={palette} enabled={!frozen} />
        ) : null}

        <PostFX config={config} />
      </Canvas>

      <div className="stage__overlay">
        {children}
        <InfoCardView />
        {hovered && !frozen && <HoverLabel label={t(hovered.labelKey)} />}
        {carrying && (
          <div className="carrying">
            {t('run.carrying', { item: t(carryingLabel(config, carrying)) })}
          </div>
        )}
        {teachView && <BackendBadge />}
      </div>
    </div>
  )
}

/**
 * The label for whatever is equipped: a declared tool's label first, else the
 * label of the pickup point that granted it (the pre-inventory convention).
 */
function carryingLabel(config: ModuleConfig, carrying: string): string {
  const tool = findTool(config, carrying)
  if (tool) return tool.labelKey
  const source = config.points.find((p) => p.carries === carrying)
  return source?.labelKey ?? carrying
}

function HoverLabel({ label }: { label: string }) {
  return (
    <div className="scene-label" style={{ left: '50%', top: 18 }}>
      {label}
    </div>
  )
}

// ---------------------------------------------------------------------------

/** Reads the real graphics backend once, so the badge cannot overstate it. */
const backend = { api: '', device: '', webgpuAvailable: false, read: false }

function BackendProbe() {
  const gl = useThree((s) => s.gl)
  useEffect(() => {
    if (backend.read) return
    Object.assign(backend, rendererBackend(gl), { read: true })
  }, [gl])
  return null
}

/**
 * Dev-only handle on the live scene graph.
 *
 * The 3D layers can only be inspected from inside the canvas, and r3f keeps
 * its store off the DOM element — so without this there is no way to check
 * from the console that a layer actually mounted, only that React thought it
 * did. Stripped from production by the import.meta.env.DEV guard, same as the
 * procedure bridge in App.tsx.
 */
function SceneBridge() {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const camera = useThree((s) => s.camera)

  useEffect(() => {
    if (!import.meta.env.DEV) return
    const handle = window as unknown as Record<string, unknown>
    handle.__scene = {
      scene,
      gl,
      camera,
      /** Counts by kind, the quickest way to confirm a layer is really there. */
      census: () => {
        const out = {
          meshes: 0,
          instancedMeshes: 0,
          instances: 0,
          lights: 0,
          points: 0,
          byName: {} as Record<string, number>,
        }
        scene.traverse((object) => {
          const o = object as THREE.Mesh & { isInstancedMesh?: boolean; count?: number }
          if (o.isInstancedMesh) {
            out.instancedMeshes++
            out.instances += o.count ?? 0
          } else if ((o as THREE.Mesh).isMesh) out.meshes++
          if ((object as THREE.Light).isLight) out.lights++
          if ((object as THREE.Points).isPoints) out.points++
          if (object.name) out.byName[object.name] = (out.byName[object.name] ?? 0) + 1
        })
        return out
      },
      info: () => ({
        calls: gl.info.render.calls,
        triangles: gl.info.render.triangles,
        textures: gl.info.memory.textures,
        geometries: gl.info.memory.geometries,
        programs: gl.info.programs?.length ?? 0,
      }),
    }
    return () => {
      delete handle.__scene
    }
  }, [gl, scene, camera])

  return null
}

function BackendBadge() {
  const t = useT()
  if (!backend.read) return null
  const device = backend.device ? ` · ${backend.device}` : ''
  return (
    <div className="backend-badge">
      {backend.api}
      {device}
      {backend.webgpuAvailable ? ` · ${t('view.webgpuAvailable')}` : ''}
    </div>
  )
}

/**
 * Keeps the motor hum in step with the world. Mounted once by the run screen so
 * the sound follows the simulation rather than any particular component.
 */
export function MotorSound({ running }: { running: boolean }) {
  const muted = useAppStore((s) => s.muted)
  useEffect(() => {
    setMotorRunning(running && !muted)
    return () => setMotorRunning(false)
  }, [running, muted])
  return null
}
