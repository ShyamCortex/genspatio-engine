/**
 * "Furnish this room" — the bottom sheet.
 *
 * It appears only where there is something to do: standing in a room that has
 * anchors. Collapsed it is one pill, because a walkthrough is mostly walking
 * and a permanent panel would spend the screen on a thing nobody asked for
 * yet. Open, it is one row per category in this room, and every row is in one
 * of two states — empty, offering its variants; or filled, showing what is
 * there with the other variants still one tap away and a Remove beside them.
 *
 * That is the whole interaction: place, swap and remove are the same row.
 */

import type { AnchorDef, ModuleConfig } from '../types/module'
import { useT } from '../i18n/I18nProvider'
import { useAppStore } from '../state/appStore'
import { useNavStore } from '../nav/navStore'
import { findStation } from '../types/module'
import { Button } from '../ui/controls'
import { anchorsInRoom, findVariant } from './placement'
import { usePlacementStore, placementState } from './placementStore'

export function FurnishPanel({ config }: { config: ModuleConfig }) {
  const t = useT()
  const stationId = useNavStore((s) => s.stationId)
  const traveling = useNavStore((s) => s.traveling)
  const frozen = useAppStore((s) => s.frozen)
  const placed = usePlacementStore((s) => s.placed)
  const open = usePlacementStore((s) => s.open)

  // A standpoint is in a room when it says so: the villa's standpoints ARE
  // its rooms. The gate has no room and therefore nothing to furnish.
  const here = stationId ? findStation(config, stationId) : undefined
  const anchors = anchorsInRoom(config, here?.id ?? null)

  if (!config.placement || anchors.length === 0 || traveling || frozen) return null

  const filled = anchors.filter((a) => placed[a.id]).length

  if (!open) {
    return (
      <button
        type="button"
        className="furnish-pill"
        onClick={() => placementState().setOpen(true)}
      >
        {t('furnish.open')}
        <span className="furnish-pill__count">
          {t('furnish.count', { filled, total: anchors.length })}
        </span>
      </button>
    )
  }

  return (
    <div className="furnish">
      <div className="furnish__head">
        <span className="furnish__title">{t('furnish.title', { room: t(here!.labelKey) })}</span>
        <button
          type="button"
          className="furnish__close"
          aria-label={t('furnish.close')}
          onClick={() => placementState().setOpen(false)}
        >
          ×
        </button>
      </div>
      <div className="furnish__rows">
        {anchors.map((anchor) => (
          <CategoryRow key={anchor.id} anchor={anchor} placedId={placed[anchor.id]} />
        ))}
      </div>
    </div>
  )
}

function CategoryRow({ anchor, placedId }: { anchor: AnchorDef; placedId?: string }) {
  const t = useT()
  const current = placedId ? findVariant(anchor, placedId) : undefined

  return (
    <div className={`furnish__row ${current ? 'furnish__row--filled' : ''}`}>
      <span className="furnish__category">
        {t(anchor.categoryKey)}
        {current && <span className="furnish__current">{t(current.labelKey)}</span>}
      </span>
      <div className="furnish__variants">
        {anchor.variants.map((variant) => (
          <button
            key={variant.id}
            type="button"
            className={`furnish__variant ${variant.id === placedId ? 'furnish__variant--on' : ''}`}
            onClick={() => placementState().place(anchor.id, variant.id)}
          >
            {t(variant.labelKey)}
          </button>
        ))}
        {current && (
          <Button size="sm" variant="danger" onClick={() => placementState().remove(anchor.id)}>
            {t('furnish.remove')}
          </Button>
        )}
      </div>
    </div>
  )
}
