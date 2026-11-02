/**
 * Ground / First, and a readout of which one you are on.
 *
 * Walking the stairs is the real way between storeys and it stays the default.
 * This is the affordance for someone who has already seen the stair and wants
 * the bedroom now — but it still ROUTES rather than teleports: picking a floor
 * walks the nav graph to the first standpoint on it, which means it climbs the
 * stair. A cut between storeys loses the sense of a house being one connected
 * thing, and that sense is most of what a walkthrough is selling.
 *
 * Mounted only where there is more than one storey to switch between.
 */

import type { ModuleConfig } from '../types/module'
import { findStation } from '../types/module'
import { useT } from '../i18n/I18nProvider'
import { useAppStore } from '../state/appStore'
import { levelsOf } from '../architecture/derive'
import { Segmented } from '../ui/controls'
import { useNavStore, navState } from './navStore'

/**
 * The station a floor button goes to: the one that says it is the entry,
 * otherwise the first standpoint declared on that level.
 */
export function entryStation(config: ModuleConfig, levelId: string): string | undefined {
  const onLevel = config.stations?.filter((s) => s.level === levelId) ?? []
  return (onLevel.find((s) => s.floorEntry) ?? onLevel[0])?.id
}

/** The storeys worth offering: ones with somewhere to stand on them. */
const switchableLevels = (config: ModuleConfig) =>
  levelsOf(config).filter((level) => entryStation(config, level.id))

export function FloorBar({ config }: { config: ModuleConfig }) {
  const t = useT()
  const stationId = useNavStore((s) => s.stationId)
  const traveling = useNavStore((s) => s.traveling)
  const frozen = useAppStore((s) => s.frozen)

  const levels = switchableLevels(config)
  if (levels.length < 2 || !stationId) return null

  const here = findStation(config, stationId)
  const current = here?.level ?? levels[0].id

  return (
    <div className="floorbar">
      <span className="floorbar__label">{t('nav.floor')}</span>
      <Segmented<string>
        ariaLabel={t('nav.floor')}
        value={current}
        disabled={traveling || frozen}
        onChange={(levelId) => {
          const target = entryStation(config, levelId)
          if (target) navState().goTo(config, target)
        }}
        options={levels.map((level) => ({
          value: level.id,
          label: t(level.nameKey ?? level.id),
        }))}
      />
    </div>
  )
}

/**
 * The mini indicator: which storey and which room, always on screen.
 *
 * Separate from the switcher because it is worth showing even in the one
 * frame where the switcher is disabled mid-walk, and because on a phone the
 * switcher can be tucked away and this cannot.
 */
export function FloorIndicator({ config }: { config: ModuleConfig }) {
  const t = useT()
  const stationId = useNavStore((s) => s.stationId)
  // Only where there are floors to be on. A single-storey module already
  // names where you are standing in the navigation bar, and a second chip
  // saying the same thing is clutter it never asked for.
  if (!stationId || switchableLevels(config).length < 2) return null

  const here = findStation(config, stationId)
  const level = levelsOf(config).find((l) => l.id === here?.level)
  if (!here) return null

  return (
    <div className="floor-indicator">
      {level && <span className="floor-indicator__level">{t(level.nameKey ?? level.id)}</span>}
      <span className="floor-indicator__room">{t(here.labelKey)}</span>
    </div>
  )
}
