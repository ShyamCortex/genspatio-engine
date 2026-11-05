# Interview guide: GenSpatio engine + Generator

Written 2026-11-05 from the code at commit `5bcd293` (`main`, merge of PR #13). Read-only study.
Nothing in the code, config, dependencies or tests was changed to make this file.

## How to read this guide

- **Every claim has a file path** (and a function or line). Lines can drift: search the function name if a line number is off.
- **"NOT FOUND IN CODE — ask Shyam"** means I looked and the repo does not say. Do not guess in the interview. Section 15 collects all of these.
- **"CANDIDATE — Shyam confirms"** means the repo shows it happened, but only you know if it was hard, and why.
- Nothing here invents users, revenue, deployments, or hardware numbers. The repo has none.
- **Scope note.** The "PROJECT FOCUS" line in the brief was still a placeholder (`<paste the "what to cover" line...>`). I covered the whole repo: the 3D training engine and the Generator, because `CLAUDE.md` names the Generator as the current work. The construction module `src/modules/villa-30x40-east` is out of scope (`CLAUDE.md`) and is not analysed. This is the only line about it, plus one note under the numbers table in section 12 saying the counts include its files.
- **What I ran to make this.** `npm ci` (installs locked packages into git-ignored `node_modules`), `npx vitest run`, `npm run typecheck`, `npm run build` (writes git-ignored `dist/`), and read-only `git` and `grep`. I made **no model/API call**, no database call, and did not read `.env` (there is none in this checkout). I did not run `npm audit` (it calls an outside service).

---

## 1. Pitch

### 30-second version

GenSpatio is a 3D safety-training simulator that runs as **one HTML file** in a browser. No server, no login. A trainee practises a procedure, such as **lockout-tagout** (LOTO: locking a machine's power off so nobody can start it while it is being repaired). The app checks every click against the right order and scores it.

I also built a **Generator**. You give it a written procedure (an **SOP**, "standard operating procedure"). It produces a playable module. Every step is tied to a quote from the document. A scripted "perfect trainee" then plays the module to prove it works.

*Evidence:* `README.md` (lines 1–9, "Single static site. No backend, no login"), `generator/README.md` ("What it does").

### 2-minute version

**The problem.** Safety modules like LOTO and Fire response are written by hand as TypeScript. That is slow, and it cannot start from a document. Companies already have their procedure written down as an SOP. (`docs/generator/CASE-STUDY.md`, "Problem")

**The engine.** It is a Vite + React + three.js app. Each trade is a *module*: a config object that lists 3D objects, clickable points, ordered steps, rules for mistakes, a quiz and scoring. The engine knows nothing about isolators or extinguishers. The step logic is a **pure function** (same inputs always give the same output, no clock, no randomness), so tests run in plain Node. Two modules ship by hand: `loto` and `fire-response`. Both have English, Telugu and Hindi. (`src/engine/machine/procedure.ts` header; `README.md` "Architecture")

**The Generator.** Four stages (`generator/README.md` diagram):

1. **Extract.** One model call turns the SOP into an **IR** (intermediate representation: the SOP as structured data). Code then checks that every `source_quote` really appears in the SOP. (`generator/extract/extract.ts`, `quotes.ts`)
2. **Compile.** Plain code places each step on a move that LOTO's room already supports. A step the room cannot do is **flagged** for a human, never invented. The model only writes step text and Telugu/Hindi drafts. (`generator/compile/plan.ts`, `text.ts`)
3. **Validate.** Eight checks, including the perfect trainee. (`generator/validate/checks.ts`)
4. **Repair.** If a check fails, the model may pick one of five fixed operations, at most twice. Otherwise the module is marked `needs_human` and is kept out of the build. (`generator/validate/retry.ts`, `repair.ts`)

**The honest result.** On the SOP I built it against (OSHA 1910.147 App. A), 7 of 13 steps compile and 6 are flagged. On three SOPs held back for testing, recall was 92% but **precision was 48%, under my own 90% bar. It failed, and I kept the failure in the record.** (`docs/generator/evals/2026-11-04.md`; `docs/generator/CASE-STUDY.md`)

**How it was built.** 37 commits over 3 days (2026-11-02 to 2026-11-04). 23 of 24 non-merge commits carry a `Co-Authored-By: Claude` trailer. I write the spec, rules and answer keys; Claude Code writes most of the code; CI and I review. (`git log`; `generator/README.md` "How I built this", marked DRAFT)

**Terms used above, decoded once:**

| Term | Plain meaning |
|---|---|
| SOP | Written step-by-step company procedure |
| IR | The SOP turned into structured data (steps, hazards, tools, checks) |
| Pure function | No hidden inputs. Same input, same output |
| Held-out | Test SOPs whose answer keys were written before the model ever saw them |
| Recall / precision | Recall: share of correct steps the model found. Precision: share of the model's steps that were correct |
| CI | Continuous integration: a robot that runs the tests on every push |

---

## 2. What I built vs what came from elsewhere

| Piece | Where it came from | Evidence |
|---|---|---|
| Engine, LOTO, Fire modules | Already complete in the first commit: 296 files, 41,502 lines added on 2026-11-02. **Who wrote them and when: NOT FOUND IN CODE — ask Shyam.** | `git show --stat 53bdae1` |
| ~1/3 of the engine files | README says they came "near-verbatim" from an earlier "Class 10 Electricity" science-sim project: geometry cache, camera rig, frame-rate guard, `localStorage` wrapper, i18n provider, theme tokens, UI kit, audio layer | `README.md` "Reuse from the science-sim engine" |
| Generator (`generator/`, `src/spec/`, `src/modules/gen-osha-appa`, `docs/generator/`) | Built in this repo from 2026-11-02 to 04, by Claude Code to a plan | `git log`; `docs/generator/PLAN.md` |
| Plan, decisions D1–D5, hard rules | Written by me and approved by me ("Approved by Shyam on 2 Nov") | `docs/generator/PLAN.md` "Key decisions"; `CLAUDE.md` |
| Gold answer keys + pass bar for held-out SOPs | Hand-written by me. Commit `8cf45be` is the only non-merge commit **without** a Claude trailer | `git log --no-merges --invert-grep --grep='Co-Authored-By: Claude'`; `generator/fixtures/heldout/GOLD-RULES.md` |
| `src/modules/gen-osha-appa/*` | **Generated output**, not hand-written. Header says "Do not edit by hand" | `src/modules/gen-osha-appa/index.ts` |
| Textures | CC0 sets from Poly Haven, downloaded by script and committed | `src/assets/textures/ATTRIBUTION.md`; `scripts/fetch-textures.mjs` |
| Audio | Synthesised by my own script, so "no licence at all" | `scripts/generate-audio.mjs` header |
| Two `.hdr` sky maps | Source and licence: **NOT FOUND IN CODE — ask Shyam** (no attribution file in `src/assets/env/`) | `ls src/assets/env` |
| Language model | Claude Sonnet 5.5 through OpenRouter (a service that routes to many model providers) | `generator/llm.ts:30` |
| Open-source libraries | See section 3 | `package-lock.json` |
| SOP texts | Public US regulations (OSHA 29 CFR 1910), saved with source URL and fetch date | `generator/fixtures/`, `generator/fixtures/heldout/` |

**One-line take for the interview:** "The engine pre-dated this repo and part of it was reused from an earlier project. The Generator, the validator and the evals are what I designed and drove here, with Claude Code writing most of the code."

---

## 3. Tech stack

Versions are from `package-lock.json` (the locked, actually-installed versions). Column "Why-source" says whether the repo states the reason, or it is my general reasoning (then say it as your own view, not as a fact from the repo).

| Layer | Tool | Version | Why it is used here | One alternative, and why not | Why-source |
|---|---|---|---|---|---|
| Language | TypeScript | 5.9.3 | Types the module contract so a bad config fails at compile time | Plain JS: no contract checking | general |
| UI | React | 18.3.1 | Screens (briefing, run, quiz, results) | Vue/Svelte: no reason stated | NOT FOUND IN CODE — ask Shyam |
| 3D | three.js | 0.169.0 | WebGL 3D scene | Babylon.js: not discussed | NOT FOUND IN CODE — ask Shyam |
| 3D in React | @react-three/fiber (R3F) | 8.18.0 | Lets React components describe the 3D scene | Raw three.js: more manual glue | general |
| Post effects | postprocessing / @react-three/postprocessing / n8ao | 6.39.4 / 2.19.1 / 2.0.0 | Ambient occlusion and bloom on higher quality tiers (`src/engine/scene/PostFX.tsx`) | No post effects: flatter look on strong GPUs | repo (`tiers.ts`) |
| Collision | three-mesh-bvh | 0.7.8 | Fast camera collision (`src/engine/camera/collision.ts`) | Hand-written AABB only | general |
| State | zustand | 4.5.7 | Thin store around the pure machine (`sessionStore.ts`) | Redux: heavier | NOT FOUND IN CODE (no reason written) |
| Step logic | Hand-written reducer | n/a | Pure, replayable, no dependency | XState: audit notes none is used; reason beyond purity **NOT FOUND IN CODE — ask Shyam** | repo (`AUDIT.md` §4) |
| Validation | zod | 4.6.7 | One schema gives TS types, runtime checks, and JSON Schema for the model (`z.toJSONSchema`) | ajv + hand-typed types: two sources of truth | repo (`PLAN.md` D2) |
| Build | Vite | 5.4.21 | Dev server, aliases, per-module builds | Webpack: slower config | general |
| Single-file output | vite-plugin-singlefile | 2.3.3 | Chrome blocks module scripts over `file://`, so everything is inlined | Normal multi-file build: blank page off a USB stick | repo (`vite.config.ts` comment) |
| Tests | vitest | 2.1.9 | Runs in Node, no browser needed | Jest: needs more setup for ESM/Vite aliases | general |
| Images | sharp | 0.35.3 (dev) | Downscales textures in `scripts/fetch-textures.mjs` | ImageMagick | repo (README) |
| Runtime | Node | CI uses 22; I ran 22.23.4 | Generator scripts, tests. CI is pinned to 22 because the planned Langfuse SDK needs 22+ | Node 24 (the audit machine used 24.18.0): not needed | repo (`test.yml` comment; `AUDIT.md` §10) |
| CI | GitHub Actions | `actions/checkout@v4`, `setup-node@v4` | Typecheck + full tests on every push/PR | none discussed | repo (`.github/workflows/test.yml`) |
| Model access | OpenRouter, native `fetch`, **no SDK** | n/a | No Anthropic credits available (see D5); one-file boundary | Anthropic SDK: needs prepaid credits | repo (`PLAN.md` D5; `llm.ts` header) |
| Model | `anthropic/claude-sonnet-5.5` | n/a | Structured output supported (checked 3 Nov) | Haiku: comparison **not run** | repo (`llm.ts:30`; `PLAN.md` Phase 4 "Not done") |
| Storage | `localStorage` | browser | Settings and last 20 attempts, on the device only | Server DB: README says no logins/servers on purpose | repo (`attempts.ts`; README "Deliberately not built") |
| i18n | Custom `I18nProvider` | n/a | Engine + module text bundles merged; en/te/hi | i18next: not discussed | repo (`AUDIT.md` §7) |

Dependency counts: 10 runtime, 10 dev (see section 12).

---

## 4. Architecture

There is **no server, no database, and no background worker** in this repo. The runtime is a static file. The Generator is an offline command-line tool that runs on a developer machine. The only outside API is the model provider.

```mermaid
flowchart LR
  subgraph Browser["Trainee device: one inlined index.html, works offline"]
    UI["React screens + R3F 3D scene"]
    ST["zustand stores: sessionStore, appStore"]
    FSM["Pure machine: procedure.ts, tick.ts, scoring.ts"]
    CFG["ModuleConfig: loto, fire-response, gen-osha-appa"]
    LS[("localStorage: settings + last 20 attempts")]
    UI --> ST
    ST --> FSM
    FSM --> CFG
    ST --> LS
  end

  subgraph Build["Build time: Node + Vite"]
    BLD["scripts/build.mjs + vite.config.ts"]
  end
  BLD -->|"one file per module, under 40 MB"| Browser

  subgraph Gen["Generator: offline CLI run with vite-node"]
    EX["extract"] --> CO["compile"]
    CO --> VA["validate + repair, max 2 tries"]
  end
  VA -->|"valid or repaired: writes src/modules/gen-id"| BLD
  VA -->|"needs_human: writes generator/runs, git-ignored"| RUNS["generator/runs"]

  LLM["OpenRouter to anthropic/claude-sonnet-5.5"]
  EX --> LLM
  CO --> LLM
  VA -.->|"repair step only"| LLM

  CI["GitHub Actions: typecheck + vitest, replays saved replies, no API key"]
```

Evidence: `src/main.tsx` (boot), `vite.config.ts` (`modulesPlugin`, `viteSingleFile`), `scripts/build.mjs` (40 MB check), `generator/cli.ts` (`runCompile`: writes to `src/modules/<id>` if not `needs_human`, else to `generator/runs`), `generator/llm.ts`, `.github/workflows/test.yml`.

| Box you may be asked about | Answer |
|---|---|
| Server / functions | None. `git grep` for server/DB libraries finds only `scripts/serve-dist.mjs`, a local static server used to prove the build makes one request |
| Database | None. Attempts live in `localStorage` (`src/engine/scoring/attempts.ts`) |
| External APIs | One: OpenRouter, only from the Generator CLI. The browser app never calls it |
| Background workers | None. CI is the only automation |

---

## 5. Folder map and the 10 files that matter

```
CLAUDE.md                     rules for AI sessions (hard rules, how to run, teach-back block)
README.md                     engine README (parts are stale: see section 11)
docs/generator/               AUDIT.md (facts), PLAN.md (phases + findings), CASE-STUDY.md, evals/, module-spec.schema.json
docs/ADDING_A_MODULE.md       how to add a trade by hand
generator/                    the SOP-to-module tool
  llm.ts                      the ONLY file that knows the model provider
  extract/  compile/  validate/  eval/   the four stages + scorer
  fixtures/                   SOP texts, gold answer keys, saved model replies
src/engine/                   knows scenes, points, steps, rules, quiz, score. Knows no trade
  types/module.ts            the module contract
  machine/                    pure step machine, hazards tick, scoring
  state/                      zustand stores, storage, licence gate
  scene/ camera/ nav/ ui/ screens/ tutor/ i18n/ audio/   React + three layers
src/spec/                     ModuleSpec (JSON) schema, hydrator, load-time validator, perfectRun, catalogs
src/modules/                  loto/, fire-response/, gen-osha-appa/ (generated), contract.test.ts
scripts/                      build.mjs, fetch-textures.mjs, generate-audio.mjs, serve-dist.mjs
.github/workflows/test.yml    CI
```

### The 10 most important files

| # | File | One line |
|---|---|---|
| 1 | `src/engine/types/module.ts` | The module contract: `ModuleConfig` and every sub-type (1,108 lines). |
| 2 | `src/engine/machine/procedure.ts` | Pure step machine. `applyAction` (line 403) decides accepted / blocked / violation / skip. |
| 3 | `src/engine/state/sessionStore.ts` | zustand glue: `dispatchPoint`, `tickFrame`, phases briefing → running → quiz → results. |
| 4 | `vite.config.ts` | `virtual:modules` discovers `src/modules/*/index.ts`; `viteSingleFile` inlines everything. |
| 5 | `src/spec/schema.ts` | Zod `ModuleSpecSchema`, the small `Cond` condition language, `ModuleIdSchema`. |
| 6 | `src/spec/hydrate.ts` | `hydrateSpec` (line 219) turns JSON spec into the engine's normal config. `compileCond` (line 86). |
| 7 | `src/spec/perfectRun.ts` | `perfectRun` (line 111): the generic scripted trainee. Honours `enabledWhen` like the real UI. |
| 8 | `generator/llm.ts` | `createLlm` (136): request, strict JSON schema, key handling, error scrubbing. |
| 9 | `generator/validate/checks.ts` | `validateModule` (114): the eight checks. |
| 10 | `generator/validate/retry.ts` | `validateWithRetry`: code fixes order, model picks from five operations, max 2 tries, `needs_human`. |

Also worth knowing: `generator/extract/extract.ts:33` (the extraction prompt) and `src/modules/contract.test.ts` (the rules every module must pass).

---

## 6. Main flows

### Flow 1. Boot and load-time check

Why it matters: a broken module shows a plain error list, not a wrong-looking scene.

```mermaid
sequenceDiagram
  participant B as Browser
  participant M as main.tsx boot
  participant R as registry.ts
  participant V as validateModuleConfig
  participant A as App
  B->>M: open index.html, maybe with ?module=id
  M->>R: dynamic import of registry and App
  alt a spec throws while modules are imported
    R-->>M: SpecError with issues
    M-->>B: ConfigErrorScreen lists the issues
  else imports succeed
    M->>R: selectModule(location.search)
    R-->>M: the module, or the first one if the id is unknown
    M->>V: validateModuleConfig(module)
    alt issues found
      V-->>M: plain sentences
      M-->>B: ConfigErrorScreen, nothing rendered
    else no issues
      M->>A: render App with the module
    end
  end
```

Evidence: `src/main.tsx` (`boot`, lines ~45–82), `src/modules/registry.ts:28` (`selectModule`), `src/spec/validate.ts:36`. Note: an unknown `?module=` silently falls back to the first module (`registry.ts`).

### Flow 2. A trainee clicks a hotspot

```mermaid
sequenceDiagram
  actor T as Trainee
  participant H as Hotspot.tsx
  participant S as sessionStore
  participant P as procedure.applyAction
  participant K as tick.ts
  participant U as Screens and effects
  T->>H: click a 3D point
  H->>S: dispatchPoint(config, pointId)
  S->>S: stop if the scene is frozen
  S->>P: applyAction(config, state, pointId and Date.now(), policy)
  Note over P: policy is block in Learn mode, enforce in Practice and Test
  P-->>S: new state + outcomes (advanced, stepCompleted, violation)
  S->>S: play sound if accepted, settleTransition
  S-->>U: zustand notifies subscribers
  U-->>T: next step, or consequence overlay, or results
  loop every frame
    U->>S: tickFrame(config, inputs, dt) from TickDriver
    S->>K: tick(...) hazards and hold/sweep progress
  end
```

Evidence: `src/engine/scene/Hotspot.tsx:109` (onClick), `sessionStore.ts` `dispatchPoint` / `tickFrame` / `policyFor`, `procedure.ts:403`, `tick.ts:74`, `TickDriver.tsx:22`. The caller passes `Date.now()`, so the machine itself has no clock.

### Flow 3. Generator, end to end

```mermaid
sequenceDiagram
  actor D as Developer
  participant C as generator/cli.ts
  participant E as extract.ts
  participant L as llm.ts then OpenRouter
  participant K as compile.ts
  participant V as validateWithRetry
  participant F as Files
  D->>C: extract sop.txt
  C->>E: extract(sopText, llm)
  E->>L: EXTRACT_SYSTEM + SOP, JSON schema from Zod
  L-->>E: JSON text
  E->>E: Zod parse, then checkQuotes against the SOP
  E-->>C: IR, issues, quote errors. Run record saved to generator/runs
  D->>C: compile ir.json gen-id
  C->>K: compileSop(ir)
  K->>K: planByRules in plain code
  K->>L: search_assets, only if some step is unplaced
  K->>L: write_text, translate_te, translate_hi
  K-->>C: spec, locales, review
  C->>V: validateWithRetry(module, sopText)
  V-->>C: valid, repaired, or needs_human
  alt valid or repaired
    C->>F: write src/modules/gen-id
  else needs_human
    C->>F: write generator/runs/...needs-human, outside the build
  end
```

Evidence: `generator/cli.ts` `runCompile` (the `ok ? join('src/modules', moduleId) : join(RUNS_DIR, ...)` line), `compile.ts` header diagram, `extract.ts:82` `extract()`.

### Flow 4. Validate and repair loop

```mermaid
sequenceDiagram
  participant R as retry.ts
  participant C as checks.ts
  participant P as repair.ts
  participant L as Model
  R->>C: validateModule (8 checks)
  C-->>R: report
  opt order check failed
    R->>P: reorderToSopOrder (code, no model)
    R->>C: validate again
  end
  loop up to 2 times, while not ok and schema not failed
    R->>L: issues + module context + the 5 allowed operations
    L-->>R: list of operations (flat JSON)
    R->>P: applyRepair(ops)
    P-->>R: applied, refused with reasons, needsPerson
    R->>C: validate again
    alt remove_rule asked, or a compiled step removed
      R-->>R: stop now, status needs_human
    end
  end
  R-->>R: status valid, repaired, or needs_human
```

Evidence: `generator/validate/retry.ts` (`MAX_RETRIES = 2` at line 56; `fixOrderByCode` at 121), `repair.ts` (`removeRule` at 186 always throws `NeedsPerson`; `reorderToSopOrder` at 211).

### Flow 5. CI and the eval table (no API key)

```mermaid
sequenceDiagram
  participant G as GitHub push or PR
  participant CI as test.yml
  participant T as vitest
  participant Rec as Saved replies and eval.json
  G->>CI: trigger
  CI->>CI: npm ci, then npm run typecheck
  CI->>T: npx vitest run
  T->>Rec: load saved model replies
  T->>T: run the real extract, compile, validate code against the replies
  T->>T: committed.test.ts rebuilds the eval table, must match exactly
  T-->>CI: pass or fail
```

Evidence: `.github/workflows/test.yml`, `generator/eval/committed.test.ts`, `generator/eval/harness.ts` (`recordingLlm`, `replayLlm`, `StaleRecordingError`), `generator/fixtures/replies/*.json`.

---

## 7. Data model and security rules

**There is no database** (`git grep` finds no DB library). So there are no tables or row-level rules. The "data model" is the set of typed JSON documents the Generator moves around, plus one thing in `localStorage`. Below, "JSON Schema" means a machine-readable description of what shape JSON may have.

```mermaid
erDiagram
  PROCEDURE_IR ||--o{ IR_STEP : steps
  PROCEDURE_IR ||--o{ HAZARD : hazards
  PROCEDURE_IR ||--o{ PPE : ppe
  PROCEDURE_IR ||--o{ TOOL : tools
  PROCEDURE_IR ||--o{ CHECK : checks
  IR_STEP }o--o{ HAZARD : hazard_ids
  IR_STEP }o--o{ TOOL : tool_ids
  IR_STEP }o--o{ CHECK : check_ids

  MODULE_SPEC ||--o{ SCENE_OBJECT : objects
  MODULE_SPEC ||--o{ POINT : points
  SCENE_OBJECT ||--o{ POINT : objectId
  MODULE_SPEC ||--o{ SPEC_STEP : procedure_steps
  SPEC_STEP ||--o{ ACTION : actions
  ACTION }o--|| POINT : pointId
  MODULE_SPEC ||--o{ RULE : procedure_rules
  SPEC_STEP }o--o{ RULE : onEnterRuleIds
  MODULE_SPEC ||--o{ QUIZ_QUESTION : quiz
  QUIZ_QUESTION ||--o{ QUIZ_OPTION : options
  MODULE_SPEC ||--|| SCORING : scoring

  MODULE_SPEC ||--|| REVIEW : "same folder"
  REVIEW ||--o{ REVIEW_STEP : steps
  REVIEW_STEP }o--|| IR_STEP : irStepId
  REVIEW ||--|| VALIDATION_RECORD : validation

  STORED_ATTEMPT {
    string at
    object trainee_name_and_roll
    number durationSec
    object breakdown
    array stepResults
    array violations
    number hintsUsed
    object quiz
  }
  IR_STEP {
    string id
    number order
    string verb
    string action
    string source_quote
  }
  REVIEW_STEP {
    string irStepId
    string status
    string sourceQuote
  }
  VALIDATION_RECORD {
    string status
    number retries
    object checks
    array repairs
  }
```

Evidence: IR shapes `generator/extract/ir.ts` (`StepSchema`, `HazardSchema`, ...); spec shapes `src/spec/schema.ts` (`sceneObjectShape`, `pointShape`, `actionShape`, `stepShape`, `ruleShape`, `QuizQuestionSchema`, `ScoringSchema`, `ModuleSpecSchema`); review shape `generator/compile/compile.ts` (`Review`, `ReviewStep`); validation shape `generator/validate/retry.ts` (`ValidationRecord`); attempts `src/engine/scoring/attempts.ts` (`StoredAttempt`; key `attempts.<moduleId>.v1`; keeps 20).

### The "security rules" that exist (they are validation rules, not access rules)

| Rule | What it stops | Evidence |
|---|---|---|
| `z.strictObject` on every spec object | A misspelt key (`visibleWhn`) is an error, not silently ignored | `src/spec/schema.ts` header, `ModuleSpecSchema` |
| `ModuleIdSchema` = `^[a-z0-9-]+$` | Module ids become folder names and URL params, so no path tricks | `src/spec/schema.ts:247` |
| `Cond` is a closed mini-language (8 forms) | A generated spec cannot contain code. Only data, compiled to closures by `compileCond` | `schema.ts` `CondSchema`; `hydrate.ts:86` |
| Renderers come from a fixed library | A spec cannot ask for a 3D part that does not exist | `hydrate.ts` header; `src/spec/lotoRoom.ts` |
| Every id must resolve (`specIssues`, `validateModuleConfig`) | Dangling point / rule / locale-key references | `hydrate.ts:165`; `src/spec/validate.ts:36` |
| Every `source_quote` must be a substring of the SOP | An invented step cannot pass quietly | `generator/extract/quotes.ts:52` |
| `remove_rule` is never carried out | A model cannot "fix" an issue by deleting the safety rule that reports it | `repair.ts:186` |
| A module that fails goes to `generator/runs/`, not `src/modules/` | A broken spec cannot break the build or other modules | `cli.ts` `runCompile` |
| `.env`, `.env.*`, `generator/runs/` are git-ignored | API key and model output do not get committed | `.gitignore` |
| API key is only put in the `Authorization` header and scrubbed from error text | Key does not leak in logs | `generator/llm.ts` `createLlm` (`scrub`) |

**What does NOT exist (be ready to say so):** user accounts, authentication, row-level rules, signed attempts. Attempts in `localStorage` hold the trainee's name and roll number and can be edited in devtools (`attempts.ts`; `storage.ts`).

---

## 8. AI / LLM parts

| Question | Answer | Evidence |
|---|---|---|
| Where is the model called? | Only through `LlmFn`. The one implementation is `createLlm` | `generator/llm.ts:136` |
| Which stages call it? | **Extract** (1 call), **Compile** (`search_assets` only if a step is unplaced, then `write_text`, `translate_te`, `translate_hi`), **Repair** (0–2 calls) | `extract.ts`; `compile/text.ts` (`ask`); `validate/retry.ts` |
| Model | `anthropic/claude-sonnet-5.5` via `https://openrouter.ai/api/v1/chat/completions` | `llm.ts:30–31` |
| Where are the prompts? | In code as string constants: `EXTRACT_SYSTEM` (`extract.ts:33`, version `extract-v1`), `SEARCH_SYSTEM` (`text.ts:99`), `WRITE_SYSTEM` (`text.ts:160`), the translate prompt (`text.ts` ~267), all `compile-v1`; `REPAIR_SYSTEM` (`retry.ts`, `repair-v1`) | files named |
| Prompt versioning | A version string is saved in every run record and in `review.json`; changing a prompt without re-recording fails a test | `extract.ts:31`; `text.ts:37`; `retry.ts:55`; `compile/replay.test.ts` |
| Tool definitions? | **None.** It does not use tool/function calling. It uses *structured output* (the API forces the reply to match a JSON Schema). `search_assets` limits answers with a `z.enum` of real asset ids. Note: the early plan said "strict tool use"; the code does not do that | `llm.ts` `buildRequestBody` (`response_format: json_schema`, `strict: true`); `text.ts` `searchAssets`; `PLAN.md` Phase 2 prompt |
| Provider guard | `provider.require_parameters: true`, so OpenRouter routes only to a backend that honours the schema | `llm.ts:99` |
| How is output checked? | Never trusted. (1) JSON parse. (2) Full Zod schema, including cross-references. (3) Every quote must be in the SOP. (4) After compile: eight checks, including a full scripted play-through. (5) The model cannot edit the spec; it only picks from five operations | `extract.ts` `interpretReply`; `ir.ts` `irIssues`; `checks.ts`; `repair.ts` header |
| What does the model NOT decide? | Which steps compile (rules do, `plan.ts`), step order (code, `reorderToSopOrder`), rule deletion (refused), step removal (always goes to a person) | `plan.ts` header; `retry.ts` header |
| Failure handling | `LlmError` on HTTP errors, non-JSON bodies, empty replies. 300 s timeout (`TIMEOUT_MS`). A reply cut at the token limit is reported as such. A bad repair reply counts as one try. After 2 tries: `needs_human`. **No automatic retry or backoff on network errors; no fallback model** | `llm.ts:35, 136–`; `extract.ts` (`finishReason === 'length'`); `retry.ts` |
| Max output | `DEFAULT_MAX_TOKENS = 16000` | `llm.ts:34` |
| Cost | Reported by the provider per call (`usage.cost`), never estimated by code. See numbers below. **No spend cap in code** (search found only a reporting helper `spend`) | `llm.ts` `parseResponse`; `eval/harness.ts` |
| Caching | NOT FOUND IN CODE (no prompt caching; no response cache except saved test replies) | grep of `llm.ts` |
| Tracing / observability | Planned (Langfuse), **not done** | `PLAN.md` Phase 5 findings |
| Evals | Gold answer keys, scorer by quote-word overlap (Jaccard ≥ 0.5), 3 held-out SOPs, 5 planted defects, pass bar fixed in advance | `generator/eval/compareIR.ts`; `report.ts:34` `PASS_BAR`; `GOLD-RULES.md` |
| Prompt injection | SOP text goes into the user message inside `<sop>` tags with no filtering. Damage is limited by design: output is data checked against a schema and never executed. **Not tested.** | `extract.ts` `buildUserMessage` |
| Languages | Telugu/Hindi are model drafts, marked `draft` in `review.json`. No speaker has read them | `review.json` `translations`; `generator/README.md` limits |

**Cost and size facts (from the repo's own docs; I did not re-run live calls):**

| Run | Calls | Cost (provider-reported) | Source |
|---|---|---|---|
| Extract OSHA App. A, once | 1 | $0.047584 (4,192 in / 3,920 out tokens) | `PLAN.md` "1 findings" |
| Compile OSHA App. A | 4 | $0.066698 | `PLAN.md` "2 findings" |
| One repair call | 1 | $0.009014 | `PLAN.md` "3 findings" |
| Full 2026-11-04 eval (4 SOPs + 5 planted defects) | 25 | $0.573958, 267.3 s in model calls, 69,869 tokens in / 43,422 out | `docs/generator/evals/2026-11-04.md`; `CASE-STUDY.md` |
| Per SOP (extract + compile) | n/a | $0.08 to $0.17 | `generator/README.md` |

---

## 9. Key design decisions

"What I'd change" is a suggestion drawn from limits the repo itself states. Replace it with your own view.

| # | Decision | Evidence | Gain | Cost | What I'd change |
|---|---|---|---|---|---|
| 1 | **Pure, replayable step machine.** No `Date.now()`, no randomness; caller passes time | `procedure.ts` header; `AUDIT.md` §4 | Tests run in plain Node. Same action log gives same state, so a score is defensible. Made the perfect-trainee runner possible | Every caller must pass time. All "physics" must live in module data | Nothing structural. Add a property-based test over random click sequences |
| 2 | **`ModuleSpec` (JSON) + `hydrateSpec`, not "JSON = config"** | `PLAN.md` D1; `schema.ts` header; `hydrate.ts` header | Engine core unchanged. A model can write JSON. A test replays all 16 LOTO scenarios through the spec and through the hand config and requires identical results | The mini-language covers LOTO-style procedures only. Fire's hazard formulas are out | Add arithmetic to `Cond`/`Effect` only if a second room needs it |
| 3 | **All provider code in one file (`llm.ts`), OpenRouter, no SDK** | `PLAN.md` D5; `llm.ts` header | No new package. Swapping provider is a one-file change. Every reply is re-validated with Zod anyway | Extra hop, extra billing layer. No built-in retry | Add bounded retry with backoff and a per-run spend cap |
| 4 | **Model picks from 5 operations; code owns order and rule/step loss** | `repair.ts`, `retry.ts` headers; commit `fe789e9` | A "repaired" module cannot quietly lose a rule or step | Less flexible; ends `needs_human` more often | Measure how often `needs_human` happens on a larger SOP set |
| 5 | **Reuse LOTO's room for every generated module** | `src/spec/lotoRoom.ts`; `PLAN.md` B8 | Contract tests (camera, sightlines) stay green. Nothing invented | Only 7 of 13 steps compile on the dev SOP. Checks and knowledge steps are flagged | New rooms need new assets: a separate project |
| 6 | **Pre-registered pass bar; keep the failure** | `GOLD-RULES.md` §4; `report.ts:34`; `CASE-STUDY.md` | Honest, defensible numbers | The headline result is a FAIL (precision 48%) | One shared step definition for prompt and gold; re-test on new held-out SOPs, including non-OSHA |
| 7 | **Single-file offline build, 40 MB budget** | `vite.config.ts` comment; `scripts/build.mjs` | Runs off a USB stick over `file://`; one file per module | ~5 MB per module; base64 inflation; no incremental loading | Measure real load time/FPS first (never measured: `PLAN.md` 0d "not started") |
| 8 | **Record/replay model calls in CI** | `harness.ts`; `committed.test.ts`; `test.yml` | CI needs no key and costs nothing. A prompt change without re-recording fails | The recording is one sample. Stale recordings need a paid re-record (one cost $0.1817) | Several recorded samples per SOP to show variance |

---

## 10. Challenges and bugs (evidence only)

Every row is **CANDIDATE — Shyam confirms**. The repo shows it happened. Only you can say how hard it was and what you personally did. All hashes are in `git log`; "PLAN" is `docs/generator/PLAN.md`.

| # | What happened | Evidence | Fix | Label |
|---|---|---|---|---|
| C1 | No Anthropic API credits, so the planned SDK route was blocked | PLAN D5; `llm.ts` header | Switched to OpenRouter behind one function type, `LlmFn` | CANDIDATE — Shyam confirms |
| C2 | Module configs are TypeScript closures, so "module.json" could not express a module | `AUDIT.md` §0.2; PLAN D1; commit `7084d29` | `ModuleSpec` + `hydrateSpec`; equivalence test over all 16 LOTO scenarios plus every wrong click | CANDIDATE — Shyam confirms |
| C3 | A spec that fails Zod throws at import, and in dev that error screen replaces **every** module | PLAN "0a findings"; `checks.ts` header | Nothing reaches `src/modules/` until validated. Failures go to `generator/runs/` (`cli.ts`) | CANDIDATE — Shyam confirms |
| C4 | A generic click replay could "pass" Fire while the fire was still burning, because the machine ignores `enabledWhen`; only the UI layer enforces it | PLAN "0b findings"; commit `195d0d9`; `src/spec/perfectRun.test.ts`; `perfectRun.ts` header | The runner honours `enabledWhen` (walk to the right station, or wait a frame). No engine or Fire code changed | CANDIDATE — Shyam confirms |
| C5 | With "verify" moved before "isolate", all seven checks passed and the trainee scored 100 | PLAN "3 findings" (Gap found) | New eighth check `order` (commit `9e1959a`); later fixed by code, not model (`fe789e9`) | CANDIDATE — Shyam confirms |
| C6 | In a live run, the model "repaired" a wrong-order module by choosing `flag_step s7`, deleting the verify step | PLAN "4 findings (Part A)" | Order is re-sorted by code before any model call; any repair that removes a step ends `needs_human` (`fe789e9`; `retry.ts`, `repair.ts`) | CANDIDATE — Shyam confirms |
| C7 | A model could delete a safety rule to silence an issue | PLAN "3 findings", Other limits; `9e1959a` | `remove_rule` refused in code (`repair.ts:186`), loop stops. Proven by tests only; the live model never asked | CANDIDATE — Shyam confirms |
| C8 | Only 13 of 48 hand-written gold quotes were exact substrings of the saved SOP files | commit `cde4f47` message; PLAN "4 Part B, before the run" | 24 quotes aligned to the files; 11 with no matching text were decided by me and dropped (`c5cc44f`) | CANDIDATE — Shyam confirms |
| C9 | Same SOP and prompt scored 12/13 once and 13/13 another time. The miss was a scorer artefact: unequal quote lengths hurt the Jaccard overlap | PLAN "1 findings", "4 findings (Part A)" | I shortened the gold quote for `s6` (`8cf45be`). Treated as sampling variance, not fixed | CANDIDATE — Shyam confirms |
| C10 | Held-out precision 48%: the prompt's step definition is wider than my gold's (`GOLD-RULES.md` §3 excludes "if/when" clauses and prohibitions; `EXTRACT_SYSTEM` does not) | `docs/generator/evals/error-analysis.md`; `CASE-STUDY.md` | **Not fixed, on purpose.** Changing it would make these SOPs no longer held-out. Next step is written down | CANDIDATE — Shyam confirms |
| C11 | A saved eval recording went stale when the pipeline stopped making one model call | PLAN "4 follow-up"; `StaleRecordingError` in `harness.ts` | Re-recorded live once ($0.1817) | CANDIDATE — Shyam confirms |
| C12 | `process.loadEnvFile` never overrides a variable set to an empty string | `llm.ts:181` onwards (`readApiKey` comment); commit `fe789e9` | `readApiKey` deletes an empty variable first; 6 tests use fake keys | CANDIDATE — Shyam confirms |
| C13 | An existing test assumed every procedural module used default feature flags; a generated module turns the quiz off | PLAN "2 findings"; `src/engine/types/features.test.ts:140` | The test now covers hand-written modules only (`!m.id.startsWith('gen-')`) | CANDIDATE — Shyam confirms |
| C14 | `osha.gov` refused scripted fetches | PLAN "4 follow-up" | Fetched the same regulations from `ecfr.gov` and recorded the URL and date in each fixture | CANDIDATE — Shyam confirms |
| C15 | Gold notes still described entries dropped earlier | commit `94dbb19` | Fixed 3 notes; no scored field changed | CANDIDATE — Shyam confirms |

No `TODO` / `FIXME` / `HACK` comments exist in the code I searched (`grep -rnE "TODO|FIXME|HACK|XXX"` over `.ts .tsx .mjs .md .json`, excluding `node_modules`, `PLAN.md` and the out-of-scope module). The only hits are `licence.ts:16` (the key format `XXXX-XXXX-XXXX`) and `generator/fixtures/heldout/heldout.test.ts:85`, a test that asserts `GOLD-RULES.md` contains no TODO.

---

## 11. Weak spots an interviewer could find

Be blunt. "Sev" is my judgement.

| Sev | Area | Weak spot | Evidence |
|---|---|---|---|
| High | **Eval result** | The Generator **fails its own pass bar** on held-out SOPs: precision 48% (bar 90%). Only 3 held-out SOPs, all OSHA 1910, one sample each. The headline "100%" is the dev SOP, which does not count | `docs/generator/evals/2026-11-04.md`; `generator/README.md` "Known limits" |
| High | **"Valid" is not "safe"** | The `order` check holds a module to the IR, not to physical safety. An SOP written in an unsafe order passes. No expert has signed off any output | `generator/README.md` limits; `checks.ts` header |
| High | **Coverage of what can be generated** | One room only (LOTO). 7/13 steps compile on the dev SOP; held-out compile rates are lower (C: 2 of 12). Fire-type hazards cannot be expressed in a spec | `PLAN.md` Phase 2/4; `schema.ts` header |
| High | **Score integrity** | Attempts live in `localStorage`, editable by the trainee. The licence check is a checksum shipped in the browser; `makeLicenceKey` is exported from the same file. The code says this is deliberate ("not cryptographic"). Fine for a demo; not for certification. Whether `makeLicenceKey` reaches the production bundle: not checked | `licence.ts`; `attempts.ts`; `BriefingScreen.tsx:160` (`checkLicence(key)` with no endpoint) |
| Med | **LLM client robustness** | No retry/backoff, no spend cap, no rate-limit handling, one provider hop, 300 s timeout. One failed call aborts the CLI run | `llm.ts` |
| Med | **No tracing** | Langfuse planned, not done. You cannot see a bad run after the fact except in saved JSON | `PLAN.md` Phase 5 |
| Med | **Prompt injection untested** | SOP text is untrusted input to the model. Blast radius is small by design, but no test proves it | `extract.ts` `buildUserMessage` |
| Med | **Telugu/Hindi unreviewed** | Machine drafts in both the hand-made and generated modules | `README.md` "Languages"; `review.json` |
| Med | **No browser or visual tests** | No Playwright/Cypress/jsdom in `package.json`. The 3D scene and UI are covered only by pure-logic tests (camera sweeps, readability, etc.) | `package.json`; `vite.config.ts` `environment: 'node'` |
| Med | **Performance never measured** | The 60 fps and 4 GB laptop figures are a "target". Phase 0d is "not started". Build sizes are measured; frame rate is not | `PLAN.md` status table; `README.md` "Performance" |
| Med | **Docs drift** | `README.md` says "101 tests" (actual 810), says "AI features" are "deliberately not built", and says "no postprocessing" while `PostFX.tsx` and `n8ao` exist. Also says "no network requests at all", yet `studioAssets.ts:22` fetches a relative `studio/manifest.json` (failure is swallowed) | `README.md` "Tests", "Performance", "Deliberately not built"; `src/engine/scene/PostFX.tsx` |
| Med | **Review depth vs AI authorship** | 23 of 24 non-merge commits are co-authored by Claude, over 3 days. If you cannot explain a file, that is the risk. Section 14 is for this | `git log` |
| Low | **Naming leftovers** | `localStorage` prefix is `sciencelab.` (`storage.ts:9`); package name is `iti-loto-trainer` while the product is "GenSpatio". Why: NOT FOUND IN CODE — ask Shyam | `storage.ts`; `package.json` |
| Low | **Verb table tuned on one SOP** | Step placement uses a small verb table built against the dev SOP. Generalisation is unknown | `PLAN.md` "2 findings" Limits |
| Low | **Dev-only file-write endpoint** | `/__frame` in the dev server writes PNGs into `docs/shots`. Guarded by `apply: 'serve'` and a filename regex, so it is not in builds | `vite.config.ts:78–` |
| Low | **Replay command mutates a committed file** | `npx vite-node generator/eval/run.ts` rewrites today's table label; README says how to undo | `generator/README.md`; PLAN "5 findings" |
| Low | **Dependencies not audited** | I did not run `npm audit`. Status: UNKNOWN | n/a |
| Info | **Single points of failure** | One external model provider (OpenRouter); one maintainer's review; CI is the only gate. Branch protection / required checks: NOT FOUND IN CODE — ask Shyam | `llm.ts`; `.github/workflows/test.yml` |

---

## 12. True numbers

All measured on 2026-11-05 on commit `5bcd293`, Node 22.23.4, unless a row says "from docs".

| Metric | Value | Command |
|---|---|---|
| Tests | **810 passed, 0 failed**, 50 test files, 240 suites, ~8.4 s | `npx vitest run` |
| Tests by area | engine 427 · spec 90 · contract 49 · loto 38 · fire-response 31 · generator 175 (llm 18, compile 29, eval 42, extract 32, validate 37, fixtures 17) | `npx vitest run --reporter=json`, then group `testResults` by path |
| Typecheck | clean, exit 0 | `npm run typecheck` |
| Tracked files | 375 | `git ls-files \| wc -l` |
| Lines, TypeScript | 28,783 | `git ls-files '*.ts' \| xargs cat \| wc -l` |
| Lines, TSX | 10,965 | `git ls-files '*.tsx' \| xargs cat \| wc -l` |
| Lines, JSON | 8,180 | `git ls-files '*.json' \| grep -v package-lock \| xargs cat \| wc -l` |
| Lines, MJS | 1,155 | `git ls-files '*.mjs' \| xargs cat \| wc -l` |
| Lines, CSS | 1,843 | `git ls-files '*.css' \| xargs cat \| wc -l` |
| Lines, Markdown | 2,436 | `git ls-files '*.md' \| xargs cat \| wc -l` |
| Generator code | 6,322 lines of TS, of which 3,992 are non-test; 14 test files | `git ls-files 'generator/*.ts' \| xargs cat \| wc -l` |
| Engine runtime code | 16,034 lines (ts + tsx, non-test) under `src/engine` | `git ls-files 'src/engine/*.ts' 'src/engine/*.tsx' \| grep -v '\.test\.' \| xargs cat \| wc -l` |
| Dependencies | 10 runtime, 10 dev | `node -e 'const p=require("./package.json");console.log(Object.keys(p.dependencies).length,Object.keys(p.devDependencies).length)'` |
| Database tables | **0** | `git grep -liE "supabase\|prisma\|sqlite\|firebase\|postgres\|mongodb"` finds none |
| Server endpoints | **0** | same search; only `scripts/serve-dist.mjs` (local checker) matches a server pattern |
| Commits | 37 (24 non-merge, 13 merge) | `git rev-list --count HEAD`; `git rev-list --merges --count HEAD` |
| Authors (git names) | ShyamInCode 16 · Cortex 13 (all merges) · Claude 8 | `git shortlog -sn HEAD` |
| Commits with a Claude trailer | 23 of 24 non-merge | `git log --no-merges --grep='Co-Authored-By: Claude' --format=%h \| wc -l` |
| First / last commit | `53bdae1` on 2026-11-02 / `5bcd293` on 2026-11-04 | `git log --reverse --format='%h %ad' --date=short \| head -1`; `git log -1 --format='%h %ad' --date=short` |
| Commits per day | 3 (Nov 2) · 21 (Nov 3) · 13 (Nov 4) | `git log --format=%ad --date=short \| sort \| uniq -c` |
| Pull requests merged | 13 (#1–#13) | `git log --merges --format=%s` |
| Build sizes (this machine, one fresh build) | fire-response 5.30 MB · gen-osha-appa 5.19 MB · loto 5.15 MB (the build also produced the out-of-scope module). Budget: 40 MB per file | `npm run build` (prints `Deliverables:`) |
| Generated module outcome | 7 of 13 SOP steps compiled, 6 flagged; validation `valid`, 0 retries | `src/modules/gen-osha-appa/review.json` (`validation`, `summary`) |
| Eval, held-out total (from docs) | recall 92% (23/25) · precision 48% (23/48) · quote errors 0 of 82 · **FAIL** | `docs/generator/evals/2026-11-04.md` |
| Eval, dev SOP (from docs) | recall 100% (13/13) · precision 100% (13/13) · quote errors 0 of 22 | same file |
| Planted defects (from docs) | 5 of 5 caught; 3 repaired by model, 1 by code, 1 `needs_human` | same file |
| Frame rate / load time | **UNKNOWN. Never measured** | `PLAN.md` Phase 0d "not started" |

Totals for files, lines and tests include the out-of-scope construction module, which I did not analyse.

Not measured by me this session: model calls, cost (taken from docs), real FPS, security audit.

---

## 13. 25 likely questions, with short answers

**Walk-through**

1. **Walk me through a click on the isolator handle.**
   The `Hotspot` onClick calls `sessionStore.dispatchPoint`. That calls `applyAction` with the point id and `Date.now()`. The machine applies the point's effect, then accepts, blocks, or fires a rule. The store plays a sound and updates; React re-renders. (`Hotspot.tsx:109`, `sessionStore.ts`, `procedure.ts:403`)

2. **Walk me through the Generator end to end.**
   Extract (one call, then quote check) → Compile (code places steps, model writes text) → Validate (8 checks, scripted trainee) → Repair (model picks one of 5 operations, max 2) → write to `src/modules` or park in `generator/runs`. (`generator/README.md`; `cli.ts` `runCompile`)

3. **What happens if a module's config is broken?**
   `main.tsx` runs `validateModuleConfig` before render and shows a plain list of problems instead of a scene. A spec that fails Zod throws at import and shows the same screen. (`main.tsx`; `validate.ts:36`; PLAN 0a findings)

4. **How does a new module get into the build?**
   Create `src/modules/<id>/index.ts`. A Vite plugin scans the folder and generates `virtual:modules`. No registry to edit. (`vite.config.ts` `modulesPlugin`, `registry.ts`)

5. **What is the IR and why have it?**
   It is the SOP as flat structured data. The model only has to *read* in stage one. Every later stage is plain testable code. (`ir.ts` header)

**Why X, not Y**

6. **Why a hand-written reducer, not XState?**
   The code gives purity and replay as the reason (`procedure.ts` header). A reason beyond that is NOT FOUND IN CODE — ask Shyam.

7. **Why Zod?**
   One schema gives the TypeScript type, the runtime check, and the JSON Schema sent to the model (`z.toJSONSchema`). Decision D2. The reply is also re-validated with Zod, even though the provider promises the shape. (`llm.ts`; `schema.ts`)

8. **Why OpenRouter and not the Anthropic SDK?**
   No Anthropic credits (D5). All provider code is in `llm.ts`, so switching back is a one-file change. Cost: an extra hop and no built-in retry. (`PLAN.md` D5)

9. **Why a JSON spec plus a hydrator?**
   The engine's configs are full of functions, which a model cannot write. The spec uses a tiny condition language that `hydrateSpec` turns into the closures the engine expects. The engine did not change. (D1; `hydrate.ts`)

10. **Why one static HTML file with no backend?**
    Chrome will not load module scripts over `file://`, and the target is a lab PC with a USB stick and maybe no network. (`vite.config.ts` comment; `README.md`)

11. **You used Claude Code for most of the code. What did *you* do?**
    I wrote the rules (`CLAUDE.md`), the plan and decisions (`PLAN.md` D1–D5), and approved them. I hand-wrote the held-out answer keys and the pass bar before any model run (`8cf45be`). I review every change. Be ready to point to one decision you pushed back on: NOT FOUND IN CODE — ask Shyam.

12. **Why does the model choose from 5 operations instead of rewriting the spec?**
    A 1,100-line JSON spec handed back whole could change anything quietly. Operations can only restore things from the room, and each is logged in `review.json`. (`repair.ts` header)

**Scaling**

13. **How does the trainee app scale to thousands of users?**
    It is a static file, so any CDN or file host serves it. No server state. The limit is the user's device. A real 4 GB laptop test has not been run. (`README.md`; `PLAN.md` 0d)

14. **How does the Generator scale to long SOPs or many SOPs?**
    It is a sequential CLI, one extract call with a 16,000-token output cap and a 300 s timeout. A cut-off reply is detected and reported. Chunking long SOPs: NOT FOUND IN CODE. Cost is $0.08–$0.17 per SOP. (`llm.ts:34–35`; `extract.ts`)

15. **How would you make scores trustworthy?**
    Today they are not tamper-proof: `localStorage` plus a client-side licence check, by design (`licence.ts`). It would need a server that records attempts and verifies them from the action log. The machine already supports `replay(config, actions)` for that. (`procedure.ts:627`)

**What broke**

16. **What was the hardest bug?**
    Candidates from the repo: the Fire "pass while burning" gap (C4) and the "verify before isolate scores 100" gap (C5). Which one was hardest for you: NOT FOUND IN CODE — ask Shyam.

17. **The held-out eval failed. What does that mean?**
    Recall 92%, precision 48%, bar 90%. The model's step definition is wider than my gold's, so precision measures that gap as much as model error. Even the most forgiving reading reaches only 89.6%. I did not tune afterwards, because that would make the SOPs no longer held out. Next: one shared step definition, new held-out SOPs, non-OSHA text, expert review. (`error-analysis.md`; `CASE-STUDY.md`)

18. **How did you stop the model "fixing" things by deleting them?**
    In code, not in the prompt. `remove_rule` always throws `NeedsPerson`; any repair that removes a step ends `needs_human`; order is re-sorted by code. (`repair.ts:186`; `retry.ts`)

**Testing**

19. **How do you test code that calls an LLM?**
    Record real replies once, then replay them in tests. A test rebuilds the committed eval table from the recording and requires an exact match. CI has no key. (`harness.ts`; `committed.test.ts`; `test.yml`)

20. **What does the perfect trainee prove, and what does it not?**
    It proves the module is finishable and the marks add up, by honouring `enabledWhen` like the real UI. It does not prove the order is safe or the content is right. (`perfectRun.ts`; `checks.ts` header)

21. **How do you know the tests are not just rubber-stamping AI-written code?**
    Evidence of tests that must fail: 5 of 5 planted defects caught; "six deliberate catalog breakages were each caught" (0c); "a deliberately wrong condition is caught" (0a); the equivalence test compares the generated path to the hand config on 16 scenarios plus every wrong click. (`PLAN.md`; `plant.ts`)

**AI-specific**

22. **How do you stop the model inventing steps?**
    The prompt says "extractor, not author". Then code checks every `source_quote` is a substring of the SOP after narrow normalisation. 0 of 104 quotes were wrong across the four SOPs. (`extract.ts:33`; `quotes.ts:52`; `generator/README.md`)

23. **What about prompt injection in an SOP?**
    SOP text is untrusted and unfiltered. Output is schema-checked and treated as data, and no `innerHTML` use was found. But it is untested. Say that plainly. (`extract.ts`; grep)

24. **How do you control cost and latency?**
    Cost is read from the provider's response per call and printed by the CLI. There is no cap in code. A full 25-call eval took 267 s and $0.57. (`cli.ts`; `evals/2026-11-04.md`)

25. **How do you handle the provider rejecting your schema or returning junk?**
    Request uses `strict: true` plus `require_parameters`. Reply is parsed and fully re-validated. A bad reply is an error with a reason; in repair it counts as one try. In the live runs no schema keyword was rejected. (`llm.ts`; `retry.ts`; PLAN "1 findings")

---

## 14. Ownership drill

You will be asked to prove you own this code. Practise without notes.

### Explain these three from memory (2 minutes each, draw on paper)

1. **One click through the machine.** Hotspot → `dispatchPoint` → `applyAction` → accepted / blocked / rule fires → state → UI. Say what Learn vs Practice/Test change (`policyFor`), and why time is passed in.
   *Check yourself against:* `sessionStore.ts`, `procedure.ts:403`, `tick.ts:74`.
2. **The eight checks, and why the perfect trainee honours `enabledWhen`.** Name them: schema, references, catalog, quotes, order, reachability, perfect-run, wrong-clicks. Say which one only catches the "silent mistake" planted defect.
   *Check yourself against:* `checks.ts` header; `perfectRun.ts` header; PLAN "0b findings".
3. **Why the held-out run failed and what you would do next.** Give 92% / 48%, name the cause (prompt vs gold step definition), say why you did not tune.
   *Check yourself against:* `error-analysis.md`; `CASE-STUDY.md`; `GOLD-RULES.md` §3 vs `EXTRACT_SYSTEM`.

### One small change by hand (15 minutes, no AI)

**Goal:** make the quote check ignore invisible soft hyphens, which PDF and HTML conversion often insert inside words. Today `Lock­out` in an SOP would not match a model quote `Lockout`.

**I checked in Node that Unicode normalisation (NFKC) does not remove U+00AD**, so the current code will not handle it.

**File:** `generator/extract/quotes.ts`, function `normalizeForQuote` (around line 22).

**Change:** add one `.replace(/­/g, '')` to the chain, **before** the whitespace line. That is one line.

**Test to add:** in `generator/extract/quotes.test.ts`, one new `it(...)`. Build an SOP string containing `'Lock­out the device.'`, make an IR whose step quote is `'Lockout the device.'` (the file's `irWith` helper does this), and expect `checkQuotes(...)` to return `[]`. Copy the style of the existing tests.

**Commands:**

```bash
npx vitest run generator/extract/quotes.test.ts
```

```bash
npx vitest run
```

```bash
npm run typecheck
```

**Expected:** the new test fails before your edit and passes after. Full suite goes from 810 to **811** passing. Typecheck stays clean. The saved-reply replay tests should be unaffected (they would only change if a saved SOP contained a soft hyphen).

**Then answer out loud:** why is this normalisation allowed, when the file says case and wording are *not* normalised? (Answer is in the `quotes.ts` header comment: only changes that do not change meaning.)

---

## 15. Questions only you can answer (collected "NOT FOUND IN CODE")

1. Who wrote the engine, LOTO and Fire modules, and when? The first commit contains all of it (`53bdae1`).
2. Where did the two `.hdr` sky maps come from, and under what licence?
3. Why zustand, React, three.js, and a hand-written reducer rather than XState? Any alternative you actually compared?
4. Why `sciencelab.` as the storage prefix and `iti-loto-trainer` as the package name?
5. Which bug or decision was hardest for you? Which Claude Code output did you reject or change?
6. Are there real users, pilots, institutes or deployments? (README names ITIs and polytechnics as the audience; no usage evidence is in the repo.)
7. Is branch protection or a required CI check set on GitHub? (Not visible from the code.)
8. Will the marketing site embed a build of this? (`AUDIT.md` says it iframes a copy; that repo is out of scope.)
9. Do you plan to run Phase 0d (real FPS on the 4 GB laptop)? Until then, say "target", not "achieved".
10. Who else co-owns this repo and which parts are theirs?
