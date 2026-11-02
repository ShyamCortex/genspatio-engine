/**
 * The furniture that is currently in the house.
 *
 * One group per placed anchor, at the transform the pure snapper computed,
 * with the module's own renderer inside it drawing to the variant's size. The
 * engine supplies the box; the module fills it.
 *
 * Every piece also carries its own invisible hit box for InfoHover. It is
 * slightly LARGER than the piece and drawn front-side, so it is nearer to the
 * camera than the room volume behind it and wins the pick — which is how a
 * sofa's card beats the living room's without either of them knowing the
 * other exists.
 */

import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import type { ThreeEvent } from '@react-three/fiber'
import type { ModuleConfig } from '../types/module'
import { useT } from '../i18n/I18nProvider'
import { useAppStore } from '../state/appStore'
import { boxGeometry } from '../scene/geometry'
import { architectureOf } from '../architecture/derive'
import { itemCard } from '../info/info'
import { infoState } from '../info/infoStore'
import { findVariant, placedTransform } from './placement'
import { usePlacementStore } from './placementStore'

/** The hit box is this much bigger than the piece, metres. */
const PICK_MARGIN = 0.04

export function PlacementLayer({ config }: { config: ModuleConfig }) {
  const t = useT()
  const quality = useAppStore((s) => s.quality)
  const frozen = useAppStore((s) => s.frozen)
  const placed = usePlacementStore((s) => s.placed)
  const built = architectureOf(config)

  // The furniture the plan draws, in place before anybody chooses anything.
  const anchors = config.placement?.anchors
  useEffect(() => {
    if (anchors) usePlacementStore.getState().seed(anchors)
  }, [anchors])

  const pickMaterial = useMemo(
    () => new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
    [],
  )

  const pieces = useMemo(() => {
    const anchors = config.placement?.anchors ?? []
    return Object.entries(placed).flatMap(([anchorId, variantId]) => {
      const anchor = anchors.find((a) => a.id === anchorId)
      if (!anchor) return []
      const variant = findVariant(anchor, variantId)
      if (!variant) return []
      const room = built?.rooms.find((r) => r.id === anchor.roomRef)
      const transform = placedTransform(anchor, variant, room?.y ?? 0)
      return [{ anchor, variant, transform }]
    })
  }, [config, placed, built])

  if (!config.placement || pieces.length === 0) return null

  return (
    <group name="placement">
      {pieces.map(({ anchor, variant, transform }) => {
        const Renderer = config.placement!.renderers[variant.model]
        const card = itemCard(t, anchor.categoryKey, variant.labelKey, transform.size[0])
        return (
          <group
            key={anchor.id}
            name={`placed:${anchor.id}`}
            position={transform.position}
            rotation={[0, transform.rotationY, 0]}
          >
            {Renderer && <Renderer variant={variant} size={transform.size} quality={quality} />}
            {!frozen && (
              <mesh
                geometry={boxGeometry()}
                material={pickMaterial}
                scale={[
                  transform.size[0] + PICK_MARGIN,
                  transform.size[1] + PICK_MARGIN,
                  transform.size[2] + PICK_MARGIN,
                ]}
                onPointerDown={(e: ThreeEvent<PointerEvent>) => {
                  e.stopPropagation()
                  infoState().show(anchor.id, card, e.clientX, e.clientY, e.pointerType !== 'mouse')
                }}
                onPointerMove={(e: ThreeEvent<PointerEvent>) => {
                  if (e.pointerType !== 'mouse') return
                  e.stopPropagation()
                  if (infoState().targetId === anchor.id) infoState().moveTo(e.clientX, e.clientY)
                  else infoState().show(anchor.id, card, e.clientX, e.clientY)
                }}
                onPointerOut={() => infoState().clear(anchor.id)}
              />
            )}
          </group>
        )
      })}
    </group>
  )
}
