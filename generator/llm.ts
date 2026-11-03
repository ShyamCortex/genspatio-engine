/**
 * The only file in the Generator that knows which language-model provider is
 * in use. Everything else calls `LlmFn` — "system text + user text + a Zod
 * schema in, JSON text + usage out" — and never sees a URL, a header or a key.
 * Changing provider means changing this file and nothing else.
 *
 * Provider: OpenRouter (https://openrouter.ai), called with Node's built-in
 * `fetch`; no SDK. The Anthropic API was the first plan, but it needs prepaid
 * credits we do not have. OpenRouter serves the same Claude model.
 *
 * Structured output: the request asks for `response_format: json_schema` with
 * `strict: true`, and `provider.require_parameters: true` so OpenRouter routes
 * only to a backend that honours it instead of silently dropping the schema.
 * The schema is built from the Zod schema with `z.toJSONSchema()`. Provider
 * limits on JSON Schema are handled HERE (see `jsonSchemaFor`); callers always
 * validate the reply against their full Zod schema afterwards, so a provider
 * that "guarantees" the shape is trusted for nothing.
 *
 * Secrets: the key comes from `OPENROUTER_API_KEY`. The process environment
 * wins (a cloud session sets it there and has no `.env`); `.env` (git-ignored)
 * is read, with `process.loadEnvFile`, only when the variable is not set AND the
 * file exists. The key is only ever placed in the Authorization header. Error
 * messages are scrubbed of it, and it is never logged or returned.
 */
import { existsSync } from 'node:fs'
import { z } from 'zod'

/** OpenRouter's id for Claude Sonnet 5.5. Checked against GET /api/v1/models on 3 Nov 2026:
 *  `structured_outputs` and `response_format` are both in its supported_parameters. */
export const LLM_MODEL = 'anthropic/claude-sonnet-5.5'
export const LLM_ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions'
export const API_KEY_VAR = 'OPENROUTER_API_KEY'

const DEFAULT_MAX_TOKENS = 16000
const TIMEOUT_MS = 300_000

export interface LlmRequest {
  system: string
  user: string
  /** Name the provider gives the schema; letters, digits, underscores. */
  schemaName: string
  schema: z.ZodType
  maxTokens?: number
}

export interface LlmUsage {
  promptTokens: number | null
  completionTokens: number | null
  totalTokens: number | null
  /** US dollars, only if the provider reported it. Never estimated here. */
  costUsd: number | null
}

export interface LlmReply {
  /** The model's reply, expected to be JSON text. */
  text: string
  /** The model id we asked for. */
  requestedModel: string
  /** The model id the provider says served the request. */
  model: string
  finishReason: string | null
  usage: LlmUsage
}

export type LlmFn = (req: LlmRequest) => Promise<LlmReply>

export class LlmError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message)
    this.name = 'LlmError'
  }
}

/**
 * Zod -> JSON Schema, reduced to what the provider accepts. Today that is only
 * the `$schema` marker; the IR schema is already flat and unconstrained. If a
 * provider later rejects another keyword, strip it here and nowhere else.
 */
export function jsonSchemaFor(schema: z.ZodType): Record<string, unknown> {
  const { $schema: _marker, ...rest } = z.toJSONSchema(schema) as Record<string, unknown>
  return rest
}

export function buildRequestBody(req: LlmRequest, model: string): Record<string, unknown> {
  return {
    model,
    messages: [
      { role: 'system', content: req.system },
      { role: 'user', content: req.user },
    ],
    max_tokens: req.maxTokens ?? DEFAULT_MAX_TOKENS,
    response_format: {
      type: 'json_schema',
      json_schema: { name: req.schemaName, strict: true, schema: jsonSchemaFor(req.schema) },
    },
    provider: { require_parameters: true },
    usage: { include: true },
  }
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

/** Pure: turns the provider's JSON response body into an `LlmReply`. */
export function parseResponse(body: unknown, requestedModel: string): LlmReply {
  const b = (body ?? {}) as Record<string, any>
  const choice = b.choices?.[0]
  const text = choice?.message?.content
  if (typeof text !== 'string' || text === '') {
    const why = choice?.message?.refusal ?? choice?.finish_reason ?? 'no choices in the response'
    throw new LlmError(`the model returned no text (${String(why)})`)
  }
  return {
    text,
    requestedModel,
    model: typeof b.model === 'string' ? b.model : requestedModel,
    finishReason: typeof choice.finish_reason === 'string' ? choice.finish_reason : null,
    usage: {
      promptTokens: num(b.usage?.prompt_tokens),
      completionTokens: num(b.usage?.completion_tokens),
      totalTokens: num(b.usage?.total_tokens),
      costUsd: num(b.usage?.cost),
    },
  }
}

export interface LlmOptions {
  apiKey: string
  model?: string
  /** Injected in tests. Defaults to the global `fetch`. */
  fetchImpl?: typeof fetch
}

export function createLlm(opts: LlmOptions): LlmFn {
  const model = opts.model ?? LLM_MODEL
  const doFetch = opts.fetchImpl ?? fetch
  const scrub = (s: string) => (opts.apiKey ? s.split(opts.apiKey).join('[redacted]') : s)

  return async (req) => {
    let res: Response
    try {
      res = await doFetch(LLM_ENDPOINT, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${opts.apiKey}`,
          'Content-Type': 'application/json',
          'X-Title': 'GenSpatio Generator',
        },
        body: JSON.stringify(buildRequestBody(req, model)),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
    } catch (e) {
      throw new LlmError(scrub(`request failed: ${e instanceof Error ? e.message : String(e)}`))
    }

    let body: unknown
    try {
      body = await res.json()
    } catch {
      throw new LlmError(`the provider answered HTTP ${res.status} with a body that is not JSON`, res.status)
    }

    const err = (body as { error?: { message?: unknown } } | null)?.error
    if (!res.ok || err) {
      const detail = typeof err?.message === 'string' ? err.message : 'no error message'
      throw new LlmError(scrub(`the provider answered HTTP ${res.status}: ${detail}`), res.status)
    }
    return parseResponse(body, model)
  }
}

/**
 * Reads the key without ever echoing it. Order: (1) `OPENROUTER_API_KEY` in the
 * process environment; (2) only if that is unset or empty and `envFile` exists,
 * the key in that file. A missing `.env` is normal (a cloud session has none) and
 * is not an error; a `.env` that exists but cannot be read is, and the message
 * does not repeat anything from the file.
 */
export function readApiKey(envFile = '.env'): string {
  if (process.env[API_KEY_VAR] === '') delete process.env[API_KEY_VAR] // loadEnvFile never overrides a variable that is set, even to ''
  if (!process.env[API_KEY_VAR] && existsSync(envFile)) {
    try {
      process.loadEnvFile(envFile)
    } catch {
      throw new LlmError(`${envFile} exists but could not be read; check that it is a plain KEY=value file.`)
    }
  }
  const key = process.env[API_KEY_VAR]
  if (!key) {
    throw new LlmError(`${API_KEY_VAR} is not set. Set it in the environment, or add it to .env (git-ignored); see .env.example.`)
  }
  return key
}

export function llmFromEnv(): LlmFn {
  return createLlm({ apiKey: readApiKey() })
}
