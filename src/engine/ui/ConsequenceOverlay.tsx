/**
 * What a trainee sees when something goes wrong.
 *
 * A red frame flash, a sound, and a card that explains *why*. Serious, and
 * deliberately not gory — there is no injury imagery anywhere in this module,
 * because a training officer has to be able to show it to a room of teenagers.
 *
 * The explanation is the product. The flash only makes sure they read it.
 */

import { useEffect, useState } from 'react'
import type { Consequence } from '../state/sessionStore'
import { useT } from '../i18n/I18nProvider'
import { Button } from './controls'
import { play } from '../audio/sfx'

interface ConsequenceOverlayProps {
  consequence: Consequence
  /** True when this ended the attempt. */
  fatal: boolean
  onDismiss: () => void
  onRetry?: () => void
}

export function ConsequenceOverlay({
  consequence,
  fatal,
  onDismiss,
  onRetry,
}: ConsequenceOverlayProps) {
  const t = useT()
  const [flashing, setFlashing] = useState(consequence.effect === 'arcFlash')

  useEffect(() => {
    if (consequence.effect !== 'arcFlash') return
    setFlashing(true)
    play('arc')
    const id = window.setTimeout(() => setFlashing(false), 640)
    return () => window.clearTimeout(id)
  }, [consequence.seq, consequence.effect])

  const warnOnly = consequence.severity === 'warn'

  return (
    <>
      {flashing && <div className="flash" aria-hidden />}
      <div className="consequence" role="alertdialog" aria-modal="true">
        <div className={`consequence__card ${warnOnly ? 'consequence__card--warn' : ''}`}>
          <div className="consequence__kicker">
            {fatal
              ? t('consequence.fail')
              : warnOnly
                ? t('consequence.warn')
                : t('consequence.deduct')}
          </div>
          <h2 className="consequence__title">{t(consequence.titleKey)}</h2>
          <p className="consequence__why">{t(consequence.explanationKey)}</p>

          <div className="consequence__actions">
            {fatal ? (
              <>
                <Button variant="primary" onClick={onDismiss}>
                  {t('consequence.seeResult')}
                </Button>
                {onRetry && <Button onClick={onRetry}>{t('consequence.tryAgain')}</Button>}
              </>
            ) : (
              <Button variant="primary" onClick={onDismiss}>
                {t('consequence.carryOn')}
              </Button>
            )}
          </div>
        </div>
      </div>
    </>
  )
}
