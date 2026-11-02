/**
 * THE WALKTHROUGH'S OWN CONTROLS, in the DOM over the canvas.
 *
 * Three things and no more: which mode you are in, the bookmarks, and a
 * joystick that only exists on touch. Everything a mouse and keyboard can
 * already do is deliberately not given a button — a walkthrough covered in
 * chrome stops looking like a house.
 *
 * The joystick writes into the same input ref the keyboard does (see
 * WalkCamera's `touchInput`) rather than through the store, because a stick
 * that re-rendered React on every frame of a drag would cost more than the
 * walking.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import type { ModuleConfig } from '../types/module'
import { resolveFeatures } from '../types/module'
import { useT } from '../i18n/I18nProvider'
import { useWalkStore } from '../state/walkStore'
import { touchInput } from '../camera/walkInput'
import { PlotOverlay } from './PlotOverlay'

export function WalkControls({ config }: { config: ModuleConfig }) {
  const t = useT()
  const mode = useWalkStore((s) => s.mode)
  const transition = useWalkStore((s) => s.transition)
  const fade = useWalkStore((s) => s.fade)
  const beginEnter = useWalkStore((s) => s.beginEnter)
  const beginLeave = useWalkStore((s) => s.beginLeave)
  const goToBookmark = useWalkStore((s) => s.goToBookmark)

  const [touch, setTouch] = useState(false)
  useEffect(() => {
    // Coarse pointer, not "is mobile": a touchscreen laptop wants the stick
    // and a phone plugged into a mouse does not.
    setTouch(window.matchMedia?.('(pointer: coarse)').matches ?? false)
  }, [])

  if (!resolveFeatures(config).walk) return null
  const busy = transition !== 'none'

  return (
    <>
      {/* The fade that hides a bookmark jump. Pointer-events off so it can
          never eat a click even at full black. */}
      <div className="walk-fade" style={{ opacity: fade }} aria-hidden />

      <div className="walk-bar">
        {mode === 'orbit' ? (
          <button className="walk-bar__enter" onClick={beginEnter} disabled={busy}>
            {t('walk.enter')}
          </button>
        ) : (
          <button className="walk-bar__exit" onClick={beginLeave} disabled={busy}>
            {t('walk.exit')}
          </button>
        )}
      </div>

      {mode === 'walk' && (
        <div className="walk-marks" role="group" aria-label={t('walk.bookmarks')}>
          {(config.stations ?? [])
            .filter((s) => s.level)
            .map((station) => (
              <button
                key={station.id}
                className="walk-marks__mark"
                onClick={() => goToBookmark(station.id)}
                disabled={busy}
              >
                {t(station.labelKey)}
              </button>
            ))}
        </div>
      )}

      {mode === 'walk' && touch && <Joystick />}

      {/* Which way is north, and how big is the plot. Config-driven, and
          silent for a module that declares neither. */}
      <PlotOverlay config={config} />
    </>
  )
}

/**
 * A left thumb stick. Absolute position within the pad, clamped to the unit
 * circle, released to centre.
 */
function Joystick() {
  const pad = useRef<HTMLDivElement>(null)
  const [knob, setKnob] = useState<[number, number]>([0, 0])

  const set = useCallback((x: number, z: number) => {
    touchInput.x = x
    touchInput.z = z
    setKnob([x, z])
  }, [])

  const move = useCallback(
    (e: React.PointerEvent) => {
      const box = pad.current?.getBoundingClientRect()
      if (!box) return
      const nx = ((e.clientX - box.left) / box.width) * 2 - 1
      const ny = ((e.clientY - box.top) / box.height) * 2 - 1
      const length = Math.hypot(nx, ny)
      const scale = length > 1 ? 1 / length : 1
      // Screen down is walking backwards, hence the negation.
      set(nx * scale, -ny * scale)
    },
    [set],
  )

  useEffect(() => () => set(0, 0), [set])

  return (
    <div
      ref={pad}
      className="walk-stick"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        move(e)
      }}
      onPointerMove={(e) => {
        if (e.buttons || e.pointerType === 'touch') move(e)
      }}
      onPointerUp={() => set(0, 0)}
      onPointerCancel={() => set(0, 0)}
      aria-hidden
    >
      <span
        className="walk-stick__knob"
        style={{ transform: `translate(${knob[0] * 34}px, ${-knob[1] * 34}px)` }}
      />
    </div>
  )
}
