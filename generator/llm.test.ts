import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { z } from 'zod'
import {
  API_KEY_VAR,
  buildRequestBody,
  createLlm,
  LLM_ENDPOINT,
  LLM_MODEL,
  LlmError,
  parseResponse,
  readApiKey,
  type LlmRequest,
} from './llm'

const KEY = 'sk-or-test-NOT-A-REAL-KEY-12345'
const REQ: LlmRequest = {
  system: 'sys',
  user: 'usr',
  schemaName: 'thing',
  schema: z.object({ a: z.string(), b: z.array(z.string()) }),
}

const okBody = {
  model: 'anthropic/claude-sonnet-5.5-20261001',
  choices: [{ message: { content: '{"a":"x","b":[]}' }, finish_reason: 'stop' }],
  usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120, cost: 0.0007 },
}

function fakeFetch(status: number, body: unknown, seen?: { url?: string; init?: RequestInit }): typeof fetch {
  return (async (url: string, init: RequestInit) => {
    if (seen) {
      seen.url = url
      seen.init = init
    }
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })
  }) as unknown as typeof fetch
}

describe('buildRequestBody', () => {
  const body = buildRequestBody(REQ, LLM_MODEL) as any

  it('asks for strict json_schema output and requires a provider that honours it', () => {
    expect(body.model).toBe('anthropic/claude-sonnet-5.5')
    expect(body.response_format.type).toBe('json_schema')
    expect(body.response_format.json_schema.name).toBe('thing')
    expect(body.response_format.json_schema.strict).toBe(true)
    expect(body.provider).toEqual({ require_parameters: true })
  })

  it('sends the Zod schema as JSON Schema without the $schema marker', () => {
    const schema = body.response_format.json_schema.schema
    expect(schema.type).toBe('object')
    expect(schema.required).toEqual(['a', 'b'])
    expect(schema.additionalProperties).toBe(false)
    expect(schema.$schema).toBeUndefined()
  })

  it('sends system and user text, and no sampling parameters (Sonnet 5.5 rejects non-default ones)', () => {
    expect(body.messages).toEqual([
      { role: 'system', content: 'sys' },
      { role: 'user', content: 'usr' },
    ])
    for (const k of ['temperature', 'top_p', 'top_k']) expect(body).not.toHaveProperty(k)
  })
})

describe('parseResponse', () => {
  it('reads text, served model, finish reason, tokens and cost', () => {
    expect(parseResponse(okBody, LLM_MODEL)).toEqual({
      text: '{"a":"x","b":[]}',
      requestedModel: LLM_MODEL,
      model: 'anthropic/claude-sonnet-5.5-20261001',
      finishReason: 'stop',
      usage: { promptTokens: 100, completionTokens: 20, totalTokens: 120, costUsd: 0.0007 },
    })
  })

  it('leaves unreported usage as null instead of guessing', () => {
    const r = parseResponse({ choices: [{ message: { content: '{}' } }] }, LLM_MODEL)
    expect(r.usage).toEqual({ promptTokens: null, completionTokens: null, totalTokens: null, costUsd: null })
    expect(r.model).toBe(LLM_MODEL)
  })

  it('throws when there is no text, naming the reason', () => {
    expect(() => parseResponse({ choices: [{ message: { content: null }, finish_reason: 'content_filter' }] }, LLM_MODEL)).toThrow(
      /content_filter/,
    )
    expect(() => parseResponse({}, LLM_MODEL)).toThrow(LlmError)
  })
})

