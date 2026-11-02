/**
 * "Go to X" buttons for every station one edge away from where the trainee
 * stands. The DOM twin of the floor rings: same destinations, reachable
 * without aiming at the floor — which matters on a 1366x768 touch screen.
 */

import type { ModuleConfig } from '../types/module'
import { findStation } from '../types/module'
import { useT } from '../i18n/I18nProvider'
import { useAppStore } from '../state/appStore'
import { Button } from '../ui/controls'
import { neighbours } from './graph'
import { useNavStore, navState } from './navStore'

export function NavigationBar({ config }: { config: ModuleConfig }) {
  const t = useT()
  const stationId = useNavStore((s) => s.stationId)
  const traveling = useNavStore((s) => s.traveling)
  const frozen = useAppStore((s) => s.frozen)

  if (!config.stations?.length || !stationId) return null

  const here = findStation(config, stationId)
  const targets = neighbours(config.navGraph ?? {}, stationId)
    .map((id) => findStation(config, id))
    .filter((s): s is NonNullable<typeof s> => s !== undefined)

  return (
    <div className="navbar">
      {here && <span className="navbar__here">{t(here.labelKey)}</span>}
      {targets.map((station) => (
        <Button
          key={station.id}
          size="sm"
          disabled={traveling || frozen}
          onClick={() => navState().goTo(config, station.id)}
        >
          {t('nav.goTo', { label: t(station.labelKey) })}
        </Button>
      ))}
    </div>
  )
}
