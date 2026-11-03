/**
 * The SOPs the eval runs, and the module the planted defects are put into.
 *
 * One case today. `split: 'dev'` marks a SOP whose text and gold were in front
 * of the author while the pipeline was built; its numbers say "works on this
 * SOP", not "works". New SOPs are added here only after their gold IR is
 * written by hand (Phase 4, Part B), and are `held-out` until a model has been
 * run on them and the pipeline changed in response.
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
]

/** Planted defects go into the committed module, so they are the same break on every run. */
export const PLANT_BASE = {
  moduleId: 'gen-osha-appa',
  sopFile: 'generator/fixtures/osha-1910-147-appA.txt',
  label: 'the committed gen-osha-appa',
}
