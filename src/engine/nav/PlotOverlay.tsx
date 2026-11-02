/**
 * WHICH WAY IS NORTH, and how big is the plot.
 *
 * Two overlays, both driven entirely by config: a compass rose that is always
 * there, and a plot schematic that appears when you are outside looking at the
 * whole thing. A module that declares neither `architecture.plotNorth` nor
 * `site` gets neither, and nothing else changes.
 *
 * THE COMPASS TURNS WITH THE CAMERA, which is the only thing that makes it
 * worth having. It reads the live camera heading each frame and rotates the
 * rose so N always points at true north on screen. A fixed north arrow tells
 * you what the plan already told you; a live one tells you which room you are
 * standing in faces the morning sun, which is the question being asked.
 *
 * THE PLOT CARD IS DRAWN THE WAY THE SHEET IS. The villa's plan is drawn with
 * west up and north to the right, and a card that quietly rotated it to
 * north-up would be a third orientation for someone already holding two.
 */

import { useEffect, useRef } from 'react'
import type { ModuleConfig } from '../types/module'
import { useT } from '../i18n/I18nProvider'
import { useWalkStore } from '../state/walkStore'
import { cameraHeading } from '../scene/cameraDirector'

export function PlotOverlay({ config }: { config: ModuleConfig }) {
  const t = useT()
  const plotNorth = config.architecture?.plotNorth
  const site = config.site
  const mode = useWalkStore((s) => s.mode)
  const needle = useRef<SVGGElement>(null)

  /**
   * The heading, straight from the camera, every frame, without React.
   *
   * A compass that re-rendered the tree on every degree of a look-drag would
   * cost more than the scene does. It writes a transform on one SVG group.
   */
  useEffect(() => {
    if (!plotNorth) return
    let raf = 0
    const northAngle = Math.atan2(plotNorth[0], -plotNorth[1])
    const tick = () => {
      const group = needle.current
      if (group) {
        // Screen-up is the way the camera looks; north is `northAngle` round
        // from -Z, so the rose turns by the difference.
        const degrees = ((northAngle - cameraHeading()) * 180) / Math.PI
        group.setAttribute('transform', `rotate(${degrees.toFixed(1)} 30 30)`)
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [plotNorth])

  if (!plotNorth) return null

  return (
    <>
      <div className="compass" role="img" aria-label={t('site.compass')}>
        <svg viewBox="0 0 60 60" width="60" height="60">
          <circle cx="30" cy="30" r="27" className="compass__face" />
          <g ref={needle}>
            <path d="M30 7 L36 32 L30 28 L24 32 Z" className="compass__north" />
            <path d="M30 53 L24 28 L30 32 L36 28 Z" className="compass__south" />
            <text x="30" y="17" className="compass__mark">
              {t('site.north')}
            </text>
          </g>
        </svg>
      </div>

      {site && mode === 'orbit' && <PlotCard site={site} />}
    </>
  )
}

/**
 * A plot schematic in a stated orientation: NORTH TO THE RIGHT, east down.
 *
 * That is how this villa's sheet is drawn, and the card says so out loud with
 * an N on the right edge rather than leaving a reader to infer it. The road
 * edge is placed by mapping `roadSide` through the same convention, so a plot
 * with the road on its west gets the marker at the top and the card still
 * reads the same way round.
 *
 * Deliberately NOT rotated to north-up. Someone holding the plan sheet and
 * the screen should be looking at the same rectangle the same way round; a
 * third orientation helps nobody.
 */
function PlotCard({ site }: { site: NonNullable<ModuleConfig['site']> }) {
  const t = useT()
  const [ew, ns] = site.plotFt

  // Which edge of the card the road is on, in SHEET space: the sheet is drawn
  // with north to the right, so east is the bottom edge.
  const roadEdge = {
    east: 'bottom',
    west: 'top',
    north: 'right',
    south: 'left',
  }[site.roadSide]

  const feet = (v: number) => `${v}'`

  return (
    <div className="plot-card">
      <svg viewBox="0 0 118 132" width="118" height="132" aria-hidden>
        {/* The plot, drawn sheet-wise: depth down the card, frontage across. */}
        <rect x="18" y="14" width="82" height="96" className="plot-card__plot" />
        <text x="59" y="9" className="plot-card__dim">
          {feet(ns)}
        </text>
        <text x="10" y="64" className="plot-card__dim" transform="rotate(-90 10 64)">
          {feet(ew)}
        </text>
        {roadEdge === 'bottom' && (
          <line x1="18" y1="113" x2="100" y2="113" className="plot-card__road" />
        )}
        {roadEdge === 'top' && <line x1="18" y1="11" x2="100" y2="11" className="plot-card__road" />}
        {roadEdge === 'right' && (
          <line x1="103" y1="14" x2="103" y2="110" className="plot-card__road" />
        )}
        {roadEdge === 'left' && (
          <line x1="15" y1="14" x2="15" y2="110" className="plot-card__road" />
        )}
        <text x="59" y="125" className="plot-card__road-label">
          {t(`site.side.${site.roadSide}`)}
        </text>
        {/* North, on the card's own terms. */}
        <text x="108" y="66" className="plot-card__north">
          {t('site.north')}
        </text>
        <path d="M104 58 L108 51 L112 58 Z" className="plot-card__north-arrow" />
      </svg>
      <div className="plot-card__facing">{t(site.facingKey)}</div>
    </div>
  )
}
