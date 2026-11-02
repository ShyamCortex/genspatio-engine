/**
 * Narration via the Web Speech API.
 *
 * `speechSynthesis` uses the operating system's installed voices, so on a
 * Windows lab machine this works with no network — which matters, because the
 * whole deliverable has to run off a USB stick.
 *
 * It can still be unavailable (no voices installed, a locked-down browser), so
 * every call resolves either way and the caller keeps showing the caption. The
 * fallback waits a duration derived from the length of the line so the tour
 * paces the same whether or not anyone can hear it.
 */

const WORDS_PER_MINUTE = 145
const MIN_MS = 1100

export function speechSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window
}

/** Roughly how long a line takes to read aloud, used when there is no voice. */
export function estimateDuration(text: string): number {
  const words = text.trim().split(/\s+/).length
  return Math.max(MIN_MS, (words / WORDS_PER_MINUTE) * 60_000)
}

/**
 * Pick the narrator.
 *
 * Indian English first: Windows ships Heera and Ravi, and a trainee in an ITI
 * follows an accent they hear every day far more easily than a US one. Local
 * voices are preferred throughout — network voices fail offline, which is the
 * one thing this deliverable cannot do.
 */
function pickVoice(): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices()
  if (voices.length === 0) return null

  const lang = (voice: SpeechSynthesisVoice) => (voice.lang ?? '').toLowerCase().replace('_', '-')
  const preferences: ((voice: SpeechSynthesisVoice) => boolean)[] = [
    (v) => v.localService && lang(v).startsWith('en-in'),
    (v) => lang(v).startsWith('en-in'),
    (v) => v.localService && lang(v).startsWith('en'),
    (v) => lang(v).startsWith('en'),
    (v) => v.localService,
  ]

  for (const matches of preferences) {
    const hit = voices.find(matches)
    if (hit) return hit
  }
  return voices[0] ?? null
}

let voicesReady: Promise<void> | null = null

/**
 * Voices load asynchronously in Chrome: the first getVoices() returns an empty
 * list and only kicks off the load. Asking for them and then picking a voice in
 * the same tick therefore finds nothing, and the tour narrates its opening line
 * to an empty room.
 *
 * So resolve when the list is actually populated, and memoise it — after the
 * first tour this is already settled and costs nothing.
 */
export function primeVoices(): Promise<void> {
  if (!speechSupported()) return Promise.resolve()
  if (voicesReady) return voicesReady

  voicesReady = new Promise<void>((resolve) => {
    if (window.speechSynthesis.getVoices().length > 0) {
      resolve()
      return
    }

    let done = false
    const finish = () => {
      if (done) return
      done = true
      window.speechSynthesis.removeEventListener('voiceschanged', finish)
      window.clearTimeout(ceiling)
      resolve()
    }

    // A machine with no voices installed never fires the event at all, so give
    // up after a moment and let the caller fall back to timed captions. A tour
    // that starts a second late is survivable; one that never starts is not.
    const ceiling = window.setTimeout(finish, 2500)
    window.speechSynthesis.addEventListener('voiceschanged', finish)
    window.speechSynthesis.getVoices()
  })

  return voicesReady
}

export function cancelSpeech(): void {
  if (!speechSupported()) return
  try {
    window.speechSynthesis.cancel()
  } catch {
    /* nothing to cancel */
  }
}

export interface SpeakOptions {
  /** Resolves early and stops the voice when this flips true. */
  isCancelled: () => boolean
  muted?: boolean
  rate?: number
}

/** Speak a line, resolving when it finishes, is cancelled, or times out. */
export async function speak(text: string, options: SpeakOptions): Promise<void> {
  const { isCancelled, muted = false, rate = 0.97 } = options
  const fallback = estimateDuration(text)

  if (muted || !speechSupported()) return wait(fallback, isCancelled)

  // Wait for the voice list before choosing, or the first line is silent.
  await primeVoices()
  if (isCancelled()) return

  const voice = pickVoice()
  if (!voice) return wait(fallback, isCancelled)

  return new Promise<void>((resolve) => {
    let done = false
    const finish = () => {
      if (done) return
      done = true
      window.clearInterval(poll)
      window.clearTimeout(guard)
      resolve()
    }

    const utterance = new SpeechSynthesisUtterance(text)
    utterance.voice = voice
    utterance.lang = voice.lang || 'en-IN'
    utterance.rate = rate
    utterance.pitch = 1
    utterance.onend = finish
    utterance.onerror = finish

    // Some platforms silently drop `onend`; a ceiling of twice the estimate
    // means a missing event costs a pause, not a stuck tour.
    const guard = window.setTimeout(finish, fallback * 2 + 4000)
    const poll = window.setInterval(() => {
      if (!isCancelled()) return
      cancelSpeech()
      finish()
    }, 120)

    window.speechSynthesis.speak(utterance)
  })
}

/** A cancellable pause. */
export function wait(ms: number, isCancelled: () => boolean): Promise<void> {
  return new Promise<void>((resolve) => {
    const started = performance.now()
    const poll = window.setInterval(() => {
      if (isCancelled() || performance.now() - started >= ms) {
        window.clearInterval(poll)
        resolve()
      }
    }, 60)
  })
}
