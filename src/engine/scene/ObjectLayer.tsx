/**
 * Renders the scene: every object at its authored position, with the module's
 * renderer for that kind, and the interaction points that ride on it.
 *
 * Nothing here can be moved. This is a workplace, not a workbench — the training
 * value is in what the trainee does to the panel, not in where the panel is.
 */

import { useMemo } from 'react'
import type { InteractionPoint, ModuleConfig, QualityTier } from '../types/module'
import type { World } from '../types/world'
import type { Palette } from '../theme/tokens'
import { Hotspot } from './Hotspot'

interface ObjectLayerProps {
  config: ModuleConfig
  world: World
  palette: Palette
  /** Point ids the current step wants next (Learn mode highlights these). */
  focusPointIds: string[]
  /** Point ids already completed within the current step. */
  donePointIds: string[]
  teachView: boolean
  quality: QualityTier
  showHotspots: boolean
  onHover: (point: InteractionPoint | null) => void
  onActivate: (point: InteractionPoint) => void
  /** Object the running tour is calling out, and how hard to call it. */
  tourFocusMeshId?: string | null
  tourHighlight?: 'outline' | 'isolate' | 'none'
  /** Per-standpoint visibility (visibility.ts). Null = render everything. */
  visibleSet?: Set<string> | null
  /**
   * Objects the current step needs — NEVER culled, whatever the set says.
   * A wrong visibility set may cost draw calls; it must not be able to hide
   * the isolator from the trainee being asked to open it.
   */
  protectedObjectIds?: Set<string>
}

export function ObjectLayer({
  config,
  world,
  palette,
  focusPointIds,
  donePointIds,
  teachView,
  quality,
  showHotspots,
  onHover,
  onActivate,
  tourFocusMeshId = null,
  tourHighlight = 'none',
  visibleSet = null,
  protectedObjectIds,
}: ObjectLayerProps) {
  const pointsByObject = useMemo(() => {
    const map = new Map<string, InteractionPoint[]>()
    for (const point of config.points) {
      const list = map.get(point.objectId)
      if (list) list.push(point)
      else map.set(point.objectId, [point])
    }
    return map
  }, [config])

  // 'isolate' is the strongest call-out a tour can make: only the named
  // object renders. Everything comes straight back when the shot moves on.
  const isolating = tourHighlight === 'isolate' && tourFocusMeshId !== null
  const objects = (
    isolating
      ? config.scene.objects.filter((o) => o.id === tourFocusMeshId)
      : config.scene.objects
  ).filter(
    // Standpoint culling. Step targets and the tour's subject are immune —
    // the set can only ever drop scenery, not the lesson.
    (o) =>
      !visibleSet ||
      visibleSet.has(o.id) ||
      protectedObjectIds?.has(o.id) ||
      o.id === tourFocusMeshId,
  )

  return (
    <group>
      {objects.map((object) => {
        const Renderer = config.scene.renderers[object.renderer]
        const points = pointsByObject.get(object.id) ?? []
        const highlighted =
          points.some((p) => focusPointIds.includes(p.id)) ||
          (tourHighlight === 'outline' && tourFocusMeshId === object.id)

        return (
          <group
            key={object.id}
            position={object.position}
            rotation={[0, object.rotationY ?? 0, 0]}
            scale={object.scale ?? 1}
          >
            {Renderer ? (
              <Renderer
                object={object}
                world={world}
                highlighted={highlighted}
                teachView={teachView}
                quality={quality}
              />
            ) : null}

            {showHotspots &&
              points.map((point) => (
                <Hotspot
                  key={point.id}
                  point={point}
                  world={world}
                  palette={palette}
                  focused={focusPointIds.includes(point.id)}
                  done={donePointIds.includes(point.id)}
                  teachView={teachView}
                  onHover={onHover}
                  onActivate={onActivate}
                />
              ))}
          </group>
        )
      })}
    </group>
  )
}
