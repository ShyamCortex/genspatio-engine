/**
 * Real browser fullscreen for the projector view.
 *
 * The projector toggle used to only swap the palette and the layout, which is
 * not what an instructor means by fullscreen — the browser chrome, the tab strip
 * and the Windows taskbar were all still on the wall. This actually asks the
 * browser for the screen.
 *
 * Two things make it fiddly enough to be worth isolating:
 *
 *  - It must be requested from inside a user gesture, so the call has to happen
 *    in the click handler rather than in an effect that runs after the commit.
 *  - The user can leave with Esc or F11 without touching our button, so the
 *    store has to be told by the `fullscreenchange` event, not by us.
 *
 * It can also simply be refused — an iframe without `allow="fullscreen"`, a
 * locked-down kiosk browser — so every call reports whether it worked and the
 * caller keeps the high-contrast layout either way.
 */

interface FullscreenCapableElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void
  msRequestFullscreen?: () => Promise<void> | void
}

interface FullscreenCapableDocument extends Document {
  webkitFullscreenElement?: Element | null
  msFullscreenElement?: Element | null
  webkitExitFullscreen?: () => Promise<void> | void
  msExitFullscreen?: () => Promise<void> | void
}

const doc = () => document as FullscreenCapableDocument

export function isFullscreen(): boolean {
  const d = doc()
  return Boolean(d.fullscreenElement ?? d.webkitFullscreenElement ?? d.msFullscreenElement)
}

export function fullscreenSupported(): boolean {
  if (typeof document === 'undefined') return false
  const element = document.documentElement as FullscreenCapableElement
  return Boolean(
    element.requestFullscreen ?? element.webkitRequestFullscreen ?? element.msRequestFullscreen,
  )
}

/** Returns false if the browser refused — the caller should not pretend it worked. */
export async function enterFullscreen(): Promise<boolean> {
  const element = document.documentElement as FullscreenCapableElement
  const request =
    element.requestFullscreen ?? element.webkitRequestFullscreen ?? element.msRequestFullscreen
  if (!request) return false
  try {
    await request.call(element)
    return true
  } catch {
    // Refused: an iframe without permission, or a policy-locked browser.
    return false
  }
}

export async function exitFullscreen(): Promise<void> {
  if (!isFullscreen()) return
  const d = doc()
  const exit = d.exitFullscreen ?? d.webkitExitFullscreen ?? d.msExitFullscreen
  if (!exit) return
  try {
    await exit.call(d)
  } catch {
    /* already gone */
  }
}

/** Fires whenever the browser enters or leaves fullscreen, however it happened. */
export function onFullscreenChange(handler: () => void): () => void {
  const events = ['fullscreenchange', 'webkitfullscreenchange', 'MSFullscreenChange']
  for (const event of events) document.addEventListener(event, handler)
  return () => {
    for (const event of events) document.removeEventListener(event, handler)
  }
}
