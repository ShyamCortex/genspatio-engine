import { describe, expect, it } from 'vitest'
import { checkLicence, keyIsWellFormed, makeLicenceKey } from './licence'

describe('the structural licence check (the placeholder for the real service)', () => {
  it('accepts every key it mints, in any formatting', () => {
    for (const body of ['ABCDEFGHJKL', 'XY23ZP45QRS', 'ZZZZZZZZZZZ']) {
      const key = makeLicenceKey(body)
      expect(key, body).not.toBeNull()
      expect(keyIsWellFormed(key!)).toBe(true)
      expect(keyIsWellFormed(key!.toLowerCase())).toBe(true)
      expect(keyIsWellFormed(key!.replace(/-/g, ' '))).toBe(true)
    }
  })

  it('rejects tampering, truncation and the ambiguous characters', () => {
    const key = makeLicenceKey('ABCDEFGHJKL')!
    expect(keyIsWellFormed(key.slice(0, -1) + (key.endsWith('A') ? 'B' : 'A'))).toBe(false)
    expect(keyIsWellFormed(key.slice(0, 8))).toBe(false)
    expect(keyIsWellFormed('')).toBe(false)
    // 0/O and 1/I are not in the alphabet: a key containing them cannot mint.
    expect(makeLicenceKey('ABCDEFGHJK0')).toBeNull()
    expect(makeLicenceKey('ABCDEFGHJKI')).toBeNull()
  })

  it('resolves offline-style without an endpoint: pure validation, no network', async () => {
    const key = makeLicenceKey('ABCDEFGHJKL')!
    await expect(checkLicence(key)).resolves.toEqual({ ok: true })
    await expect(checkLicence('NOT-AKEY-ATAL')).resolves.toEqual({ ok: false, reason: 'invalid' })
  })

  it('reports an unreachable endpoint as offline, never as invalid', async () => {
    const result = await checkLicence('AAAA-AAAA-AAAA', 'http://127.0.0.1:1/licence')
    expect(result.ok).toBe(false)
    expect(result.reason).toBe('offline')
  })
})
