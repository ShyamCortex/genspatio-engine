/**
 * compareIR — how closely an extracted procedure matches a gold one.
 *
 * Steps are matched by their `source_quote`, not by id or wording: the model's
 * ids and paraphrased `action` text are arbitrary, but both sides quote the
 * same document, so two steps that quote the same words are the same step.
 *
 * Matching is one-to-one and greedy. Every (predicted, gold) pair is scored by
 * word overlap of the two quotes (Jaccard: shared words / all distinct words,
 * after the same normalisation the quote check uses, lower-cased, punctuation
 * dropped). Pairs below `threshold` are never matched. The best remaining pair
 * is taken, both steps are used up, repeat. One-to-one means a step the model
 * split in two, or two it merged, costs precision or recall instead of being
 * counted as a clean match.
 *
 *   recall    = matched / gold steps       (did it find them all?)
 *   precision = matched / predicted steps  (did it invent or split any?)
 *   orderAgreement = longest run of matches that keep the gold order / matched
 *
 * Only steps are scored here. Hazards, tools and checks are listed by count so
 * a reviewer sees a gap, but they do not feed the numbers: the gold for those
 * is judgement, and the Phase 1 gate is about steps.
 *
 * Pure: no I/O.
 */
import type { ProcedureIR, IRStep } from '../extract/ir'
import { normalizeForQuote } from '../extract/quotes'

export const DEFAULT_MATCH_THRESHOLD = 0.5

export function quoteWords(quote: string): Set<string> {
  return new Set(
    normalizeForQuote(quote)
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter(Boolean),
  )
}

export function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 0
  let shared = 0
  for (const w of a) if (b.has(w)) shared++
  return shared / (a.size + b.size - shared)
}

export interface StepMatch {
  goldId: string
  predictedId: string
  score: number
}

export interface IRComparison {
  threshold: number
  goldSteps: number
  predictedSteps: number
  matched: number
  recall: number
  precision: number
  f1: number
  orderAgreement: number
  matches: StepMatch[]
  /** Gold steps nothing matched. */
  missed: string[]
  /** Predicted steps that matched nothing: invented, split or merged. */
  extra: string[]
  counts: Record<'hazards' | 'ppe' | 'tools' | 'checks', { gold: number; predicted: number }>
}

const ratio = (n: number, d: number) => (d === 0 ? 0 : n / d)

function longestIncreasing(seq: number[]): number {
  const best: number[] = []
  for (let i = 0; i < seq.length; i++) {
    best[i] = 1
    for (let j = 0; j < i; j++) if (seq[j] < seq[i]) best[i] = Math.max(best[i], best[j] + 1)
  }
  return best.reduce((m, v) => Math.max(m, v), 0)
}

export function compareSteps(
  predicted: readonly IRStep[],
  gold: readonly IRStep[],
  threshold = DEFAULT_MATCH_THRESHOLD,
): Omit<IRComparison, 'counts'> {
  const pw = predicted.map((s) => quoteWords(s.source_quote))
  const gw = gold.map((s) => quoteWords(s.source_quote))

  const pairs: { p: number; g: number; score: number }[] = []
  for (let p = 0; p < predicted.length; p++) {
    for (let g = 0; g < gold.length; g++) {
      const score = jaccard(pw[p], gw[g])
      if (score >= threshold) pairs.push({ p, g, score })
    }
  }
  // Best score first; ties go to the pair closest in position, then to earlier steps.
  pairs.sort((a, b) => b.score - a.score || Math.abs(a.p - a.g) - Math.abs(b.p - b.g) || a.g - b.g || a.p - b.p)

  const usedP = new Set<number>()
  const usedG = new Set<number>()
  const taken: { p: number; g: number; score: number }[] = []
  for (const pair of pairs) {
    if (usedP.has(pair.p) || usedG.has(pair.g)) continue
    usedP.add(pair.p)
    usedG.add(pair.g)
    taken.push(pair)
  }

  const inPredictedOrder = [...taken].sort((a, b) => a.p - b.p)
  const recall = ratio(taken.length, gold.length)
  const precision = ratio(taken.length, predicted.length)

  return {
    threshold,
    goldSteps: gold.length,
    predictedSteps: predicted.length,
    matched: taken.length,
    recall,
    precision,
    f1: ratio(2 * precision * recall, precision + recall),
    orderAgreement: ratio(longestIncreasing(inPredictedOrder.map((m) => m.g)), taken.length),
    matches: inPredictedOrder.map((m) => ({
      goldId: gold[m.g].id,
      predictedId: predicted[m.p].id,
      score: m.score,
    })),
    missed: gold.filter((_, g) => !usedG.has(g)).map((s) => s.id),
    extra: predicted.filter((_, p) => !usedP.has(p)).map((s) => s.id),
  }
}

export function compareIR(
  predicted: ProcedureIR,
  gold: ProcedureIR,
  threshold = DEFAULT_MATCH_THRESHOLD,
): IRComparison {
  const count = (k: 'hazards' | 'ppe' | 'tools' | 'checks') => ({
    gold: gold[k].length,
    predicted: predicted[k].length,
  })
  return {
    ...compareSteps(predicted.steps, gold.steps, threshold),
    counts: {
      hazards: count('hazards'),
      ppe: count('ppe'),
      tools: count('tools'),
      checks: count('checks'),
    },
  }
}
