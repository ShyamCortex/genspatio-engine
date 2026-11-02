/**
 * The card itself, in the DOM over the canvas.
 *
 * DOM rather than in-scene text for the same reason every other string in
 * this engine is: crisp at any projector resolution, translatable, selectable,
 * and free to render.
 *
 * It follows the pointer but never off the edge — a card clipped by the
 * viewport is a card nobody reads.
 */

import { useLayoutEffect, useRef, useState } from 'react'
import { useT } from '../i18n/I18nProvider'
import { useInfoStore } from './infoStore'

const GAP = 16

export function InfoCardView() {
  const t = useT()
  const card = useInfoStore((s) => s.card)
  const x = useInfoStore((s) => s.x)
  const y = useInfoStore((s) => s.y)
  const ref = useRef<HTMLDivElement>(null)
  const [place, setPlace] = useState({ left: 0, top: 0 })

  // Measured after paint, because where the card fits depends on how big the
  // translated text made it.
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || !card) return
    const box = el.getBoundingClientRect()
    const stage = el.offsetParent?.getBoundingClientRect()
    const localX = stage ? x - stage.left : x
    const localY = stage ? y - stage.top : y
    const maxX = (stage?.width ?? window.innerWidth) - box.width - 8
    const maxY = (stage?.height ?? window.innerHeight) - box.height - 8
    setPlace({
      left: Math.max(8, Math.min(maxX, localX + GAP)),
      top: Math.max(8, Math.min(maxY, localY + GAP)),
    })
  }, [card, x, y])

  if (!card) return null

  return (
    <div className="info-card" ref={ref} style={{ left: place.left, top: place.top }} role="status">
      <div className="info-card__title">{t(card.titleKey)}</div>
      {card.subtitleKey && <div className="info-card__subtitle">{t(card.subtitleKey)}</div>}
      {card.lines.length > 0 && (
        <dl className="info-card__lines">
          {card.lines.map((line) => (
            <div className="info-card__row" key={line.labelKey + line.valueKey}>
              <dt>{t(line.labelKey)}</dt>
              <dd>{t(line.valueKey, line.params)}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  )
}
