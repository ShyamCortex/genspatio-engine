# GenSpatio Generator — Plan

Target: about 47 focused hours, done by **12 Nov 2026**. Based on `docs/generator/AUDIT.md`
(read it first). Rules live in `/CLAUDE.md`.

## Status

| Phase | Status | Branch | Commit | Notes |
|---|---|---|---|---|
| S Setup | **done 2 Nov** | `main` | `53bdae1`, `0924ad6` | CI green: typecheck + 533/533 tests on Node 22 |
| 0a Contract | **done 3 Nov** | `phase-0a-contract` | `7084d29` | 596/596 tests (was 533); typecheck clean; browser proof done. See "0a findings" |
| 0b Headless runner | **done 3 Nov** | `phase-0b-runner` | `195d0d9` | 606/606 tests (was 596); typecheck clean; GitHub Actions green on Node 22 (run 41508638547, 606/606). See "0b findings" |
| 0c Catalogs | **done 3 Nov** | `phase-0c-catalogs` | merged as PR #4 (`9291b1f`) | 622/622 tests (was 608); typecheck clean. See "0c findings" |
| 0d Real numbers | not started | — | — | your measurements |
| 1 Extract | **done 3 Nov** | `phase-1-extract` | merged as PR #5 (`7838c79`) | 681/681 tests (was 622); typecheck clean; CI green on `main`; live OSHA run OK (all quotes found, 12/13 steps vs DRAFT gold, $0.0476); gold + threshold still need owner review. See "D5" and "1 findings" |
| 2 Compile | **done 3 Nov** | `phase-2-compile` | merged as PR #6 (`c3600ff`) | 723/723 tests (was 681); typecheck clean; CI green (PR and `main`); live OSHA compile OK ($0.0667, 4 calls), module `gen-osha-appa` plays end to end: 7 of 13 steps compiled, 6 flagged for a human. `@types/node` added, `node-shim.d.ts` removed. See "2 findings" |
| 3 Validate + retry | **done 3 Nov** | `phase-3-validate` | merged as PR #8 (`65f7382`) | 745/745 tests (was 723); typecheck clean; seven checks incl. the 0b perfect trainee; live demo: planted unreachable step repaired on the first retry ($0.009014, 1 call), back to exactly the committed spec. Validation does NOT catch a physically unsafe order (verify before isolate passes). See "3 findings" |
| 4 Evals | **Part A done 3 Nov (order-repair policy added 3 Nov); Part B done 4 Nov: golds final, one live run on A, B, C. Held-out FAILS the pass bar (precision 48% pooled; recall 92% pooled, C 71%).** See "4 Part B results" | `phase-4-evals` (Part A), then `claude/zealous-heisenberg-5k4bdv` (policy + held-out files) | PR #9 merged; follow-up see PR | 804/804 tests (was 778); typecheck clean. Order is fixed by code, never the model; any repair that removes a compiled step ends `needs_human`; key loader works with no `.env`. Held-out A, B, C fetched into `generator/fixtures/heldout/` with empty DRAFT golds and a `GOLD-RULES.md` with a TODO for the quote-span rule. No model run on them. Table re-recorded live once. See "4 findings (Part A)" and "4 follow-up" |
| 5 Review + polish | **partly done 4 Nov: docs only.** `generator/README.md` and `docs/generator/CASE-STUDY.md` written. **Not done:** Langfuse tracing, expert review page, `DEMO.md`. See "5 findings" | `claude/adoring-dijkstra-pnhiow` (from `main` at `d2db87b`) | see PR | 810/810 tests before and after (no code changed); typecheck clean. No prompt, scorer, threshold, verb table or gold file touched. "A stranger understands it" was **not** tested on a stranger |

---

## What the audit changed

1. **The engine is Vite, not Next.js**, and lives in `ITI/`. All Generator work happens here.
   `genspatio/` (the marketing site) is not touched.
2. **Module configs are code, not JSON** (closures for every condition/effect, React components
   for renderers). So `module.json` needs a **declarative spec plus a hydrator**. See D1.
3. **The FSM is already headless** and tested in Node. Phase 0b shrinks to "a *generic*
   perfect-trainee runner + CI", not "make the FSM headless".
4. **Repo has zero commits.** A setup step comes first.
5. **Renderers are bound to LOTO world keys.** The asset catalog must record those bindings, and
   the thin slice reuses LOTO's room, renderers, stations and colliders unchanged.

## Key decisions

Approved by Shyam on 2 Nov: D1, with Fire hazard-rate formulas out of scope. Villa stays in
place, unmodified, tests kept green, and excluded from the Generator. SDK names (`output_config.format`,
`zodOutputFormat`, `client.messages.parse`) were checked by Shyam against platform.claude.com
on 2 Nov. Re-check them in Phase 1 anyway.

Remote: https://github.com/ShyamCortex/genspatio-engine (private).

**D1 — `ModuleSpec` (JSON) + `hydrateSpec()`, not "JSON = ModuleConfig".**
A `ModuleSpec` is plain JSON: ids, scene objects (renderer keys only), points, steps, rules,
quiz, scoring, plus a **tiny condition/effect language** in place of closures:
- `Cond` = `{flag:k}` · `{not:C}` · `{all:[C]}` · `{any:[C]}` · `{eq:[k, v]}` ·
  `{cmp:[k, '<'|'<='|'>'|'>=', n]}` · `{pointIn:[ids]}` · `{matchesOtherStep:true}`
- `Effect` = a literal world patch `{key: value}` (all LOTO effects are already literal patches)
- Renderers by name, from a **renderer library** (`lotoRenderers`) the spec cannot extend.

`hydrateSpec(spec, library)` parses with Zod (clear error on failure), compiles `Cond`/`Effect`
into the closures the engine already expects, and returns a normal `ModuleConfig`. **The engine
core is not changed.** A generated module is a folder `src/modules/gen-<id>/` whose `index.ts` is
`export default hydrateSpec(spec, lotoRenderers)`. The existing build discovers it automatically.
*Trade-off:* the DSL can express LOTO fully but not Fire's hazard `rate` functions without
adding arithmetic. We cover LOTO-class procedures now and leave hazard specs for later. Fire stays
hand-written TS and is validated structurally.

**D2 — One Zod source, two entry points.** `src/spec/schema.ts` defines the sub-schemas once.
`ModuleSpecSchema` (JSON, canonical, `schemaVersion: 1`) is used by Generator, Validator and
hydrator. `validateModuleConfig(config)` checks the data fields + referential integrity of any
`ModuleConfig` (including hand-written LOTO/Fire) at load. JSON Schema comes from
`z.toJSONSchema(ModuleSpecSchema)`.

**D3 — Generator runs under `vite-node`/Vitest**, so it imports the real engine code through the
same aliases (`@engine`, `@modules`, `@assets`) with no second build setup.

**D4 — te/hi locale text is generated** by the LLM in Compile and marked `draft` for expert review,
because the contract tests require en/te/hi parity. (The alternative, relaxing parity for
generated modules, is weaker for the demo.)

