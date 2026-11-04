/**
 * The SOPs the eval runs, and the module the planted defects are put into.
 *
 * `split: 'dev'` marks a SOP whose text and gold were in front of the author
 * while the pipeline was built; its numbers say "works on this SOP", not
 * "works". `split: 'held-out'` marks a SOP whose gold IR was written by hand
 * and marked REVIEWED BEFORE any model run on it (Phase 4, Part B; the rules
 * and the pass bar are in generator/fixtures/heldout/GOLD-RULES.md). It stays
 * held-out only while prompts, scorer, thresholds and the verb table are not
 * changed in response to its numbers.
 *
 * Order matters for nothing but the report: the dev SOP first, then A, B, C.
 * All three held-out SOPs are OSHA 29 CFR 1910 texts, like the dev SOP, so
 * their wording overlaps with it (lockout/tagout, "energy isolating device",
 * "authorized employee"). Held-out here means "not looked at while building",
 * not "a different kind of document".
 */

import type { EvalCase } from './harness'

export const CASES: EvalCase[] = [
  {
    id: 'osha-appa',
    title: 'OSHA 1910.147 Appendix A',
    sopFile: 'generator/fixtures/osha-1910-147-appA.txt',
    goldFile: 'generator/fixtures/gold/osha-appA.ir.json',
    moduleId: 'gen-osha-appa',
    split: 'dev',
  },
  {
    id: 'osha-333-b2',
    title: 'OSHA 1910.333(b)(2) (held-out A)',
    sopFile: 'generator/fixtures/heldout/osha-1910-333-b2.txt',
    goldFile: 'generator/fixtures/heldout/gold/osha-1910-333-b2.ir.json',
    moduleId: 'gen-osha-333-b2',
    split: 'held-out',
  },
  {
    id: 'osha-269-d6',
    title: 'OSHA 1910.269(d)(6)-(d)(8)(i) (held-out B)',
    sopFile: 'generator/fixtures/heldout/osha-1910-269-d6-d8i.txt',
    goldFile: 'generator/fixtures/heldout/gold/osha-1910-269-d6-d8i.ir.json',
    moduleId: 'gen-osha-269-d6',
    split: 'held-out',
  },
  {
    id: 'osha-146-d',
    title: 'OSHA 1910.146(d) entry items (held-out C)',
    sopFile: 'generator/fixtures/heldout/osha-1910-146-d-entry.txt',
    goldFile: 'generator/fixtures/heldout/gold/osha-1910-146-d-entry.ir.json',
    moduleId: 'gen-osha-146-d',
    split: 'held-out',
  },
]

/** Planted defects go into the committed module, so they are the same break on every run. */
export const PLANT_BASE = {
  moduleId: 'gen-osha-appa',
  sopFile: 'generator/fixtures/osha-1910-147-appA.txt',
  label: 'the committed gen-osha-appa',
}
