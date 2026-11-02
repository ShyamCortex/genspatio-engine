/**
 * Click-to-walk: a floor ring for every station one edge away. Deliberately
 * the same visual grammar as interaction hotspots — a ring you can click —
 * but on the floor and in the palette's focus colour, so "places I can go"
 * and "things I can use" stay distinguishable by position, not by learning
 * two icon systems.
 */

import { useState } from 'react'
import type { ModuleConfig, StationConfig } from '../types/module'
import type { Palette } from '../theme/tokens'
import { neighbours } from './graph'
import { useNavStore, navState } from './navStore'

interface StationHotspotsProps {
  config: ModuleConfig
  palette: Palette
  /** Frozen scenes swallow clicks; same rule as interaction hotspots. */
  enabled: boolean
}

export function StationHotspots({ config, palette, enabled }: StationHotspotsProps) {
  const stationId = useNavStore((s) => s.stationId)
  const traveling = useNavStore((s) => s.traveling)

  if (!config.stations || !stationId || traveling) return null
  const reachable = new Set(neighbours(config.navGraph ?? {}, stationId))

  return (
    // noProbe: floor rings are UI, not room — reflection probes skip them.
    <group userData={{ noProbe: true }}>
      {config.stations
        .filter((s) => reachable.has(s.id))
        .map((station) => (
          <FloorRing
            key={station.id}
            station={station}
            color={palette.focus}
            enabled={enabled}
            onGo={() => navState().goTo(config, station.id)}
          />
        ))}
    </group>
  )
}

function FloorRing({
  station,
  color,
  enabled,
  onGo,
}: {
  station: StationConfig
  color: string
  enabled: boolean
  onGo: () => void
}) {
  const [hovered, setHovered] = useState(false)
  const [x, , z] = station.floorPoint ?? station.position
  const y = station.floorPoint?.[1] ?? 0

  return (
    <group position={[x, y + 0.015, z]} rotation={[-Math.PI / 2, 0, 0]}>
      <mesh>
        <ringGeometry args={[0.26, 0.36, 40]} />
        <meshBasicMaterial color={color} transparent opacity={hovered ? 0.95 : 0.55} />
      </mesh>
      {/* Oversized invisible hit disc — fingers, not cursors. */}
      <mesh
        visible={false}
        onClick={(e) => {
          e.stopPropagation()
          if (enabled) onGo()
        }}
        onPointerOver={() => setHovered(true)}
        onPointerOut={() => setHovered(false)}
      >
        <circleGeometry args={[0.55, 24]} />
        <meshBasicMaterial />
      </mesh>
    </group>
  )
}