**D5 — OpenRouter replaces the Anthropic SDK (decided 3 Nov, before Phase 1 code).**
There are no Anthropic API credits, so the Generator calls OpenRouter
(`https://openrouter.ai/api/v1/chat/completions`) with Node's built-in `fetch`. No SDK and no
new package. The model is OpenRouter's `anthropic/claude-sonnet-5.5`; `GET /api/v1/models`
(3 Nov) lists `structured_outputs` and `response_format` in its `supported_parameters`. Structured
output is `response_format: {type: "json_schema", json_schema: {name, strict: true, schema}}` with
the schema from `z.toJSONSchema()`, plus `provider: {require_parameters: true}` so a backend that
would ignore the schema is not used. All provider code is in **one file, `generator/llm.ts`**,
behind one function type `LlmFn`; the extractor never sees a URL, header or key. Provider limits on
JSON Schema are handled in that file only, and every reply is validated with the full Zod schema
anyway. Key: `OPENROUTER_API_KEY`, taken from the process environment first; `.env` (git-ignored) is read with `process.loadEnvFile` only if the variable is unset and the file exists (a cloud session has no `.env`).
*Trade-off:* OpenRouter adds a hop and its own routing and billing; in return there is no SDK
dependency and swapping provider later is a one-file change. The `claude-api` skill's SDK names
(`messages.parse`, `zodOutputFormat`) were checked on 3 Nov and are **not used**; the check showed
the Anthropic SDK 1.4.0 does accept Zod 4, so the SDK remains an option if credits appear.

---

## Phases

Hours are my estimates for focused work with Claude Code, not guarantees.

### S — Setup (≈1.5 h)
- Add `.env`, `.env.*` to `.gitignore`. First commit on `main` of the current tree (excluding
  `dist/`, `node_modules/`). Then branch per phase.
