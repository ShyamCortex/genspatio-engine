/**
 * Quote check — every `source_quote` must really be in the SOP.
 *
 * A model can invent a plausible step and, if asked for evidence, invent the
 * evidence too. This is the guard: each quote has to be a substring of the
 * source text after both sides are normalised, so a step with no support in
 * the document is listed as an error instead of becoming training content.
 *
 * Normalisation is deliberately narrow: only differences that do not change
 * meaning and that models (or PDF/HTML conversion) introduce routinely:
 *   - Unicode compatibility form (NFKC): non-breaking spaces, ligatures, etc.
 *   - curly quotes and apostrophes -> straight
 *   - en/em dashes and minus signs -> "-"
 *   - any run of whitespace (including line breaks) -> one space
 * Case and wording are NOT normalised. Ellipses and brackets in a quote are
 * therefore errors, which is intended: the prompt forbids them.
 *
 * Pure: no I/O.
 */
import type { ProcedureIR } from './ir'

export function normalizeForQuote(text: string): string {
  return text
    .normalize('NFKC')
    .replace(/[‘’‚‛′]/g, "'")
    .replace(/[“”„‟″]/g, '"')
    .replace(/[‐-―−]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
}

export interface QuoteRef {
  /** Which list the record is in, e.g. "steps". */
  list: 'steps' | 'hazards' | 'ppe' | 'tools' | 'checks'
  index: number
  id: string
  quote: string
}

export interface QuoteError extends QuoteRef {
  reason: 'empty' | 'not-in-sop'
}

export function collectQuotes(ir: ProcedureIR): QuoteRef[] {
  const out: QuoteRef[] = []
  for (const list of ['steps', 'hazards', 'ppe', 'tools', 'checks'] as const) {
    ir[list].forEach((item, index) => out.push({ list, index, id: item.id, quote: item.source_quote }))
  }
  return out
}

export function checkQuotes(ir: ProcedureIR, sopText: string): QuoteError[] {
  const haystack = normalizeForQuote(sopText)
  const errors: QuoteError[] = []
  for (const ref of collectQuotes(ir)) {
    const needle = normalizeForQuote(ref.quote)
    if (!needle) errors.push({ ...ref, reason: 'empty' })
    else if (!haystack.includes(needle)) errors.push({ ...ref, reason: 'not-in-sop' })
  }
  return errors
}

export function formatQuoteError(e: QuoteError): string {
  return e.reason === 'empty'
    ? `${e.list}[${e.index}] "${e.id}": empty source_quote`
    : `${e.list}[${e.index}] "${e.id}": quote not found in the SOP: ${JSON.stringify(e.quote)}`
}
