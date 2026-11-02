/**
 * Two palettes, same token names, so no component ever branches on view mode
 * just to pick a colour.
 *
 * `workshop` is the default: a light industrial scheme. Deliberately light —
 * a dark UI looks handsome on a monitor and projects as muddy grey in a lit
 * classroom, which is where this actually gets used.
 *
 * `projector` is the Teach view: pure white, near-black ink, fully saturated
 * signal colours, no mid-tones at all.
 */

export type PaletteName = 'workshop' | 'projector'

export interface Palette {
  bg: string
  bgPanel: string
  bgPanelAlt: string
  bgSunk: string
  ink: string
  inkMuted: string
  inkFaint: string
  line: string
  lineStrong: string
  accent: string
  accentInk: string
  accentSoft: string
  steel: string
  steelSoft: string
  success: string
  successSoft: string
  danger: string
  dangerSoft: string
  warn: string
  warnSoft: string
  focus: string
  shadow: string
  /** 3D scene */
  sceneBg: string
  floor: string
  wall: string
  panelBody: string
  panelFace: string
  metal: string
  metalDark: string
  hazard: string
  live: string
  dead: string
}

export const PALETTES: Record<PaletteName, Palette> = {
  workshop: {
    bg: '#EEF1F3',
    bgPanel: '#FFFFFF',
    bgPanelAlt: '#F4F6F8',
    bgSunk: '#E2E7EA',
    ink: '#161D22',
    inkMuted: '#54626C',
    inkFaint: '#85939C',
    line: '#D3DADF',
    lineStrong: '#B3BEC6',
    accent: '#B26A00',
    accentInk: '#FFFFFF',
    accentSoft: '#FDF0DC',
    steel: '#17607D',
    steelSoft: '#E0EEF4',
    success: '#17734A',
    successSoft: '#DFF1E8',
    danger: '#B3211D',
    dangerSoft: '#FBE4E3',
    warn: '#8A5A00',
    warnSoft: '#FDF1D9',
    focus: '#17607D',
    shadow: 'rgba(20, 30, 38, 0.16)',
    sceneBg: '#DFE5E9',
    floor: '#B9C1C6',
    wall: '#CDD5DA',
    panelBody: '#8B959C',
    panelFace: '#6E787F',
    metal: '#AEB8BF',
    metalDark: '#5A646B',
    hazard: '#E8B21A',
    live: '#D93A32',
    dead: '#2E9C63',
  },

  projector: {
    bg: '#FFFFFF',
    bgPanel: '#FFFFFF',
    bgPanelAlt: '#F0F0F0',
    bgSunk: '#E2E2E2',
    ink: '#000000',
    inkMuted: '#1A1A1A',
    inkFaint: '#3D3D3D',
    line: '#000000',
    lineStrong: '#000000',
    accent: '#A85F00',
    accentInk: '#FFFFFF',
    accentSoft: '#FFE9C7',
    steel: '#00506B',
    steelSoft: '#D5EBF3',
    success: '#0A6134',
    successSoft: '#D2F0E0',
    danger: '#A5100C',
    dangerSoft: '#FFDCDA',
    warn: '#7A4E00',
    warnSoft: '#FFEDCC',
    focus: '#00506B',
    shadow: 'rgba(0, 0, 0, 0.3)',
    sceneBg: '#F7F7F7',
    floor: '#C8C8C8',
    wall: '#DCDCDC',
    panelBody: '#8A8A8A',
    panelFace: '#6A6A6A',
    metal: '#B4B4B4',
    metalDark: '#3C3C3C',
    hazard: '#F0B400',
    live: '#D00000',
    dead: '#0A8043',
  },
}

/** Applied to :root so every component can read them from CSS. */
export function paletteToCssVars(p: Palette): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(p)) {
    out[`--c-${k.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase())}`] = v
  }
  return out
}

/** Minimum interactive target — smart boards and fingers, not just mice. */
export const TOUCH_TARGET = 44
