# GenSpatio Generator

The Generator turns a written safety procedure (an SOP, "standard operating procedure") into a training module that the GenSpatio engine can play.

## What it does

1. You give it the text of an SOP.
2. A model reads it and writes a structured list of steps, each with a quote from the SOP (the **IR**, "intermediate representation": the SOP as data).
3. Plain code builds a module from the IR by re-using the existing 3D lockout/tagout (LOTO) room. It never invents objects. A step the room cannot do is **flagged** for a human, with its quote, in `review.json`.
4. Eight checks run the module, including a scripted "perfect trainee" that plays it start to finish. A small repair loop may fix what fails.
5. If it cannot be fixed safely, the module is marked `needs_human` and is not put in the build.

## Architecture

```mermaid
flowchart TD
    SOP["SOP text"] --> EX["extract<br/>(1 model call)"]
    EX --> IR["IR: steps, hazards, tools, checks<br/>every step has a source quote"]
    IR --> CO["compile<br/>(code places steps, model writes text)"]
    CO --> MOD["module: spec.json + locales + review.json"]
    MOD --> VA{"validate<br/>8 checks incl. perfectRun"}
    VA -->|all pass| OK["status: valid"]
    VA -->|wrong order| CODE["reorder by code<br/>(no model)"]
    CODE --> VA2["re-validate"]
    VA -->|other failure| REP["repair: model picks 1 of 5 operations<br/>(max 2 tries)"]
    REP --> VA2
    VA2 -->|passes| FIXED["status: repaired"]
    VA2 -->|still fails, or a rule or step would be removed| NH["status: needs_human<br/>not written to src/modules"]
    VA -->|schema broken| NH
```

The five repair operations: `restore_point`, `restore_action`, `remove_rule_ref`, `remove_rule`, `flag_step`. The model chooses among them. It never rewrites the spec, and everything an operation adds is copied from the LOTO room. `remove_rule` is always refused, and any repair that removes a compiled step ends `needs_human`.

The eight checks, in `validate/checks.ts`: schema, references, catalog, quotes, order, reachability, perfect-run, wrong-clicks. `perfectRun` (`src/spec/perfectRun.ts`) is the scripted trainee: it clicks the expected point for every step and must finish with 0 mistakes and full marks.

| Folder | Job |
|---|---|
| `extract/` | SOP text to IR; checks every quote is really in the SOP |
| `compile/` | IR to module; verb table, step placement, text and Telugu/Hindi drafts |
| `validate/` | the eight checks, the five repair operations, the retry loop, planted defects |
| `eval/` | the scorer, the harness, the report, the committed recording |
| `fixtures/` | SOP texts, gold answers, saved model replies |
| `llm.ts` | the only file that talks to the model provider (OpenRouter) |
| `cli.ts` | command line |

## How to run it

Needs Node 22. From the repo root:

```bash
npm ci
```

### Offline (replay): no key, no network, no cost

CI runs only this. Saved model replies are played back instead of calling the model.

```bash
npx vitest run
```

Check the committed module (all eight checks, no key needed):

```bash
npx vite-node generator/cli.ts validate gen-osha-appa generator/fixtures/osha-1910-147-appA.txt
```

Break a copy on purpose and watch it get fixed. `wrong-order` is repaired by code, so it needs no key either. The other plants (`missing-point`, `unreachable-step`, `dangling-rule`, `silent-mistake`) call the model:

```bash
npx vite-node generator/cli.ts validate gen-osha-appa generator/fixtures/osha-1910-147-appA.txt --plant wrong-order
```

Score a saved extraction against the answer key:

```bash
npx vite-node generator/cli.ts compare generator/fixtures/replies/osha-appA.sonnet-5.5.run.json generator/fixtures/gold/osha-appA.ir.json
```

Replay the whole eval table from the recording:

```bash
npx vite-node generator/eval/run.ts
```

> **Careful:** this rewrites `docs/generator/evals/<today>.md` and `.json`. If today is the date of a committed table, that file changes by one line (`live` becomes `replay`), and the numbers stay the same. To keep the committed label, run `git restore docs/generator/evals` afterwards. To check the committed table without touching it, run `npx vitest run generator/eval`.

Play the generated module in the browser:

```bash
npm run dev -- --port 5181
```

then open `http://localhost:5181/?module=gen-osha-appa`.

### Live: calls the model and costs money

The key is read from the environment variable `OPENROUTER_API_KEY`. If it is not set, the Generator reads a git-ignored `.env` file, if there is one. The key is never printed or saved. Never paste it into a file in this repo.

```bash
export OPENROUTER_API_KEY=...   # your own key, set in your shell
```

```bash
npx vite-node generator/cli.ts extract generator/fixtures/osha-1910-147-appA.txt
```

```bash
npx vite-node generator/cli.ts compile generator/runs/<the-extract-run>.json gen-my-module generator/fixtures/osha-1910-147-appA.txt
```

`compile` writes a passing module into `src/modules/<id>/`, so it changes the build. A failing one goes to `generator/runs/` (git-ignored) instead.

The full eval, all four SOPs and the five planted defects, made 25 calls and cost about $0.57. It overwrites the recording and the table:

```bash
npx vite-node generator/eval/run.ts --live
```

## Results

