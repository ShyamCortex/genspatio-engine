/**
 * Scene colours, pulled from the active palette so the Teach view's
 * high-contrast set reaches the 3D objects too — not just the chrome.
 */

import { PALETTES } from '@engine/theme/tokens'
import type { Palette } from '@engine/theme/tokens'

export const sceneColors = (teachView: boolean): Palette =>
  PALETTES[teachView ? 'projector' : 'workshop']

/** Fixed industrial colours that mean the same thing in any palette. */
export const SAFETY = {
  stop: '#C62828',
  start: '#2E7D32',
  isolatorBody: '#B71C1C',
  isolatorHandle: '#F2B705',
  brass: '#B08D3F',
  copper: '#A5642A',
  tagRed: '#C62828',
  tagWhite: '#F5F5F5',
  padlock: '#C62828',
  padlockShackle: '#9AA5AC',
  testerBody: '#212B33',
  testerRed: '#C62828',
  testerBlack: '#1A1A1A',
  hiVis: '#E8B21A',
  boots: '#3A3A3A',
  skin: '#B98A63',
  helmet: '#F2B705',
  paper: '#FAFAF5',
} as const
