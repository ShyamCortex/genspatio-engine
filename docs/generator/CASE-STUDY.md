# Case study: GenSpatio Generator

*One page for interviews. Every number is from the committed eval of 2026-11-04 (`docs/generator/evals/2026-11-04.md`) unless it says otherwise.*

## Problem

Safety training modules (lockout/tagout, fire response) are written by hand. Each one is a TypeScript config full of functions, so a new module is slow to author and cannot be produced from a document. Companies already have the procedure written down as an SOP (standard operating procedure). I wanted the SOP to become a playable 3D module, and I wanted every step traceable to the sentence it came from, because this is safety content.

## Approach

SOP text goes through four stages (diagram in `generator/README.md`):

1. **Extract.** One model call turns the SOP into an IR (intermediate representation: steps, hazards, tools, checks). Every step carries a quote, and code checks the quote is really in the SOP.
2. **Compile.** Plain code builds a module from the IR by re-using the existing LOTO room. A step the room cannot do is **flagged** for a human with its quote. The model only writes text and Telugu/Hindi drafts.
3. **Validate.** Eight checks, including a scripted "perfect trainee" that plays the module to the end and must make 0 mistakes and score full marks.
4. **Repair.** The model may fix a failure by picking one of five fixed operations. Otherwise the module is marked `needs_human`.

## Three key decisions

1. **A JSON spec plus a hydrator, not "JSON equals module config".** The engine's modules are code, not data. So I added a small declarative spec (a tiny condition and effect language) and a function that turns it into the normal config. The engine's step machine did not change. A test replays all 16 LOTO scenarios through the spec and the hand-written config and requires identical results. *Trade-off:* the language covers LOTO-style procedures, not Fire's hazard formulas.
2. **The model chooses from five operations; it never rewrites the spec.** Step order is fixed by code. A rule can never be deleted, and any repair that removes a step ends `needs_human`. *Trade-off:* the repair loop is less flexible, and it ends `needs_human` more often. In return a "repaired" module cannot have quietly lost a safety rule or step.
3. **Write the pass bar and the answer keys before running the model on new SOPs.** Three held-out SOPs, gold written by hand, bar fixed in advance: recall and precision at least 0.90, quote errors exactly 0. *Trade-off:* it can fail, and it did. I kept the failure in the record instead of tuning until it passed.

## Results

| | Recall | Precision | Quote errors | Verdict |
|---|---|---|---|---|
| Dev: OSHA 1910.147 App. A (not held-out) | 100% (13/13) | 100% (13/13) | 0 of 22 | pass, does not count |
| Held-out A: 1910.333(b)(2) | 100% (9/9) | 69% (9/13) | 0 of 25 | FAIL |
| Held-out B: 1910.269(d)(6)-(d)(8)(i) | 100% (9/9) | 39% (9/23) | 0 of 37 | FAIL |
| Held-out C: 1910.146(d) entry items | 71% (5/7) | 42% (5/12) | 0 of 20 | FAIL |
| **Held-out total** | **92% (23/25)** | **48% (23/48)** | **0 of 82** | **FAIL** |

- All 4 modules ended `valid` on the first look, 0 repair calls. Every quote the model gave was in the SOP.
- Steps compiled / flagged: dev 7 / 6 of 13; A 6 / 7 of 13; B 8 / 15 of 23; C 2 / 10 of 12.
- Planted defects: **5 of 5 caught**. Three repaired by the model (1 call each), one repaired by code (0 calls), one ended `needs_human` after 2 calls (a deleted rule cannot be restored).
- Live run: 25 model calls, 69,869 tokens in and 43,422 out, **$0.57**, 267 s in model calls. $0.08 to $0.17 per SOP.
- Engine: 810 tests and the typecheck pass; LOTO and Fire module code and the step machine were not changed.

## The failure and what I would do next

**Held-out precision is 48%, under the 90% bar.** I read all 27 problem rows. 10 are rules or conditions the model turned into steps, 13 are real actions my gold left out, and 4 are step-size differences. The prompt and my gold answer keys disagree on what counts as a step. So precision measures that disagreement as much as model error. Even forgiving every real action and every size difference, pooled precision would be 79.2%, and no reading I tried reaches 0.90 (range 60.4% to 89.6%). The sorting is my judgement, not a measurement. Detail: `docs/generator/evals/error-analysis.md`.

What I would do next:

1. Write **one shared step definition** that answers three questions: is an action inside an "if" branch a step, is an employer planning duty a step, and how big is one step. Derive both the prompt and the gold rules from it, so they cannot drift.
2. Measure the new rule on **new held-out SOPs**, not these three, which are no longer held-out once I change anything. Keep today's numbers as the baseline.
3. Include **non-OSHA SOPs.** All three held-out SOPs are OSHA 1910 texts like the dev SOP, so they cannot show how it does on other kinds of document.
4. Get a safety expert to review the output and a Telugu and a Hindi speaker to review the drafts. Today there is no sign-off.

**Other limits to say out loud:** one live run per SOP; the order check holds the module to the IR, not to physical safety; the rule-deletion block is proven by tests, not by a live example.

*Built by: I write the spec and tests, Claude Code writes most of the code, CI checks it, I review every change. (Draft: edit to match what you will say.)*