All numbers come from one live run on 2026-11-04 (25 model calls, $0.573958 as reported by the provider, 267.3 s in model calls). Model: `anthropic/claude-sonnet-5.5` through OpenRouter. Full table: [docs/generator/evals/2026-11-04.md](../docs/generator/evals/2026-11-04.md).

Terms: **gold** is the answer key, written by hand before the model saw the SOP. **Recall** is the share of gold steps the model found. **Precision** is the share of the model's steps that are in the gold. A step matches when its source quote shares at least half its words with a gold step's quote. **Held-out** means the gold was written and the pipeline was fixed before the model saw that SOP.

### Held-out SOPs (A to C), against the pass bar

The pass bar was written down before the run, in [`fixtures/heldout/GOLD-RULES.md`](fixtures/heldout/GOLD-RULES.md): recall at least 0.90, precision at least 0.90, quote errors exactly 0.

| SOP | Recall | Precision | Quote errors | Verdict |
|---|---|---|---|---|
| A: OSHA 1910.333(b)(2) | 100% (9/9) | 69% (9/13) **FAIL** | 0 of 25 | **FAIL** (precision) |
| B: OSHA 1910.269(d)(6)-(d)(8)(i) | 100% (9/9) | 39% (9/23) **FAIL** | 0 of 37 | **FAIL** (precision) |
| C: OSHA 1910.146(d) entry items | 71% (5/7) **FAIL** | 42% (5/12) **FAIL** | 0 of 20 | **FAIL** (recall, precision) |
| **Total A-C** (counts added) | 92% (23/25) | 48% (23/48) **FAIL** | 0 of 82 | **FAIL** (precision) |

**The held-out set fails the bar.** Nothing was tuned after seeing these numbers.

### Dev SOP (OSHA 1910.147 Appendix A): not held out

The SOP and its gold were in front of me while the extractor, the verb table and the checks were built. This row shows the pipeline works on that SOP. It is not evidence that it works on others, and it does not count.

| SOP | Recall | Precision | Quote errors | Verdict |
|---|---|---|---|---|
| OSHA 1910.147 Appendix A (**dev**) | 100% (13/13) | 100% (13/13) | 0 of 22 | pass (does not count) |

### What else passed

- Every extraction was valid and quoted only text that is in the SOP (0 of 104 quotes wrong, over all four SOPs).
- All four modules ended `valid` on the first look, with 0 repair calls.
- Planted defects: **5 of 5 caught** by the validator's first look. `missing-point`, `unreachable-step` and `dangling-rule` were repaired by the model in 1 call each. `wrong-order` was repaired by code in 0 calls. `silent-mistake` ended `needs_human` after 2 calls, because no operation can restore a deleted rule.
- Steps compiled / flagged for a human, out of the IR's steps: dev 7 / 6 of 13; A 6 / 7 of 13; B 8 / 15 of 23; C 2 / 10 of 12. The room covers the lockout core. It does not cover checks and knowledge steps, so those are flagged, not faked.
- Cost per SOP (extract and compile): $0.08 to $0.17.

### Error analysis

Why precision fails, in short: of the 27 problem rows (25 extra model steps and 2 missed gold steps), I sorted 10 as rules or conditions the model turned into steps, 13 as real actions that the gold left out, and 4 as step-size differences. None was "something else". The model's step definition is wider than the gold's, so precision measures that gap as much as model error. If every real action and every step-size difference were forgiven, pooled precision would be 79.2%, still under the bar. Across stricter and more lenient readings it ranges from 60.4% to 89.6%, and no reading reaches 0.90. C's recall fails because the gold splits one sentence into three steps and the model wrote one.

The sorting is a judgement, not a measurement. Full table, row by row: [docs/generator/evals/error-analysis.md](../docs/generator/evals/error-analysis.md).

## Known limits

- **The order check holds the module to the IR, not to physical safety.** If the SOP is itself in an unsafe order, the module passes. Earlier, with the verify step moved before the isolate step, all other checks passed and the perfect trainee scored 100.
- **All held-out SOPs are OSHA 29 CFR 1910 texts**, like the dev SOP. Their wording overlaps with it, so even a pass would not show how the pipeline does on other kinds of procedure.
- **One live run per SOP.** The model's replies vary between runs, so a second run could score differently.
- **The rule-deletion block is proven by tests only.** In the recorded live run, the model never asked to delete a rule.
- **Telugu and Hindi text is machine drafts for expert review.** No speaker has read them. They are marked `draft` in `review.json`.
- **No expert sign-off yet.** "Valid" means the module plays and a scripted trainee scores full marks. It does not mean a safety expert approved it.
- The verb table was tuned on one SOP. Matching is by quote-word overlap, and hazards, tools and checks are not scored.
- Held-out modules for A, B and C are built in memory by the eval and are not written to disk or committed. Only `gen-osha-appa` is in `src/modules/`.

More detail, decisions and phase-by-phase findings: [docs/generator/PLAN.md](../docs/generator/PLAN.md).

## How I built this

> **DRAFT: for Shyam to edit before this goes anywhere public.**

I write the spec and the tests. Claude Code writes most of the code. CI checks it on every push. I review every change.

Rules I set before the work started are in `CLAUDE.md`: no breaking the LOTO and Fire modules, smallest change that meets each phase, no invented facts or numbers (unknown is written "UNKNOWN"), and no secrets in the repo. The gold answer keys and the pass bar were written by hand before the model saw the held-out SOPs.
