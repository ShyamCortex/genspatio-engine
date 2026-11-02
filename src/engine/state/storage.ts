/**
 * localStorage with the sharp edges taken off.
 *
 * This app is designed to be opened straight off a USB stick (file://) where
 * storage can be unavailable or throw on access. Nothing here is ever essential
 * to the running of the app — losing it just means the demo starts from defaults.
 */

const PREFIX = 'sciencelab.'

function available(): boolean {
  try {
    const k = `${PREFIX}__probe`
    window.localStorage.setItem(k, '1')
    window.localStorage.removeItem(k)
    return true
  } catch {
    return false
  }
}

let enabled: boolean | null = null

function ok(): boolean {
  if (enabled === null) enabled = typeof window !== 'undefined' && available()
  return enabled
}

export function load<T>(key: string, fallback: T): T {
  if (!ok()) return fallback
  try {
    const raw = window.localStorage.getItem(PREFIX + key)
    if (raw === null) return fallback
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

export function save(key: string, value: unknown): void {
  if (!ok()) return
  try {
    window.localStorage.setItem(PREFIX + key, JSON.stringify(value))
  } catch {
    /* quota or private mode — non-essential, so drop it silently */
  }
}

export function remove(key: string): void {
  if (!ok()) return
  try {
    window.localStorage.removeItem(PREFIX + key)
  } catch {
    /* ignore */
  }
}
