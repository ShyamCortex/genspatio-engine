/**
 * Projector view = high-contrast layout **and** real browser fullscreen.
 *
 * Both entry points (the toolbar button and the `P` key) go through here so
 * they cannot drift apart, and so the fullscreen request always happens inside
 * the originating user gesture.
 */

import { appState } from '../state/appStore'
import { enterFullscreen, exitFullscreen } from './fullscreen'

export function setProjectorView(next: boolean): void {
  appState().setTeachView(next)
  // Fire and forget: if the browser refuses, the high-contrast layout still
  // applies, which is most of the value.
  if (next) void enterFullscreen()
  else void exitFullscreen()
}

export function toggleProjectorView(): void {
  setProjectorView(!appState().teachView)
}