describe('createLlm', () => {
  it('posts to OpenRouter with the key only in the Authorization header', async () => {
    const seen: { url?: string; init?: RequestInit } = {}
    const llm = createLlm({ apiKey: KEY, fetchImpl: fakeFetch(200, okBody, seen) })
    const reply = await llm(REQ)
    expect(reply.text).toBe('{"a":"x","b":[]}')
    expect(seen.url).toBe(LLM_ENDPOINT)
    expect((seen.init!.headers as Record<string, string>).Authorization).toBe(`Bearer ${KEY}`)
    expect(String(seen.init!.body)).not.toContain(KEY)
  })

  it('turns an HTTP error into an LlmError that carries the status and never the key', async () => {
    const llm = createLlm({
      apiKey: KEY,
      fetchImpl: fakeFetch(401, { error: { message: `bad credentials ${KEY}` } }),
    })
    const err = await llm(REQ).catch((e) => e)
    expect(err).toBeInstanceOf(LlmError)
    expect(err.status).toBe(401)
    expect(err.message).toContain('HTTP 401')
    expect(err.message).not.toContain(KEY)
  })

  it('treats a 200 with an error body as an error', async () => {
    const llm = createLlm({ apiKey: KEY, fetchImpl: fakeFetch(200, { error: { message: 'no providers' } }) })
    await expect(llm(REQ)).rejects.toThrow(/no providers/)
  })

  it('scrubs the key from network errors', async () => {
    const llm = createLlm({
      apiKey: KEY,
      fetchImpl: (async () => {
        throw new Error(`socket closed while sending ${KEY}`)
      }) as unknown as typeof fetch,
    })
    const err = await llm(REQ).catch((e) => e)
    expect(err.message).not.toContain(KEY)
    expect(err.message).toContain('[redacted]')
  })

  it('reports a non-JSON body clearly', async () => {
    const llm = createLlm({ apiKey: KEY, fetchImpl: fakeFetch(502, '<html>bad gateway</html>') })
    await expect(llm(REQ)).rejects.toThrow(/HTTP 502.*not JSON/)
  })
})

describe('configuration', () => {
  it('reads the key from OPENROUTER_API_KEY', () => {
    expect(API_KEY_VAR).toBe('OPENROUTER_API_KEY')
  })
})

describe('readApiKey: environment first, .env only if it exists', () => {
  const FAKE = 'test-key-not-real-123'
  const FILE_KEY = 'file-key-not-real-456'
  let saved: string | undefined
  let dir: string
  beforeEach(() => {
    saved = process.env[API_KEY_VAR]
    delete process.env[API_KEY_VAR]
    dir = mkdtempSync(join(tmpdir(), 'llm-env-'))
  })
  afterEach(() => {
    if (saved === undefined) delete process.env[API_KEY_VAR]
    else process.env[API_KEY_VAR] = saved
    rmSync(dir, { recursive: true, force: true })
  })

  it('uses the process environment and never opens the file (a directory in its place would make loadEnvFile throw)', () => {
    process.env[API_KEY_VAR] = FAKE
    expect(readApiKey(dir) === FAKE).toBe(true)
  })

  it('with no env var and no .env file, says the variable is not set and does not crash on the missing file', () => {
    const err = (() => {
      try {
        readApiKey(join(dir, 'missing.env'))
      } catch (e) {
        return e as Error
      }
    })()
    expect(err).toBeInstanceOf(LlmError)
    expect(err!.message).toContain('OPENROUTER_API_KEY is not set')
  })

  it('with no env var but a .env file, reads the key from it', () => {
    const file = join(dir, '.env')
    writeFileSync(file, `${API_KEY_VAR}=${FILE_KEY}\n`)
    expect(readApiKey(file) === FILE_KEY).toBe(true)
  })

  it('the environment wins over the file', () => {
    const file = join(dir, '.env')
    writeFileSync(file, `${API_KEY_VAR}=${FILE_KEY}\n`)
    process.env[API_KEY_VAR] = FAKE
    expect(readApiKey(file) === FAKE).toBe(true)
  })

  it('an empty variable counts as unset, so the file is used', () => {
    const file = join(dir, '.env')
    writeFileSync(file, `${API_KEY_VAR}=${FILE_KEY}\n`)
    process.env[API_KEY_VAR] = ''
    expect(readApiKey(file) === FILE_KEY).toBe(true)
  })

  it('an unreadable .env gives a clear error that repeats nothing from the file or the environment', () => {
    const err = (() => {
      try {
        readApiKey(dir) // exists, but is a directory
      } catch (e) {
        return e as Error
      }
    })()
    expect(err).toBeInstanceOf(LlmError)
    expect(err!.message).toContain('could not be read')
    expect(err!.message).not.toContain(FAKE)
  })
})
