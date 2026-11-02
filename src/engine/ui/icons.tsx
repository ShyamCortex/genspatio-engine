/**
 * Chrome icons only — undo, freeze, sound and so on. Anything that depicts a
 * domain object (a bulb, a valve) is supplied by the module via ModuleConfig.icons.
 *
 * Inline SVG rather than an icon font or sprite sheet: no extra request, no
 * flash of missing glyph, and they inherit currentColor for free.
 */

import type { ComponentType, SVGProps } from 'react'

export interface IconProps {
  size?: number
}

const base = (size: number): SVGProps<SVGSVGElement> => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.9,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
  focusable: false,
})

export const UndoIcon = ({ size = 20 }: IconProps) => (
  <svg {...base(size)}>
    <path d="M3 8h12a5 5 0 0 1 0 10h-6" />
    <path d="m7 4-4 4 4 4" />
  </svg>
)

/** Camera motion on: a lens with motion arcs beside it. */
export const MotionOnIcon = ({ size = 20 }: IconProps) => (
  <svg {...base(size)}>
    <circle cx="10" cy="12" r="3.4" />
    <path d="M15.6 8.4a5 5 0 0 1 0 7.2" />
    <path d="M18.2 5.8a8.6 8.6 0 0 1 0 12.4" />
  </svg>
)

/** Camera motion off: the same lens, struck through. */
export const MotionOffIcon = ({ size = 20 }: IconProps) => (
  <svg {...base(size)}>
    <circle cx="10" cy="12" r="3.4" />
    <path d="M15.6 8.4a5 5 0 0 1 0 7.2" />
    <path d="M4 20 20 4" />
  </svg>
)

export const ResetIcon = ({ size = 20 }: IconProps) => (
  <svg {...base(size)}>
    <path d="M20 12a8 8 0 1 1-2.6-5.9" />
    <path d="M20 4v5h-5" />
  </svg>
)

export const FreezeIcon = ({ size = 20 }: IconProps) => (
  <svg {...base(size)}>
    <rect x="6" y="5" width="4" height="14" rx="1" />
    <rect x="14" y="5" width="4" height="14" rx="1" />
  </svg>
)

export const PlayIcon = ({ size = 20 }: IconProps) => (
  <svg {...base(size)}>
    <path d="M7 4.5v15l12-7.5z" fill="currentColor" stroke="none" />
  </svg>
)

export const SoundOnIcon = ({ size = 20 }: IconProps) => (
  <svg {...base(size)}>
    <path d="M4 9v6h3.5L12 19V5L7.5 9z" />
    <path d="M16 9.2a4 4 0 0 1 0 5.6" />
    <path d="M18.6 6.6a7.5 7.5 0 0 1 0 10.8" />
  </svg>
)

export const SoundOffIcon = ({ size = 20 }: IconProps) => (
  <svg {...base(size)}>
    <path d="M4 9v6h3.5L12 19V5L7.5 9z" />
    <path d="m16 10 5 4" />
    <path d="m21 10-5 4" />
  </svg>
)

export const TrashIcon = ({ size = 20 }: IconProps) => (
  <svg {...base(size)}>
    <path d="M4 7h16" />
    <path d="M9 7V5h6v2" />
    <path d="M6 7l1 12h10l1-12" />
  </svg>
)

export const RotateIcon = ({ size = 20 }: IconProps) => (
  <svg {...base(size)}>
    <path d="M4 12a8 8 0 1 0 2.6-5.9" />
    <path d="M4 4v5h5" />
  </svg>
)

export const CheckIcon = ({ size = 20 }: IconProps) => (
  <svg {...base(size)}>
    <path d="m5 12.5 4.5 4.5L19 7" />
  </svg>
)

export const CloseIcon = ({ size = 20 }: IconProps) => (
  <svg {...base(size)}>
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
)

export const HintIcon = ({ size = 20 }: IconProps) => (
  <svg {...base(size)}>
    <path d="M9 18h6" />
    <path d="M10 21h4" />
    <path d="M12 3a6 6 0 0 0-3.5 10.9c.5.4.8 1 .9 1.6h5.2c.1-.6.4-1.2.9-1.6A6 6 0 0 0 12 3z" />
  </svg>
)

export const GlobeIcon = ({ size = 20 }: IconProps) => (
  <svg {...base(size)}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M3.5 12h17" />
    <path d="M12 3.5c2.2 2.4 3.3 5.3 3.3 8.5S14.2 18.1 12 20.5c-2.2-2.4-3.3-5.3-3.3-8.5S9.8 5.9 12 3.5z" />
  </svg>
)

export const ChevronIcon = ({ size = 20 }: IconProps) => (
  <svg {...base(size)}>
    <path d="m8 5 7 7-7 7" />
  </svg>
)

export const WarnIcon = ({ size = 20 }: IconProps) => (
  <svg {...base(size)}>
    <path d="M12 4 2.8 20h18.4z" />
    <path d="M12 10v4.5" />
    <path d="M12 17.6v.01" />
  </svg>
)

export const PrintIcon = ({ size = 20 }: IconProps) => (
  <svg {...base(size)}>
    <path d="M7 9V4h10v5" />
    <rect x="4" y="9" width="16" height="7" rx="1.5" />
    <path d="M7 14h10v6H7z" />
  </svg>
)

export const LockIcon = ({ size = 20 }: IconProps) => (
  <svg {...base(size)}>
    <rect x="5" y="10.5" width="14" height="9.5" rx="2" />
    <path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3" />
  </svg>
)

export const ExpandIcon = ({ size = 20 }: IconProps) => (
  <svg {...base(size)}>
    <path d="M4 9V4h5" />
    <path d="M20 15v5h-5" />
    <path d="M15 4h5v5" />
    <path d="M9 20H4v-5" />
  </svg>
)

export const OrbitIcon = ({ size = 20 }: IconProps) => (
  <svg {...base(size)}>
    <circle cx="12" cy="12" r="3.4" />
    <ellipse cx="12" cy="12" rx="10" ry="4.4" transform="rotate(-28 12 12)" />
  </svg>
)

export const TutorIcon = ({ size = 20 }: IconProps) => (
  <svg {...base(size)}>
    <path d="M4 8.5 12 5l8 3.5-8 3.5z" />
    <path d="M7 10.6v4.3c0 1.5 2.2 2.6 5 2.6s5-1.1 5-2.6v-4.3" />
    <path d="M20 8.5v5" />
  </svg>
)

export const CHROME_ICONS: Record<string, ComponentType<IconProps>> = {
  tutor: TutorIcon,
  print: PrintIcon,
  lock: LockIcon,
  expand: ExpandIcon,
  orbit: OrbitIcon,
  undo: UndoIcon,
  reset: ResetIcon,
  freeze: FreezeIcon,
  play: PlayIcon,
  soundOn: SoundOnIcon,
  soundOff: SoundOffIcon,
  trash: TrashIcon,
  rotate: RotateIcon,
  check: CheckIcon,
  close: CloseIcon,
  hint: HintIcon,
  globe: GlobeIcon,
  chevron: ChevronIcon,
  warn: WarnIcon,
}
