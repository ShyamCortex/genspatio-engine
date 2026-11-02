/**
 * The STUDIO licence gate — deliberately SIMPLE.
 *
 * The design constraint, straight from the brief: structure the entitlement
 * check so the real enforcement layer (training records, attempt
 * verification) can plug in later, and build NO obfuscation or anti-tamper
 * theatre. A determined person can flip a boolean in devtools; the licence
 * is a business arrangement, not a cryptographic one, and the assets it
 * gates are cosmetic. What matters is that the honest path is clear and the
 * offline path degrades gracefully.
 *
 * Two modes:
 *   endpoint set   — POST the key, trust the answer. Any 2xx with
 *                    `{ ok: true }` licenses; network failure is reported as
 *                    'offline' so the UI can say so rather than "invalid".
 *   no endpoint    — the built-in structural check: XXXX-XXXX-XXXX over
 *                    A–Z/2–9 with a mod-36 check character. This is the
 *                    placeholder the real service replaces; it exists so the
 *                    whole flow (entry, validation, downgrade, persistence)
 *                    ships and is testable today.
 */

export interface LicenceResult {
  ok: boolean
  reason?: 'invalid' | 'offline'
}

/** Unambiguous alphabet: no 0/O, no 1/I. */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

const normalise = (key: string): string => key.toUpperCase().replace(/[^A-Z0-9]/g, '')

/**
 * The structural check: 12 characters, the last being a checksum over the
 * first eleven. Pure, so the picker validates as the user types.
 */
export function keyIsWellFormed(key: string): boolean {
  const flat = normalise(key)
  if (flat.length !== 12) return false
  let sum = 0
  for (let i = 0; i < 11; i++) {
    const value = ALPHABET.indexOf(flat[i])
    if (value < 0) return false
    sum += value * (i + 3)
  }
  return ALPHABET[sum % ALPHABET.length] === flat[11]
}

/** Mint a well-formed key from any 11 alphabet characters — for issuing. */
export function makeLicenceKey(body: string): string | null {
  const flat = normalise(body)
  if (flat.length !== 11) return null
  let sum = 0
  for (let i = 0; i < 11; i++) {
    const value = ALPHABET.indexOf(flat[i])
    if (value < 0) return null
    sum += value * (i + 3)
  }
  const full = flat + ALPHABET[sum % ALPHABET.length]
  return `${full.slice(0, 4)}-${full.slice(4, 8)}-${full.slice(8, 12)}`
}

export async function checkLicence(key: string, endpoint?: string): Promise<LicenceResult> {
  if (!endpoint) {
    return keyIsWellFormed(key) ? { ok: true } : { ok: false, reason: 'invalid' }
  }
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 4000)
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ key: normalise(key), product: 'studio' }),
      signal: controller.signal,
    })
    clearTimeout(timer)
    if (!response.ok) return { ok: false, reason: 'invalid' }
    const body = (await response.json()) as { ok?: boolean }
    return body.ok ? { ok: true } : { ok: false, reason: 'invalid' }
  } catch {
    // No network is not the same as no licence — the UI says "offline",
    // keeps HIGH, and tries again another day.
    return { ok: false, reason: 'offline' }
  }
}
