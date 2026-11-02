/**
 * The screen where the work happens. Shared by all three modes — what changes
 * is how much it tells you.
 *
 *   LEARN     the step, the instruction, a ticked checklist, and the next
 *             hotspot highlighted. Mistakes are blocked with a nudge.
 *   PRACTICE  how far along you are, and a Hint button that is counted.
 *   TEST      how far along you are, and a clock. Nothing else.
 *
 * Deliberately: Practice and Test never name the current step. Naming it would
 * hand over the order of the procedure, which is the thing being assessed.
 *
 * A module with `features.procedure: false` has none of that. There is no
 * step, no clock, no checklist and no rail, so there is also no side column —
 * the stage takes the whole screen and the module is simply a place you are
 * standing in.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { resolveFeatures } from '../types/module'
import { useModuleConfig } from '../registry'
import { useT } from '../i18n/I18nProvider'
import { useAppStore } from '../state/appStore'
import { useSessionStore } from '../state/sessionStore'
import { elapsedSeconds } from '../machine/procedure'
import { progressKeyFor } from '../machine/tick'
import { flag, num } from '../types/world'
import { MotorSound, Stage } from '../scene/Stage'
import { NavigationBar } from '../nav/NavigationBar'
import { FloorBar, FloorIndicator } from '../nav/FloorBar'
import { WalkControls } from '../nav/WalkControls'
import { FurnishPanel } from '../placement/FurnishPanel'
import { navState } from '../nav/navStore'
import { Panel } from '../ui/Panel'
import { TopBar } from '../ui/TopBar'
import { Button } from '../ui/controls'
import { ConsequenceOverlay } from '../ui/ConsequenceOverlay'
import { FreezeIcon, HintIcon, OrbitIcon, PlayIcon, ResetIcon, TutorIcon } from '../ui/icons'
import { play } from '../audio/sfx'
import { useTutorStore } from '../tutor/tutorStore'
import { speechSupported } from '../tutor/speech'

const formatTime = (seconds: number): string => {
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

export function RunScreen() {
  const t = useT()
  const config = useModuleConfig()
  const features = resolveFeatures(config)
  const mode = useAppStore((s) => s.mode)
  const teachView = useAppStore((s) => s.teachView)
  const frozen = useAppStore((s) => s.frozen)
  const toggleFrozen = useAppStore((s) => s.toggleFrozen)
  const resetView = useAppStore((s) => s.resetView)

  const procedure = useSessionStore((s) => s.procedure)
  const consequence = useSessionStore((s) => s.consequence)
  const blockedKey = useSessionStore((s) => s.blockedKey)
  const blockedSeq = useSessionStore((s) => s.blockedSeq)
  const dispatchPoint = useSessionStore((s) => s.dispatchPoint)
  const dismissConsequence = useSessionStore((s) => s.dismissConsequence)
  const useHint = useSessionStore((s) => s.useHint)
  const restart = useSessionStore((s) => s.restart)

  const tutorRunning = useTutorStore((s) => s.running)
  const tutorCaption = useTutorStore((s) => s.caption)
  const startTutor = useTutorStore((s) => s.start)
  const stopTutor = useTutorStore((s) => s.stop)

  const [showHint, setShowHint] = useState(false)
  const [now, setNow] = useState(() => Date.now())

  // Leaving Learn, or unmounting, must never leave a tour talking to an empty room.
  useEffect(() => {
    if (mode !== 'learn' && tutorRunning) stopTutor()
  }, [mode, tutorRunning, stopTutor])

  useEffect(() => () => stopTutor(), [stopTutor])

  // Every attempt starts at the first station. Feet reset with the machine.
  useEffect(() => {
    if (config.stations?.length) navState().reset(config)
  }, [config, procedure?.startedAt])

  // A clock, but only while it is actually running — and only where an
  // attempt is being timed at all.
  useEffect(() => {
    if (!features.procedure) return
    if (!procedure || procedure.status !== 'running' || frozen) return
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [procedure, frozen, features.procedure])

  const step = procedure ? config.procedure.steps[procedure.stepIndex] : undefined

  // Learn mode points at the next action; the other modes point at nothing.
  const focusPointIds = useMemo(() => {
    if (!step || !procedure || mode !== 'learn') return []
    const next = step.actions[procedure.actionIndex]
    return next ? [next.pointId] : []
  }, [step, procedure, mode])

  const donePointIds = useMemo(() => {
    if (!step || !procedure) return []
    return step.actions.slice(0, procedure.actionIndex).map((a) => a.pointId)
  }, [step, procedure])

  const onActivate = useCallback(
    (pointId: string) => {
      setShowHint(false)
      dispatchPoint(config, pointId)
    },
    [config, dispatchPoint],
  )

  const onHint = () => {
    useHint()
    setShowHint(true)
  }

  useEffect(() => {
    setShowHint(false)
  }, [procedure?.stepIndex])

  if (!procedure) return null

  const elapsed = elapsedSeconds(procedure, now)
  const fatal = procedure.status === 'failed'
  const motorRunning = flag(procedure.world, 'motorRunning')

  // A continuous action in progress shows its 0..1 as a bar over the stage.
  const currentAction = step?.actions[procedure.actionIndex]
  const holdProgress = currentAction?.continuous
    ? num(procedure.world, progressKeyFor(currentAction.continuous, currentAction.id))
    : null

  const stage = (
    <Stage
      config={config}
      world={procedure.world}
      focusPointIds={focusPointIds}
      donePointIds={donePointIds}
      bare={teachView}
      onActivate={onActivate}
    >
      {blockedKey && !consequence && (
        <div className="nudge" key={blockedSeq}>
          {mode === 'learn' ? t(blockedKey) : t('run.blocked')}
        </div>
      )}
      {/**
        * Two navigation UIs, never both. A walkthrough replaces the standpoint
        * bar and the floor switcher with its own controls, because "go to the
        * next room" and "change floor" are things you now do by walking.
        */}
      {features.walk ? (
        <>
          <WalkControls config={config} />
          <FurnishPanel config={config} />
        </>
      ) : (config.stations?.length ?? 0) > 1 && !tutorRunning ? (
        <>
          <NavigationBar config={config} />
          <FloorBar config={config} />
          <FloorIndicator config={config} />
          <FurnishPanel config={config} />
        </>
      ) : null}
      {holdProgress !== null && holdProgress > 0 && (
        <div className="hold-progress">
          <div className="hold-progress__fill" style={{ width: `${Math.round(holdProgress * 100)}%` }} />
        </div>
      )}
      {tutorRunning && tutorCaption && (
        <div className="tutor-caption">
          <span className="tutor-caption__badge">
            {t('tutor.running')}
            {!speechSupported() && ` · ${t('tutor.narrationNote')}`}
          </span>
          <span className="tutor-caption__line">{tutorCaption}</span>
        </div>
      )}
      {frozen && (
        <>
          <div className="frozen-veil" />
          <div className="frozen-chip">{t('teach.frozen')}</div>
        </>
      )}
    </Stage>
  )

  const progress = (
    <div className="spread">
      <span className="step__index">
        {t('run.stepOf', {
          index: Math.min(procedure.stepIndex + 1, config.procedure.steps.length),
          total: config.procedure.steps.length,
        })}
      </span>
      <span className="step__index">{t('run.elapsed', { time: formatTime(elapsed) })}</span>
    </div>
  )

  return (
    <div className="app">
      <TopBar>
        {features.narration && mode === 'learn' && (config.tour?.length ?? 0) > 0 && (
          <Button
            size="sm"
            variant={tutorRunning ? 'danger' : 'steel'}
            onClick={() => (tutorRunning ? stopTutor() : startTutor(config))}
          >
            <TutorIcon size={16} />
            {tutorRunning ? t('action.tutorStop') : t('action.tutor')}
          </Button>
        )}
        <Button size="sm" onClick={resetView} disabled={tutorRunning}>
          <OrbitIcon size={16} />
          {t('action.resetView')}
        </Button>
        <Button size="sm" onClick={() => { toggleFrozen(); play('latch') }} active={frozen}>
          {frozen ? <PlayIcon size={16} /> : <FreezeIcon size={16} />}
          {frozen ? t('action.unfreeze') : t('action.freeze')}
        </Button>
        <Button
          size="sm"
          onClick={() => {
            resetView()
            restart(config)
          }}
        >
          <ResetIcon size={16} />
          {t('action.reset')}
        </Button>
      </TopBar>

      {/* The synth hum serves modules with no audio config of their own; a
          module that declares config.audio brings its own machine sound. */}
      {!config.audio && <MotorSound running={motorRunning && !frozen} />}

      {teachView || !features.procedure ? (
        <main className="main main--bare">
          <div className="teach">
            <div className="teach__stage">
              {stage}
              {features.procedure && (
                <div className="teach__hud">
                  <div className="panel">
                    <div className="panel__body">
                      {progress}
                      {mode === 'learn' && step && (
                        <>
                          <h2 className="step__title">{t(step.titleKey)}</h2>
                          <p className="step__instruction">{t(step.instructionKey)}</p>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </main>
      ) : (
        <main className="main">
          <div className="col col--stage">{stage}</div>

          <div className="col col--side">
            <Panel title={t('run.procedure')}>
              {progress}

              {mode === 'learn' && step && (
                <>
                  <h2 className="step__title">{t(step.titleKey)}</h2>
                  <p className="step__instruction">{t(step.instructionKey)}</p>
                  <ul className="step__actions">
                    {step.actions.map((action, i) => {
                      const done = i < procedure.actionIndex
                      const current = i === procedure.actionIndex
                      return (
                        <li
                          key={action.id}
                          className={`step__action ${done ? 'step__action--done' : ''} ${
                            current ? 'step__action--now' : ''
                          }`}
                        >
                          <span className="step__tick">{done ? '✓' : ''}</span>
                          {t(action.labelKey)}
                        </li>
                      )
                    })}
                  </ul>
                </>
              )}

              {mode === 'practice' && (
                <>
                  {showHint && step && <div className="feedback feedback--hint">{t(step.hintKey)}</div>}
                  <Button block onClick={onHint} disabled={frozen || procedure.status !== 'running'}>
                    <HintIcon size={16} />
                    {t('action.hint')}
                  </Button>
                  <p className="tiny muted" style={{ marginTop: 8 }}>
                    {t('run.hintsUsed', { count: procedure.hintsUsed })}
                  </p>
                </>
              )}

              {mode === 'test' && (
                <p className="panel__hint" style={{ margin: 0 }}>
                  {t('mode.test.hint')}
                </p>
              )}
            </Panel>

            <Panel title={t('result.steps')} grow>
              <ol className="rail">
                {config.procedure.steps.map((s, i) => {
                  const result = procedure.stepResults[i]
                  const state = result.completed
                    ? 'done'
                    : result.skipped
                      ? 'skipped'
                      : i === procedure.stepIndex
                        ? 'current'
                        : ''
                  // In Practice and Test the names of steps not yet reached are
                  // withheld — they are the answer.
                  const reveal = mode === 'learn' || result.completed || result.skipped || i <= procedure.stepIndex
                  return (
                    <li key={s.id} className={`rail__item ${state ? `rail__item--${state}` : ''}`}>
                      <span className="rail__dot" />
                      {reveal ? t(s.titleKey) : `${i + 1}.`}
                    </li>
                  )
                })}
              </ol>
            </Panel>
          </div>
        </main>
      )}

      {features.consequences && consequence && (
        <ConsequenceOverlay
          consequence={consequence}
          fatal={fatal}
          onDismiss={dismissConsequence}
          onRetry={mode === 'test' ? undefined : () => restart(config)}
        />
      )}
    </div>
  )
}