- `.github/workflows/test.yml`: Node 22, `npm ci`, `npx vitest run`, `npm run typecheck`.
- Decide villa: leave as is (recommended; it's tested and isolated) or move out.
- **Files:** `.gitignore`, `.github/workflows/test.yml`, `docs/generator/PLAN.md`.
- **Done when:** `main` has one commit. CI is green on GitHub (needs a remote; you create it).
- **Risk:** `typecheck` may fail today (UNKNOWN). If it does, CI runs tests only and we log it.

### 0a — Contract (≈6 h)
- `npm i zod@^4` in `ITI/`.
- `src/spec/schema.ts` (Zod v4: `ModuleSpecSchema`, `CondSchema`, `EffectSchema`,
  `schemaVersion`), `src/spec/hydrate.ts` (spec → `ModuleConfig`), `src/spec/validate.ts`
  (`validateModuleConfig`: Zod on data fields + every id reference resolves + `validateFeatures`).
- `src/spec/loto.spec.json`: LOTO's procedure written as a spec. **Equivalence test:** every
  scenario in `modules/loto/config/procedure.test.ts` replayed through the hydrated spec gives
  identical `ProcedureState`s to the hand-written config.
- Load-time check: `src/main.tsx` calls `validateModuleConfig` before render. On failure it shows
  a plain error screen listing the issues (smallest possible change; no new engine systems).
- `scripts/emit-json-schema.ts` → `docs/generator/module-spec.schema.json`.
- **Files:** `package.json`, `src/spec/*`, `src/main.tsx`, new tests in `src/spec/*.test.ts`.
- **Done when:** LOTO and Fire both pass `validateModuleConfig`. LOTO-as-spec is equivalent. A
  deliberately broken spec (unknown point id) shows a clear error in the browser, not a blank or
  wrong scene.
- **Risks:** Zod v4 API differences from v3 (check docs, don't guess). Equivalence on `events`
  needs functions to produce identical patches; key order in patches doesn't matter.

**0a findings (3 Nov).**
- zod 4.6.7 installed. v4 API taken from zod.dev (getters for recursion, `z.strictObject`/
  `z.looseObject`, `z.function` is not a schema so closures are checked with `z.custom`).
- Actual signature: `hydrateSpec(spec, renderers, { locales, presentation? })`. Locales and
  *presentation* (HDRI, environment, ambient, audio, tour) are not in the spec. They are passed
  in, borrowed from the room the spec reuses. Phase 2's `index.ts` must pass LOTO's.
- Two failure paths. (1) Dangling ids (point, object, rule, renderer, locale key) are caught by
  `validateModuleConfig` at load. Only that module shows the error screen. (2) A spec that
  fails Zod, or whose `Cond`/`Effect` touches a world key not in `initialWorld`, throws
  `SpecError` during import. **In dev that error screen replaces every module**, because all
  modules are imported together. Phase 3 must never write such a spec.
- Equivalence covers all 16 LOTO scenarios plus every single wrong click at every point of the
  correct run (21 × 16 runs), in enforce and learn. A deliberately wrong condition is caught.
- Build sizes on this machine after 0a (zod now in every bundle): loto 5.15 MB, fire-response
  5.30 MB, villa 5.89 MB. No before/after delta was measured.

### 0b — Headless runner (≈3 h)
- `src/spec/perfectRun.ts`: generic "perfect trainee". Walks `currentStep`/expected action, clicks
  `pointId`, and for `continuous` actions feeds `tick` with `engaged:true` / `sweepDelta` until
  done. Advances ticks between clicks (fixed dt), with a cap. Returns final state + score.
- Tests: perfect run passes with 0 violations and full procedure marks for LOTO, LOTO-spec, Fire.
- **Files:** `src/spec/perfectRun.ts`, `src/spec/perfectRun.test.ts`, CI already runs it.
- **Done when:** passes locally and in GitHub Actions.
- **Risk:** Fire's perfect run depends on time (the fire must be out before *confirm* for a
  *meaningful* pass). The generic runner may "pass" Fire too early or fail from fire growth. If
  so, add a module-supplied `waitUntil` hint for the runner, never engine changes. Record what you
  find. It is a genuine finding about the Fire config.

**0b findings (3 Nov).**
- Actual signature: `perfectRun(config, { policy?, dtMs = 250, sweepsPerSecond = 1,
  capMs = 600000 })` returns `{ state, score, dispatched, elapsedMs, stuck? }`. `score` is
  `scoreAttempt(config, state, null)`, so it covers the procedure only (quiz counted as not taken).
- **Fire passes generically. No `waitUntil` hint was needed, and no engine or Fire code changed.**
  The reason is that the runner honours `enabledWhen`, as the hotspot layer does
  (`Hotspot.tsx`). The machine itself (`applyAction`) never checks it. When the next point is
  not usable, the runner (1) tries each station's `arrivalPointId` and keeps one that makes the
  point usable without moving the procedure or adding a violation, else (2) ticks one frame
  with no input. In Fire, (1) is the walk to the rack before `pickCo2`. (2) is the wait
  for `fireOut` before `confirmOut`.
- **The risk was real, and it lives in the gate, not the steps.** Fire's `a-confirm` action has
  no condition on the fire being out. Only `confirmOut.enabledWhen` has one. With `enabledWhen`
  stripped and a fast sweep (20 arcs/s), the run "passes" with 0 violations and the fire still
  burning (tested). The cylinder pickups also work from the bench. So a Phase 3 validator must
  run this runner (which honours the gates), not a plain click replay.
- At the defaults, Fire finishes in 7.5 s of simulated time. The fire goes out during the 3 s
  sweep, so the wait is only exercised by the fast-sweep test.
- The runner derives exactly LOTO's hand-written 20-click correct run. LOTO-from-spec ends in a
  state deep-equal to hand-written LOTO.
- Limits: it clicks the primary `pointId` only, never `altPointIds` (Fire's water/foam are alts).
  A walk dispatches only the target station's arrival, as `navStore` does. Visibility is
  ignored, because arrival points are `visibleWhen: never` yet are expected actions.

### 0c — Catalogs (≈3 h)
- `src/spec/catalog/assets.json`: one entry per renderer key (`id`, `name`, `tags`,
  `affordances`, **`worldKeys`** read by the renderer, `module`, typical `points` it hosts with
  kind + offset). Built by reading the renderer source, not invented.
- `src/spec/catalog/interactions.json`: point kinds, tool `useMode`s, continuous modes + params.
- `src/spec/catalog/consequences.json`: `consequence` × `severity`, `trigger` types, what each
  shows on screen.
- Test: every renderer key, point kind, consequence and trigger used by LOTO and Fire appears in a
  catalog. Every catalog entry is used by something (no fictional entries).
- **Done when:** that test passes.

**0c findings (3 Nov).**
- 24 asset entries (LOTO 16, Fire 8). Ids are `module/renderer` because `panel` is a renderer key
  in both modules and they are different components. Each entry also lists the objects that use
  it and the points those objects host, copied from the loaded configs.
- `worldKeys` were read from the renderer source: the renderer's own function plus any helper it
  draws as a JSX tag (LOTO's ammeter inside `panel`, Fire's flames and smoke inside `panel`).
  Every read goes through `W.*`; no renderer uses a literal key. So **LOTO's and Fire's key names
  are the contract**: a generated module that reuses a renderer must seed those exact keys.
- LOTO's four carriable parts (hasp, padlock, dangerTag, tester) are not drawn while
  `carrying` holds their id, and the first three also vanish once fitted. They read
  `carrying` as well as their own flag.
- **Fire's `extinguisher` renderer takes its agent from the object id** (`extWater`, `extFoam`,
  `extCo2`, `extPowder`); any other id draws water. A generated object using it must use one of
  those ids.
- **A point's `kind` and a tool's `useMode` are labels.** No code under `src/` reads either
  (only the types and the Zod schema mention them). Behaviour comes from a point's `effect`,
  `enabledWhen`, `visibleWhen` and the procedure. For Phase 2: "map step verbs to points by
  affordance" can use kinds as a vocabulary, but the engine will not enforce it.
- `useMode` values `instant`, `aim` and `probe` are declared and unused; whether the UI
  supports `probe` is UNKNOWN. They sit under `declaredNotUsed`, so "every entry is used" still
  holds for the rest.
- `ViolationRule.consequence` is optional and defaults to `warning`. Fire's `out-of-order` and
  `no-alarm-first` rely on that. The five pairs in use are arcFlash+fail, alarm+fail, alarm+warn,
  warning+warn, warning+deduct.
- The test (`src/spec/catalog/catalog.test.ts`, 14 tests) compares the catalogs with the real
  configs both ways, and uses `Record<...>` tables so the compiler lists the engine's own unions.
  Six deliberate catalog breakages were each caught.
- Limits: `name`, `tags` and `notes` are hand-written. The test checks that each `worldKey`
  exists in `initialWorld`, but not that the renderer still reads it, so a renderer that starts
  reading a new key would not be caught. Environment props, ambient elements and audio are not
  catalogued.

### 0d — Real numbers (≈1 h of your time, 0.5 h mine)
- I write `docs/generator/MEASURE.md`: `npm run build`, record the `Deliverables:` sizes, open
  `dist/loto/index.html` on the 4 GB laptop, read fps from Chrome's FPS meter / Performance panel
  for 60 s in each mode at the auto tier, record device, GPU, browser, tier and resolution.
- **Done when:** you fill in the dated table in `MEASURE.md`. Until then the README's 60 fps /
  40 MB figures stay labelled "target".

### 1 — Extract (≈6 h)
- `generator/extract/ir.ts`: `ProcedureIR` Zod schema, **flat**: `steps[]`, `hazards[]`, `ppe[]`,
  `tools[]`, `checks[]`, each with `id`, cross-refs by id, and `source_quote` on every step.
  No recursion, no min/max/length constraints in the LLM schema (enforced in code instead).
- `generator/extract/extract.ts`: one model call with structured output from the Zod schema,
  model `anthropic/claude-sonnet-5.5` via OpenRouter (see **D5**; this replaced the planned
  Anthropic SDK `messages.parse()`). The provider is `generator/llm.ts`, behind `LlmFn`.
- `generator/extract/quotes.ts`: every `source_quote` must appear in the SOP (whitespace- and
  quote-normalised). Missing ones are listed as errors.
- `generator/fixtures/osha-1910-147-appA.txt` (the public-domain text) + hand-written
  `gold/osha-appA.ir.json`. `generator/eval/compareIR.ts` (step recall/precision by matching).
- CLI: `npx vite-node generator/cli.ts extract <sop.txt>`.
- **Done when:** OSHA SOP → IR with every quote found and step match vs gold ≥ an agreed
  threshold (we set it after seeing the first run, and write it down).
- **Risks:** the provider may reject some JSON Schema keywords (handled in `llm.ts` only). Cost
  per call is unknown until measured. The gold IR is a draft until the owner reviews it.

**1 findings (3 Nov).**
- **Live run (the only one):** OSHA 1910.147 App. A through OpenRouter, `anthropic/claude-sonnet-5.5`
  (served by the same id), prompt `extract-v1`. 4,192 tokens in, 3,920 out, **$0.047584** (cost as
  reported by OpenRouter; the response included it). Finish reason `stop`. The structured-output
  request was accepted as sent: no schema keyword had to be removed. It took one attempt.
- **Result:** valid against the full Zod schema, **all quotes found in the SOP**, 13 steps (8
  lockout, 5 restore), 2 hazards, 0 PPE, 1 tool, 5 checks. It invented no PPE.
- **Score against the DRAFT gold (provisional, gold not reviewed): recall 12/13, precision 12/13,
  order 100%.** The single miss is a scorer artefact, not a wrong extraction: for the stored-energy
  step the gold quotes the whole sentence including the long parenthetical, the model quoted only
  its tail ("must be dissipated or restrained by…"), and the two overlap by less than 0.5.
  Jaccard is hurt by unequal quote lengths. Options for the owner: shorten the gold quote, or
  switch the scorer to overlap / the shorter quote. Not changed after seeing the result, on purpose.
- **Other differences from the draft gold:** the model made `refer` (not `identify`) the verb of
  step 2 and `ensure` (not `verify`) the verb of step 7; it listed only the lock as a tool
  (gold: 3). Hazard and check counts match the gold (2 and 5). Tools, and which ids each step
  links to, are not scored and were not compared.
- **Threshold: NOT set yet.** Proposal for the owner: once the gold is marked `REVIEWED`, require
  step recall and precision >= 0.90 and 0 quote errors on OSHA. Write the agreed number here.
- **Offline tests:** 53 new tests (schema, quotes, provider request/response/error/redaction,
  extractor with a stand-in model, scorer, gold integrity) plus 6 that replay the saved live reply
  (`generator/fixtures/replies/osha-appA.sonnet-5.5.run.json`) with no network. CI never calls the
  API and needs no key. 681/681 pass (was 622); typecheck clean.
- **Not tracked on purpose:** `generator/runs/` is git-ignored (it may hold SOP text and model output);
  the one run CI replays is the pinned copy under `fixtures/replies/`.
- **Gaps:** one run is one sample; model replies vary, so a second run could differ. Cost for other
  SOPs is unknown. `@types/node` is not installed, so `generator/node-shim.d.ts` types the few Node
  calls used (delete it if `@types/node` is added). The extractor has no retry (Phase 3).
  *(Done in Phase 2: `@types/node` is installed and the shim is gone.)*

### 2 — Compile (≈8 h) → **first demo**
- `generator/compile/compile.ts`: IR → `ModuleSpec`. Plain code does structure: one step per IR
  step, reuse LOTO's room (objects, stations, colliders, environment) verbatim, map step verbs to
  existing points by catalog affordances.
- LLM only for: `search_assets` (strict tool use over `assets.json`) when code can't pick, and
  feedback/explanation text + te/hi translations (marked draft).
- Anything unsatisfiable → `flagForManualAuthoring` entries in a `review.json`, never invented.
- Output: `src/modules/gen-osha-appa/{spec.json,index.ts,locales/*.json}` (ids must match
  `^[a-z0-9-]+$`, per `contract.test.ts`).
- **Done when:** `npm run dev`, `?module=gen-osha-appa` plays in the browser end to end, and the
  contract tests + perfect run pass for it.
- **Risk:** contract tests (camera sweep, readability) apply to every module. Reusing LOTO's
  layout unchanged is what keeps them green.

**2 findings (3 Nov).**
- **What was built.** `generator/compile/` turns the Phase 1 IR into `src/modules/gen-osha-appa/`
  (`spec.json`, `index.ts`, `locales/{en,te,hi}.json`, `review.json`). `moves.ts` cuts eight "moves"
  out of `loto.spec.json` by step and action id (notifyStart, stop, isolate, lock, tag, verify,
  unlock, notifyEnd) and holds the verb patterns. `plan.ts` places steps and flags the rest.
  `spec.ts` assembles the spec. `text.ts` holds the three model calls. `compile.ts` is the
  orchestrator and `emit.ts` writes the folder. `src/spec/lotoRoom.ts` is the runtime half: how any
  generated spec borrows LOTO's room. CLI: `npx vite-node generator/cli.ts compile <ir.json> <id>`.
- **Live run (the only one):** the saved OSHA IR through the same model, prompt `compile-v1`. Four
  calls (search_assets, write_text, translate te, translate hi), **$0.066698** in all as reported by
  OpenRouter, every call `stop`, first attempt, no schema keyword rejected (the `enum` of asset ids
  was accepted). Saved as `generator/fixtures/replies/osha-appA.sonnet-5.5.compile.json`.
- **Result: 7 of 13 steps compile, 6 are flagged.** Placed by rule: 1 notify, 3 shut down, 4
  de-activate, 5 lock out, 7 verify isolation, 12 remove locks and re-energize, 13 notify done.
  Flagged, each with its quote in `review.json`: 2 refer to the company procedure (reading, not
  doing); 6 dissipate stored energy (nothing in the room holds energy; the model suggested the motor
  and load, which no move may claim); 8 return controls to neutral and 11 verify controls in neutral
  (the model suggested the push-button station, whose only move step 3 already uses); 9 check the
  area for nonessential items (no asset); 10 check employees are positioned (the model suggested the
  co-worker, whose only move step 13 already uses). **Honest reading: the module covers the SOP's
  lockout and restore core, not its checks and its knowledge steps.** A module with those needs new
  assets, which is a different job.
- **The model changed nothing about which steps compile in this run.** Rules placed all 7. Its
  suggestions only enrich the flags. The path where a suggestion does claim a step (only the four
  single-click moves may be claimed this way, never lock, tag, test or unlock) is covered by tests
  with a stand-in model, not by a live example.
- **Never invented.** Every object, point, action, effect and rule is the room's own (a test compares
  them with `loto.spec.json`). The room's two step-entry rules and `restart-while-locked` are dropped
  because their step or point is not in the module (listed in `review.json`); `live-work` keeps only
  the panel terminals, since the contactor point is not here. All 14 LOTO world keys are seeded.
