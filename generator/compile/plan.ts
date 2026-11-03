/**
 * The plan — which written steps become moves, and which are handed to a human.
 *
 * Two passes, and only the second may involve a language model:
 *
 *   1. By rule (`planByRules`). Every IR step is classified by its own words
 *      (moves.ts). A step whose move is free is compiled; a step whose move
 *      another step already took is flagged, never doubled up.
 *   2. By suggestion (`applySuggestions`). For the steps the rules could not
 *      place, a model has been asked which catalog assets the step could be done
 *      on. A suggestion is only a suggestion: it compiles a step if, and only
 *      if, an asset it names belongs to a FREE move that is allowed to be
 *      claimed this way (`llmClaimable`). Otherwise the step is flagged, with
 *      the suggested assets attached so the person who authors it by hand knows
 *      where the model thought it might go.
 *
 * `flagForManualAuthoring` is the only way a step leaves the plan unplayed.
 * Nothing is invented to fill the gap: a flagged step simply is not in the
 * module, and `review.json` says so, with the SOP's own quote beside it.
 *
 * Pure: no I/O, no model call. The model's answer arrives as plain data.
 */

import type { IRStep, ProcedureIR } from '../extract/ir'
import { classify, moveById, movesForAsset } from './moves'
import type { MoveId } from './moves'

export type HowPlaced = 'rule' | 'search-assets'

export interface CompiledStep {
  step: IRStep
  move: MoveId
  how: HowPlaced
  /** For `search-assets`: the catalog assets the model named for this step. */
  suggestedAssets?: string[]
}

export interface FlaggedStep {
  irStepId: string
  order: number
  verb: string
  action: string
  sourceQuote: string
  /** Why no move was compiled for it, in one plain sentence. */
  reason: string
  /** Assets a model suggested (validated against the catalog), possibly none. */
  suggestedAssets: string[]
}

export interface Plan {
  compiled: CompiledStep[]
  flagged: FlaggedStep[]
}

/** A model's answer to "which assets could this step be done on?" */
export interface AssetSuggestion {
  stepId: string
  assetIds: string[]
}

export function flagForManualAuthoring(
  step: IRStep,
  reason: string,
  suggestedAssets: string[] = [],
): FlaggedStep {
  return {
    irStepId: step.id,
    order: step.order,
    verb: step.verb,
    action: step.action,
    sourceQuote: step.source_quote,
    reason,
    suggestedAssets,
  }
}

const stepRef = (s: IRStep) => `step ${s.order} (${s.id})`

export function planByRules(ir: ProcedureIR): Plan & { unplaced: IRStep[] } {
  const compiled: CompiledStep[] = []
  const flagged: FlaggedStep[] = []
  const unplaced: IRStep[] = []
  const taken = new Map<MoveId, IRStep>()

  for (const step of ir.steps) {
    const move = classify(step)
    if (move === null) {
      unplaced.push(step)
      continue
    }
    const holder = taken.get(move)
    if (holder) {
      flagged.push(
        flagForManualAuthoring(
          step,
          `The room can do "${moveById(move).summary}" once, and ${stepRef(holder)} already uses it.`,
        ),
      )
      continue
    }
    taken.set(move, step)
    compiled.push({ step, move, how: 'rule' })
  }
  return { compiled, flagged, unplaced }
}

/**
 * Settles the steps the rules left over, given the model's suggestions (an
 * empty list when no model was asked). Suggested ids that are not in the
 * catalog are dropped here, so a made-up asset can never reach a module.
 */
export function applySuggestions(
  base: Plan & { unplaced: IRStep[] },
  suggestions: AssetSuggestion[],
  catalogIds: ReadonlySet<string>,
): Plan {
  const compiled = [...base.compiled]
  const flagged = [...base.flagged]
  const taken = new Map<MoveId, IRStep>(compiled.map((c) => [c.move, c.step]))
  const byStep = new Map(suggestions.map((s) => [s.stepId, s.assetIds.filter((id) => catalogIds.has(id))]))

  for (const step of base.unplaced) {
    const assets = [...new Set(byStep.get(step.id) ?? [])]
    const candidates = assets.flatMap(movesForAsset).filter((m) => moveById(m).llmClaimable)
    const free = candidates.find((m) => !taken.has(m))

    if (free) {
      taken.set(free, step)
      compiled.push({ step, move: free, how: 'search-assets', suggestedAssets: assets })
      continue
    }
    let reason: string
    if (assets.length === 0) {
      reason = 'The room has no asset this step could be done on, and no pattern in the move table matches its words.'
    } else if (candidates.length === 0) {
      reason = `Suggested assets (${assets.join(', ')}) are not used by any move that a suggestion may claim.`
    } else {
      const holder = taken.get(candidates[0])
      reason = `Suggested assets (${assets.join(', ')}) belong to a move that ${holder ? stepRef(holder) : 'another step'} already uses.`
    }
    flagged.push(flagForManualAuthoring(step, reason, assets))
  }

  // Keep both lists in SOP order, whatever order the passes settled them in.
  compiled.sort((a, b) => a.step.order - b.step.order)
  flagged.sort((a, b) => a.order - b.order)
  return { compiled, flagged }
}