- **Text.** The model wrote only the module title and subtitle and a title, instruction and hint per
  step, from the SOP's quote and the room's real click labels, and the Telugu and Hindi for those
  keys. Point, action, rule and station text is LOTO's own, with LOTO's own Telugu and Hindi, copied.
  Generated te/hi are marked `draft` in `review.json`; no speaker has read them. The module's step
  numbers (1..7) are its own, not the SOP's (SOP step 12 is module step 6).
- **Judgement calls, all written in `review.json`:** lock uses hasp then padlock because that is how
  the room fits a lock; verify uses the tester sequence, not trying START, because the room
  penalises START while locked; marks are 100 shared equally (the SOP gives no weights); no quiz.
- **One existing test was changed.** `features.test.ts` required every procedural module in the
  build to use the all-on feature defaults. A generated module turns the quiz off, so that test now
  covers hand-written modules only (`!id.startsWith('gen-')`). Alternative not taken: have the model
  write quiz questions, which is more invention to review.
- **Proof.** `generator/compile/compile.test.ts` (26 tests, stand-in model) and `replay.test.ts` (3
  tests): the saved answers recompile to exactly the committed folder, and the test fails if a
  prompt or the planning code changes without a re-record. The contract tests now also run on
  `gen-osha-appa` (13 more). A headless perfect trainee passes it with no violation. In the browser
  (dev server, Practice mode): played to "Result, 7/7 steps done, nothing went wrong"; a wrong click
  gave "Electric shock" (the room's rule); Telugu renders. Production build:
  `dist/gen-osha-appa/index.html` 5.19 MB on this machine (a size, not a performance number).
- **Limits.** The verb table is small and tuned on one SOP; a different SOP may be wrongly placed
  (a false match) or flagged (a miss). Phase 3 checks the result by running it; Phase 4 measures
  the rate. Step order is the SOP's, not checked against what the room physically allows, so an SOP
  that locks before isolating would produce a module the perfect trainee cannot finish (Phase 3
  catches that). One model run is one sample. The OSHA gold IR is still DRAFT, so no score from it
  is final. The dev-time `glBlitFramebuffer` warnings in the browser pane also appear on plain LOTO.

### 3 — Validate + retry (≈6 h) — never cut
- `generator/validate/`: Zod parse, graph checks (every step reachable, success reachable,
  every `action` rule's point exists, each wrong action has a consequence or is inert by design,
  every renderer/asset in catalog, every quote found), headless perfect run (0b).
- Errors (as structured text) go back to the LLM for up to 2 retries, then `needs_human`.
- Planted-error tests: missing point, unreachable step, rule referencing nothing.
- **Done when:** a planted error is caught and fixed by retry, or flagged after 2 tries.

**3 findings (3 Nov).**
- **What was built.** `generator/validate/`: `checks.ts` (`validateModule`, seven checks, pure),
  `repair.ts` (the five repair operations and `applyRepair`), `retry.ts` (`validateWithRetry`: at
  most 2 model calls, then `needs_human`), `plant.ts` (four planted errors). `src/spec/perfectRun.ts`
  gained one optional hook, `onClick(state, pointId, at)`, called before each expected click; the
  run itself is unchanged. `text.ts` now exports `ask` so the repair call is validated the same way
  as Compile's. CLI: `compile` now validates before writing, and `validate <module-id> <sop.txt>
  [--plant <kind>]` checks an existing folder (no key needed unless it must repair).
- **The seven checks.** schema (Zod; if it fails nothing else runs and nothing is retried),
  references (specIssues, then hydration in LOTO's room and `validateModuleConfig`, en/te/hi parity,
  a step-entry rule no step names), catalog (renderers, point kinds, review assets), quotes (every
  review step's quote is in the SOP; every module step is in review.json), reachability (static
  fixpoint: can each action's point ever be usable; names the world key when not), perfect-run (the
  0b runner, which honours `enabledWhen`: must pass, 0 violations, full marks) and wrong-clicks (at
  every moment of that run, every other usable point is clicked on a copy of the state: a rule must
  fire, or nothing may change).
- **The model repairs by choosing operations, never by rewriting the spec.** `restore_point`,
  `restore_action` (only an action of the move review.json says the step came from), `remove_rule_ref`,
  `remove_rule`, `flag_step`. Everything an operation adds is copied from the room with the room's
  en/te/hi text. A refused operation changes nothing and its reason is sent back on the next try.
  Every operation, applied or refused, is written to `review.json` under `validation.repairs`.
- **Status lands in review.json.** `validation: {status: valid | repaired | needs_human, retries,
  checks, perfectRun, repairs, remainingIssues}`. The committed `gen-osha-appa/review.json` gained
  this block (status `valid`, 0 retries); nothing else in the folder changed. Compile's replay test
  now runs Compile + Validate and still matches the folder byte for byte. A `needs_human` module is
  written under `generator/runs/`, never `src/modules/` (0a: a spec that throws at import replaces
  every module in dev).
- **The six steps Compile flagged are not errors.** They are not in the module, so validation never
  sees them and no retry tries to add them back.
- **Planted errors (tests, stand-in model):** missing point (isolator handle) → references, fixed
  by `restore_point`; unreachable step (lock step without "pick up the hasp") → reachability and
  perfect-run, fixed by `restore_action`; dangling rule (verify step names dropped `no-lock-work`) →
  references, fixed by `remove_rule_ref`. Each comes back to exactly the committed spec and locales.
  silent mistake (`out-of-order` removed) → only wrong-clicks catches it (the perfect trainee never
  makes the mistake); no operation can restore a rule, so it ends `needs_human`. Wrong answers twice
  (an invented point, an action from another move) → `needs_human` after exactly 2 calls, refusals fed
  back. An unusable reply counts as a try. No false alarms on the committed module or on LOTO itself.
- **Live demo (the only one):** `validate gen-osha-appa <OSHA sop> --plant unreachable-step`,
  prompt `repair-v1`, `anthropic/claude-sonnet-5.5` via OpenRouter (served by the same id). One call:
  3,912 tokens in, 119 out, **$0.009014** as reported by OpenRouter, finish `stop`. The model answered
  `restore_action s5 a-hasp-pick`, the module validated on the first retry, and the repaired spec is
  identical to the committed one. Saved as `generator/fixtures/replies/osha-appA.sonnet-5.5.repair.json`
  and replayed offline by `validate/replay.test.ts`. The other plants were not run live.
- **Gap found (checked, not assumed): validation does not judge physical order.** With the verify
  step moved before the isolate step, all seven checks pass and the perfect trainee scores 100/100,
  because nothing in the room gates testing on the isolator being open. Validation proves a module is
  playable and consistent, not that its order is safe. That is a good planted defect for Phase 4
  ("contradictory order"); catching it needs an order rule (e.g. keep the room's own step order),
  which is a design decision for the owner, not added here.
- **Other limits.** `remove_rule` is allowed, so a model could delete a safety rule; the prompt
  forbids it and review.json records it, but code does not stop it. Reachability over-approximates
  (it ignores which values occur together), so "never" is a proof but "maybe" is not; the perfect run
  covers the rest. Wrong clicks are probed under Practice/Test rules only. The plants name
  gen-osha-appa's step ids. The `compile` CLI path with validation and `validate`'s write-back after
  a repair were not run live (the first is covered offline by the replay test). One live sample.

### 4 — Evals (≈7 h) — never cut
- `generator/eval/sops/`: 2 gold (OSHA Appendix A, LOTO-as-SOP), ~10 public SOPs, 5–8 planted
  (missing verify step, contradictory order, step needing an asset we don't have…).
- `generator/eval/run.ts` → `generator/eval/results/YYYY-MM-DD.md`: per SOP: quotes found %,
  step match vs gold, validation pass first try / after retry / flagged, planted issue caught,
  tokens, latency, cost.
- Sonnet vs Haiku on the same set (cut first if short on time).
- **Done when:** one true sentence with numbers, e.g. "On N SOPs, X% produced a playable module
  with no human edits; all M planted defects were flagged."

**4 findings (Part A, 3 Nov).** All OSHA Appendix A numbers are **dev, not held out**, and the gold
is still a DRAFT.
- **Phase 3 gap closed: order.** New eighth check `order` in `validate/checks.ts`: the module's
  steps must run in the SOP's order, taken from each step's `order` in review.json (the IR's own
  numbering). New planted defect `wrong-order` ("test for dead" moved ahead of "isolate"): every
  other check passes it and the perfect trainee scores 100, only `order` fails it. The committed
  `gen-osha-appa/review.json` gained `"order": "pass"` in its validation block, nothing else.
  *Limit:* it holds the module to the IR. An SOP that is itself in an unsafe order passes.
- **Phase 3 gap closed: rule deletion.** `remove_rule` is never carried out (`repair.ts`: refused,
  marked "needs a person"). `retry.ts` stops the loop at once and ends `needs_human`, even if the
  module would then validate; `needsHumanBecause` is written to review.json. Enforced in code; the
  prompt (`repair-v1`) is unchanged so the saved live repair still replays. Proven by tests only:
  in the live run below the model never asked to delete a rule.
- **Harness** (`generator/eval/`): `harness.ts` (per-SOP metrics, planted defects, recording and
  replay), `evaluate.ts`, `report.ts` (markdown), `run.ts` (CLI), `cases.ts` (the SOP list).
  `npx vite-node generator/eval/run.ts` replays the committed recording offline;
  `--live` calls the model, re-records and rewrites the table. CI never calls the API:
  `committed.test.ts` regenerates the committed JSON from the recording and requires an exact match,
  and requires the markdown to be exactly the rendering of that JSON.
- **Live run (the only one this phase), 11 calls, $0.1996 as reported by OpenRouter, 97.6 s in model
  calls.** Table: `docs/generator/evals/2026-11-03.{md,json}`. On OSHA (dev): extraction valid, 0 of
  21 quotes wrong, step recall 13/13 and precision 13/13 against the DRAFT gold (Phase 1's run scored
  12/13: same SOP, same prompt, different sample, so the 12/13 was sampling, not a fixed property),
  7 compiled / 6 flagged, validator `valid`, 0 repair calls, $0.1209 and 61.7 s for the three stages.
- **Planted defects: 5 of 5 caught** (the validator's first look failed on each). Where the repair
  loop ended: `missing-point`, `unreachable-step`, `dangling-rule` repaired in 1 call each;
  `silent-mistake` `needs_human` after 2 calls (nothing can restore a rule); **`wrong-order`
  "repaired" by the model choosing `flag_step s7`**: it removed the verify step from the module and
  handed it to a person. The module is consistent but no longer teaches testing for dead. Whether
  an order failure should be allowed to end `repaired` by dropping a step is an owner decision; not
  changed.
- **Not done on purpose:** no model run on any new SOP; no held-out numbers; Haiku comparison;
  tracing (Langfuse is Phase 5 and needs keys, so it is not started).
- **Part B:** the owner picked three SOPs; see "4 follow-up" below. The owner writes the gold IR by hand before any model run.

**4 follow-up (3 Nov, owner's decisions).**
- **Key loader.** `readApiKey` in `generator/llm.ts` now uses `process.env.OPENROUTER_API_KEY` when it is set and non-empty, and reads `.env` only if the file exists. A missing `.env` is not an error; an unreadable one gives a plain message that repeats nothing from the file. The key is never printed (6 new tests use fake keys).
- **Order-repair policy.** A module that fails the `order` check is fixed by code: `reorderToSopOrder` (`validate/repair.ts`) re-sorts the steps into the IR's order (the `order` numbers in review.json) and renumbers the titles in en, te and hi. It runs in `validateWithRetry` before any model call, so the model is never shown an order issue and has no operation for it. A fixed module ends `repaired` with 0 model calls, and review.json records it under `validation.codeRepairs` (absent when there is none, so the committed `gen-osha-appa/review.json` is unchanged). The planted `wrong-order` module comes back to exactly the committed spec, locales and review.
- **Step removal is a person's decision.** `flag_step` is still carried out (so the person can see what was lost, and review.json lists the step), but any repair that removes a compiled step stops the loop and ends `needs_human`, even if the module would then validate. Same mechanism as the rule-deletion block. The `repair-v1` prompt is unchanged, so the saved live repair still replays.
- **Re-recorded live once, OSHA only:** 10 calls, **$0.1817** as reported by OpenRouter, 79.1 s in model calls. It had to be re-recorded because the old recording held one model call for `wrong-order` that the pipeline no longer makes. Table: `docs/generator/evals/2026-11-03.{md,json}` (same date, so it replaced the earlier one). **Planted defects: 5 of 5 caught; `wrong-order` now `repaired` by code in 0 calls; `silent-mistake` still `needs_human` after 2 calls; the other three repaired in 1 call each.** The table gained a "Fixed by code" column.
- **Sampling note, not a regression:** this recording scores OSHA step recall and precision **12/13** (the stored-energy step, `s6`), where the previous recording scored 13/13. Same SOP, same prompt: the model's reply varies between runs. Extraction, compile (7 compiled / 6 flagged) and validation (`valid`, 0 repairs) are otherwise the same.
- **Held-out SOPs (Part B, partly done).** Fetched from ecfr.gov (osha.gov refused scripted requests earlier), current to 2026-11-02, fetched 2026-11-03, saved with source URL and date at the top of `generator/fixtures/heldout/`: `osha-1910-333-b2.txt` (A), `osha-1910-269-d6-d8i.txt` (B), `osha-1910-146-d-entry.txt` (C). Only the scoped paragraphs, wording unchanged. **A**: (b)(2) through (v)(D), with its Notes. **B**: (d)(6), (d)(7), (d)(8)(i)(A)-(E). **C — my scope call, please check it:** the opening sentence of (d), (d)(3) (items i-vi) and (d)(5) (items i-vi plus the Note). Left out of (d): (1) unauthorized entry, (2) hazard evaluation, (4) equipment, (6)-(8) attendants and roles, (9) rescue, (10) permit system, (11)-(14). Widen it by re-fetching if you want more.
- **Empty golds** in `generator/fixtures/heldout/gold/<name>.ir.json`: same keys as the OSHA gold, `gold_status: DRAFT`, title `""` and no hazards, PPE, tools, checks or steps. `GOLD-RULES.md` has a TODO where the quote-span rule goes. `heldout.test.ts` checks provenance, scope boundaries, emptiness and that `cases.ts` lists only the OSHA case. **No model has been run on A, B or C.**
- **Still open (superseded by "4 Part B, before the run" below):** you write the quote-span rule and the golds; then the three SOPs go into `cases.ts` as `held-out` and get one live run. The Haiku comparison and tracing are not started.

**4 Part B, before the run (4 Nov).** No model has been run on A, B or C.
- **Golds.** The owner wrote the golds by hand and marked them `REVIEWED` (commit `8cf45be`, 4 Nov, before any model run on these SOPs: the only recording, `generator/eval/recordings/eval.json`, holds the OSHA run and the planted-defect runs). The same commit shortened the OSHA dev gold's step `s6` quote and marked it `REVIEWED`.
- **Gold quote check.** Of 48 gold quotes (17 + 18 + 13), only 13 were exact substrings of the saved SOP files (GOLD-RULES.md section 2 asks for all). Cause: hyphenation and case slips, paraphrases, and some quotes from text outside the saved scope. With the owner's approval, commit `cde4f47` replaced **24** quote strings by exact spans of the fixtures, touching no other field. **11 have no matching text in the fixture and were left as the owner wrote them** (A: s1 h1 h2 s7 c1; B: s1 s6 h1 t2; C: h1 t2). The eval report counts them per SOP ("Gold quotes not in the SOP") and says they are faults in the answer key, not in the model.
- **Rules.** The owner's quote-span rule, step definition and pass bar (recall >= 0.90, precision >= 0.90, quote errors exactly 0) are now in `generator/fixtures/heldout/GOLD-RULES.md`; the copy at the repo root was deleted. `report.ts` repeats the three bar numbers in `PASS_BAR`, and a test fails if they disagree with that file.
- **Harness.** `cases.ts` lists A, B, C as `held-out`. The report has a held-out section (each SOP and the A-to-C total marked against the bar, with the note that all three are OSHA-family) and a separate dev section. `run.ts` replay skips cases with no recording. The scorer, prompts, thresholds and verb table are unchanged.
- **Dev numbers, replayed (no model call).** The existing OSHA recording now scores step recall and precision 13/13 (it was 12/13 under the DRAFT gold). The model's reply did not change; the owner shortened the gold quote of `s6`, and that was the scorer artefact described under "1 findings".
- **Owner's final gold decisions (commit `c5cc44f`, before the run).** Dropped (no text in the file): A s1 s7 c1 h1; B s1 s6 t2; C t2. Links fixed, steps renumbered 1..n (A 11 -> 9, B 11 -> 9, C 7). Re-quoted A h2, B h1, C h1. Step text fixed in A s4, A s6, B s10, C s4. C s4-s6 stay three steps. All 40 remaining gold quotes are exact substrings of their files. Hazard, tool and check ids were not renumbered (A: h2, c2; B: t1; C: t1, t3). The `gold_note` text of each file was not edited and still mentions some dropped items.

**4 Part B results (4 Nov).** One `--live` run, each SOP once, 25 calls, **$0.573958** as reported by OpenRouter, 267.3 s in model calls. Table: `docs/generator/evals/2026-11-04.{md,json}`, recording `generator/eval/recordings/eval.json` (this run replaced the 3 Nov recording, so OSHA and the planted defects were sampled again). Pipeline, prompts, scorer, thresholds, verb table: unchanged. Pass bar from `GOLD-RULES.md`: recall >= 0.90, precision >= 0.90, quote errors 0.

| Held-out SOP | Recall | Precision | Quote errors | Verdict |
|---|---|---|---|---|
| A 1910.333(b)(2) | 100% (9/9) | 69% (9/13) | 0 of 25 | FAIL (precision) |
| B 1910.269(d)(6)-(d)(8)(i) | 100% (9/9) | 39% (9/23) | 0 of 37 | FAIL (precision) |
| C 1910.146(d) entry items | 71% (5/7) | 42% (5/12) | 0 of 20 | FAIL (recall, precision) |
| **Total A-C (counts added)** | **92% (23/25)** | **48% (23/48)** | **0 of 82** | **FAIL (precision)** |
| Dev: OSHA 1910.147 App. A (not held-out) | 100% (13/13) | 100% (13/13) | 0 of 22 | pass (does not count) |

- **What passed:** every extraction was valid with 0 quote errors (the model quoted only text that is in the SOP); all 4 SOPs compiled and validated as `valid` with 0 repair calls; planted defects 5 of 5 caught (silent-mistake still `needs_human`).
- **Why precision fails (reading of the listed steps, not a change):** the model extracted 13, 23 and 12 steps against gold 9, 9 and 7. Most extras are real instructions in the SOP that the gold did not select as steps, for example A: "determine safe procedures", tag statement, supplement a tag, "operate controls or otherwise verify"; B: the three (d)(7)(iv)(A)-(C) items and the five (d)(8)(i)(A)-(E) items, plus lockout and tagout attachment details and a knowledge step; C: "specify acceptable entry conditions", observation and results items. The gold uses a narrower step definition than the extraction prompt, so precision measures that gap as much as model error. Not tested whether a person would call the extras wrong.
- **Why C recall fails:** the gold splits the (d)(5)(iii) sentence (oxygen, then combustible, then toxic) into three steps s4-s6; the model wrote one step for the whole sentence. One model step can match one gold step, so two gold steps (s4, s5) are missed. This follows from the owner's decision to keep three steps.
- **Overlap warning:** all three held-out SOPs are OSHA 29 CFR 1910 texts with wording that overlaps the dev SOP, so even a pass would not show how the pipeline does outside OSHA.
- **Limits:** one sample per SOP. Nothing was tuned after seeing these numbers. Recall and precision match by quote-word overlap >= 0.5; hazards, tools and checks are not scored.
- **Not done:** Haiku comparison; tracing (Phase 5). Any change to the prompt, the step definition or the scorer in response to these numbers would make these SOPs dev, not held-out; that is the owner's decision.

### 5 — Review + polish (≈6 h)
- Expert review page (cut second): a dev-only route listing steps with source quotes, approve/edit,
  writes `spec.json`.
- Langfuse tracing around extract/compile/validate (keys in `.env`).
- README section with a pipeline diagram, `docs/generator/DEMO.md` 2-minute script.
- **Done when:** a stranger understands it from the README.

**5 findings (4 Nov).** Scope was set by the owner: write the README and the case study, change nothing else.
- **Written:** `generator/README.md` (what it does, Mermaid diagram, offline and live commands, dev table and held-out table with the failing verdicts as they are, error-analysis summary linking to `error-analysis.md`, known limits, a "How I built this" section marked DRAFT for the owner) and `docs/generator/CASE-STUDY.md` (one page: problem, approach, three decisions, results, the failure, next steps). All numbers were copied from `docs/generator/evals/2026-11-04.md` and `error-analysis.md`.
- **Not done, on purpose:** Langfuse tracing (needs API keys and a new package, which needs your approval first), the dev-only expert review page (cut second per Risks), `docs/generator/DEMO.md`. No live model call was made in this phase.
- **Commands in the README were run** offline: `validate` on the committed module (valid, 100/100), `validate --plant wrong-order` (repaired by code, identical to committed), `compare` (13/13), and the eval replay. The live commands (`extract`, `compile`, `eval --live`) were **not** run.
- **Found while checking:** `npx vite-node generator/eval/run.ts` (replay) overwrites the committed table for today's date with the label "replay" (one line; numbers unchanged; `committed.test.ts` still passes). The README says so and how to undo it. Not changed in code.
- **Open decision, not touched:** whether the repo becomes public. Nothing about visibility was changed.

**Total ≈ 47 h** (S 1.5 · 0a 6 · 0b 3 · 0c 3 · 0d 1 · 1 6 · 2 8 · 3 6 · 4 7 · 5 6).

## Risks (cross-cutting)
- **DSL scope creep.** Keep `Cond` to what LOTO needs. Fire hazards are out of the spec for now.
- **Locale parity** forces te/hi generation. Translation quality is unverified, so it is marked draft.
- **Contract tests over every module** can make a generated module fail on camera/sightline
  rules unrelated to the procedure. Mitigated by reusing LOTO's layout.
- **Provider structured-output limits** (OpenRouter, D5): some JSON Schema keywords may be
  rejected. Handled in `generator/llm.ts` only; replies are always re-validated with Zod.
- **Time:** cut Haiku comparison, then the review page. Never cut 3 or 4.

---

## Ready-to-paste prompts

Each prompt assumes a fresh session in `C:\Users\user\Downloads\ITI`.

### Prompt S
```
Read CLAUDE.md, docs/generator/AUDIT.md and docs/generator/PLAN.md. Do Phase S (Setup) only.
Add .env and .env.* to .gitignore, make the first commit on main of the current tree (respect
.gitignore; show me `git status` before committing), then create .github/workflows/test.yml
(Node 22, npm ci, npx vitest run, npm run typecheck). Run `npm run typecheck` first. If it fails,
show me the errors and run only tests in CI, and note it in PLAN.md. Don't touch src/. Update
PLAN.md status. Finish with the teaching block from CLAUDE.md.
```

### Prompt 0a
```
Read CLAUDE.md, docs/generator/AUDIT.md and PLAN.md (decisions D1, D2). Do Phase 0a only, on
branch phase-0a-contract from main. Run `npx vitest run` first and record the count. Install
zod@^4 and check its v4 API in the docs instead of assuming v3. Build src/spec/schema.ts
(ModuleSpecSchema with schemaVersion 1, CondSchema, EffectSchema), src/spec/hydrate.ts,
src/spec/validate.ts (validateModuleConfig), src/spec/loto.spec.json, and an equivalence test
replaying the LOTO scenarios through both configs. Add the load-time check in src/main.tsx with
a plain error screen. Emit JSON Schema with z.toJSONSchema to docs/generator/module-spec.schema.json.
Prove in the browser (preview) that a broken spec shows a clear error. Do not modify
src/engine/machine/* or any LOTO/Fire config. All tests must still pass. Commit, update PLAN.md,
then the teaching block.
```

### Prompt 0b
```
Read CLAUDE.md, AUDIT.md, PLAN.md. Do Phase 0b only, on branch phase-0b-runner from the 0a
branch (or main if merged). Write src/spec/perfectRun.ts: a generic perfect trainee that drives
startProcedure/applyAction/tick from the config alone (click each expected pointId; for continuous
actions feed engaged/sweepDelta through tick; fixed dt between clicks; a cap). Test it on LOTO,
LOTO-spec and Fire: status passed, 0 violations, full procedure marks. If Fire can't pass
generically, tell me exactly why before adding anything, and never change engine or Fire code to
make it pass. Confirm CI runs it. Commit, update PLAN.md, teaching block.
```

### Prompt 0c
```
Read CLAUDE.md, AUDIT.md, PLAN.md. Do Phase 0c only, on branch phase-0c-catalogs. Build
src/spec/catalog/assets.json by READING each renderer in src/modules/loto/renderers and
src/modules/fire-response/renderers: id (renderer key), name, tags, affordances, worldKeys the
renderer reads, module, and the points it hosts (kind, offset). Also interactions.json and
consequences.json from src/engine/types/module.ts. Don't invent entries. Add a test that every id
used by LOTO and Fire is in a catalog and every catalog entry is used. Commit, update PLAN.md,
teaching block.
```

### Prompt 0d
```
Read CLAUDE.md and PLAN.md. Do Phase 0d: write docs/generator/MEASURE.md with step-by-step
instructions for me to measure build size (npm run build output) and fps on a 4 GB laptop
(Chrome FPS meter and Performance panel, 60 s per mode, auto tier, 1366x768), plus an empty dated
results table with device/GPU/browser/tier columns. Run the build here and record THIS machine's
sizes, labelled as this machine. Don't claim any fps number. Update PLAN.md.
```

### Prompt 1
```
Read CLAUDE.md, AUDIT.md, PLAN.md. Do Phase 1 (Extract) only, on branch phase-1-extract. Provider
is OpenRouter (D5), not the Anthropic SDK: all provider code in generator/llm.ts using fetch, key
OPENROUTER_API_KEY from .env (never print it), no new packages. Build
generator/extract/{ir.ts,extract.ts,quotes.ts}, a flat ProcedureIR (no recursion, no min/max in
the LLM schema; enforce in code), model anthropic/claude-sonnet-5.5. Add the OSHA 1910.147 Appendix A text as a fixture, help me write the
gold IR (draft it, I correct it), and a compareIR scorer. CLI via vite-node. Unit tests mock the
API. One live run on OSHA, saved under generator/runs/. Commit, update PLAN.md, teaching block.
```

### Prompt 2
```
Read CLAUDE.md, AUDIT.md, PLAN.md (D1, D4). Do Phase 2 (Compile) only, on branch phase-2-compile.
generator/compile/compile.ts: IR -> ModuleSpec in plain code, reusing LOTO's room, stations,
colliders, environment and renderers unchanged. LLM only for search_assets (strict tool use over
src/spec/catalog/assets.json) and for feedback text + te/hi translations marked draft. Unmatched
needs go to review.json via flagForManualAuthoring, never invented. Output
src/modules/gen-osha-appa/. Prove it: contract tests + perfect run pass, and it plays end to end
in the browser at ?module=gen-osha-appa (screenshot). LOTO/Fire tests still pass. Commit, update
PLAN.md, teaching block.
```

### Prompt 3
```
Read CLAUDE.md, AUDIT.md, PLAN.md. Do Phase 3 (Validate + retry) only, on branch phase-3-validate.
generator/validate/: Zod parse, graph checks (all steps reachable, success reachable, every
action rule's points exist, wrong actions have consequences or are deliberately inert, every
asset in catalog, every quote found), headless perfect run. Errors go back to the LLM as
structured text, at most 2 retries, then status needs_human. Tests with planted errors (missing
point, unreachable step, dangling rule) using a mocked LLM, plus one live demo of a retry fixing
something. Commit, update PLAN.md, teaching block.
```

### Prompt 4
```
Read CLAUDE.md, AUDIT.md, PLAN.md. Do Phase 4 (Evals) only, on branch phase-4-evals. Collect
~10 public SOPs (record source URL and licence for each; ask me before downloading anything),
2 gold, 5-8 planted-defect SOPs with the defect written down beforehand. generator/eval/run.ts
runs the full pipeline and writes generator/eval/results/<date>.md: quotes-found %, step match vs
gold, validation first-try/after-retry/flagged, planted defect caught, tokens, latency, cost.
Then Sonnet vs Haiku on the same set if time allows. End with ONE true sentence with numbers.
Commit, update PLAN.md, teaching block.
```

### Prompt 5
```
Read CLAUDE.md, AUDIT.md, PLAN.md. Do Phase 5 only, on branch phase-5-polish. (a) Langfuse
tracing around extract/compile/validate, keys from .env, (b) expert review page (dev-only) showing
each step with its source quote, approve/edit, writing spec.json (skip if I say time is short),
(c) README "Generator" section with a pipeline diagram and the eval sentence, (d)
docs/generator/DEMO.md, a 2-minute demo script. Verify in the browser. Commit, update PLAN.md,
teaching block.
```
