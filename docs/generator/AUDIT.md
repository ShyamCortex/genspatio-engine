# GenSpatio Generator — Code Audit

Audited 2 Nov 2026, read-only, against the code on disk. Where this disagrees with the earlier
inventory (written from chat history), **this file is based on the code**. Anything not confirmed
from code is marked **UNKNOWN**.

Paths are relative to `C:\Users\user\Downloads\ITI` unless prefixed `genspatio/`.

---

## 0. Headline findings (read these first)

1. **The engine repo is `ITI`, and it is not a Next.js app.** It is **Vite 5 + React 18 +
   three 0.169 + @react-three/fiber 8 + zustand**, built into one self-contained `index.html`
   per module (`vite.config.ts`, `scripts/build.mjs`). The Next.js app is `genspatio/`, the
   marketing site. It holds **no engine source**, only a copied build output
   (`genspatio/public/demo/loto/index.html`, plus an offline zip of it).
2. **Module configs are TypeScript objects full of functions, not JSON.** Every
   `effect`, `when`, `skipWhen`, `visibleWhen`, `enabledWhen`, hazard `rate`/`activeWhen`, ambient
   and audio `when` is a JS closure, and `scene.renderers` maps to React components. A
   `module.json` **cannot express a module today**. This is the biggest gap for the Generator, and
   it changes Phase 0a (see PLAN.md, "Decision D1").
3. **The step state machine is already pure and headless.** `src/engine/machine/procedure.ts` +
   `tick.ts` import nothing from React, Three or the DOM. I loaded `LOTO_BASE` and `FIRE_BASE` in
   Node with `vite-node` (`document` and `window` undefined) and read their full contents. The
   earlier claim "no proof the FSM runs without a browser" is **wrong**: 533 Vitest tests already
   run in `environment: 'node'`, including hand-scripted perfect runs of both modules.
4. **Tests exist (533, all passing); CI does not.** `npx vitest run` gave 31 files and 533 tests
   passing in 28 s on Node v24.18.0. There is no `.github/` directory.
5. **Git: the repo has no commits.** Branch `generator` exists with zero commits and every file
   untracked. There is no `main` commit to branch from and no remote. This has to be fixed before
   "a branch per phase" means anything.
6. **Out-of-scope construction code lives inside the engine repo.** `src/modules/villa-30x40-east`
   (a 30×40 house walkthrough) plus engine subsystems built for it (`src/engine/architecture/`,
   `placement/`, `camera/walk*`, `nav/FloorBar`, `nav/PlotOverlay`) are in this repo. **LOTO and
   Fire runtime code does not import the villa.** However, three engine **tests** import it
   (`architecture/build.test.ts`, `architecture/doors.test.ts`, `camera/orbit.test.ts`), and
   `contract.test.ts` runs the contract over every discovered module, the villa included. No
   import of a *separate* construction repo was found. **You decide** whether the villa counts as
   "the third repo". I have not touched it.
7. **No asset catalog exists**, and the 3D "assets" are not files. They are **React renderer
   components keyed by string** (`'isolator'`, `'padlock'`…), and they **read hard-coded LOTO
   world keys** (`isolatorOpen`, `lockApplied`, `tagged`…). A generated module that reuses LOTO
   parts must use LOTO's world-key names, or the parts will not animate.
8. **Nothing validates a module at load time.** Unknown `?module=` silently falls back to the
   first module. A missing renderer key renders nothing. A throwing predicate is swallowed and
   replaced by a fallback. A missing translation shows the raw key. Validation exists only in
   tests.

---

## 1. Which repo is canonical

| | `ITI/` | `genspatio/` |
|---|---|---|
| package name | `iti-loto-trainer` | `genspatio-site` |
| stack | Vite 5, React 18, three, R3F, zustand, Vitest 2 | Next 15, React 19, Tailwind 4, **zod ^4.4.3** |
| engine source | **yes**, `src/engine/` | no |
| modules | `loto`, `fire-response`, `villa-30x40-east` | none (marketing copy in `content/modules.ts`) |
| git | repo, branch `generator`, **0 commits**, no remote | **not a git repo** |
| tests | 31 files / 533 tests | none |

**Canonical engine and modules: `ITI/`.** The site only embeds a build:
`genspatio/components/demo/module-frame.tsx:88` iframes `/demo/loto/index.html`, and
`genspatio/scripts/build-offline-zip.ts` notes it is copied by hand from `../ITI/dist/index.html`.

## 2. Repo layout (`ITI/`)

```
index.html, vite.config.ts      Vite entry; virtual:modules plugin discovers src/modules/*/index.ts
scripts/build.mjs               one single-file build per module → dist/<id>/index.html; 40 MB budget check
scripts/{fetch-textures,generate-audio,plan-render,serve-dist}.mjs
src/main.tsx, src/App.tsx       boot: selectModule(?module=) → <App module>
src/engine/
  types/module.ts               THE MODULE CONTRACT (ModuleConfig and all sub-types), 1108 lines
  types/world.ts                World = Record<string, boolean|number|string>; flag/num/text helpers
  machine/procedure.ts          pure step FSM (startProcedure, applyAction, settle, replay)
  machine/tick.ts               pure per-frame reducer: continuous actions + hazards
  machine/scoring.ts            pure scoreAttempt()
  machine/fixtures.ts           synthetic test module
  state/sessionStore.ts         zustand glue: mode → policy, phases briefing/running/quiz/results
  state/appStore.ts             mode, locale, quality tier (persisted via storage.ts)
  i18n/I18nProvider.tsx         engine + module bundles merged; fallback locale → en → key
  scene/ ui/ screens/ camera/ nav/ audio/ tutor/ info/ interaction/   React/Three layers
  architecture/ placement/      built for the villa (walkthrough) module
src/modules/
  registry.ts                   MODULES from virtual:modules; selectModule()
  contract.test.ts              contract applied to every discovered module
  loto/        config/ (pure data) · renderers/ (React/Three) · locales/{en,te,hi}.json · index.ts
  fire-response/  same shape
  villa-30x40-east/  walkthrough, features.procedure = false
src/assets/     audio (.ogg), env (.hdr), textures (.jpg) — inlined into the single-file build
studio-assets/  4K HDRI for the licensed 'studio' tier (copied beside build with --studio)
docs/ADDING_A_MODULE.md         how to add a module by hand (good reference for the Compiler)
```

## 3. Module config types: where they live

- `src/engine/types/module.ts`: `ModuleConfig` (line ~900) and every sub-type: `SceneObject`,
  `InteractionPoint`, `ProcedureStep`, `ExpectedAction`, `ContinuousSpec`, `ViolationRule`,
  `ViolationContext`, `QuizQuestion`, `ScoringConfig`, `StationConfig`, `NavGraph`, `ToolConfig`,
  `InventoryConfig`, `HazardConfig`, `HazardThreshold`, `EnvironmentProp`, `AmbientElement`,
  `AudioConfig`, `TourShot`, `ModuleFeatures`, plus `validateFeatures()` and lookup helpers.
- `src/engine/types/world.ts`: `World`, `ProcedureAction`, `patchWorld`, `flag/num/text`.
- `src/engine/types/architecture.ts`, `placement.ts`: villa-only shapes.
- **There is no Zod (or any runtime) schema.** The only "schema" is the TS interface, plus
  `validateFeatures` and the scene validators (`validateAmbient`, `validateEnvironment`,
  `validateNavigation`, …) that only `contract.test.ts` calls.
- **There is no `schemaVersion`.**
- **Functions in the contract** (cannot be JSON): `InteractionPoint.effect/visibleWhen/enabledWhen`,
  `ExpectedAction.effect/skipWhen`, `ViolationRule.when/effect`, `HazardConfig.rate/activeWhen`,
  `HazardThreshold.effect`, `AmbientElement.when`, `AudioBed.when`, `scene.renderers` (React
  components). Imported assets (`.hdr`, `.ogg`, `.json` locales) arrive as Vite-resolved URLs/objects.

## 4. How steps advance

**Hand-written reducer, not XState.** (No XState dependency anywhere.)

- State = `(status, stepIndex, actionIndex, world, events, violations, hintsUsed, stepResults)`.
- `applyAction(config, state, {pointId, at, payload?}, policy)` (`procedure.ts:403`):
  1. Apply the touched point's `effect` (the "physics") whether or not the click is expected.
  2. If it matches the expected action (or one of its `altPointIds`), accept it. Continuous actions
     refuse raw clicks: only `tick` (payload `fromTick: true`) completes them.
  3. Learn policy (`violations: 'block'`): anything else is blocked with the step hint, nothing recorded.
  4. Otherwise the **first** matching `trigger: 'action'` rule fires (config order = precedence).
  5. If the point is the first action of a later step and no `mandatory` step lies between, the
     machine **jumps forward**, marks skipped steps, and runs the new step's `onEnterRuleIds`.
  6. Else blocked (recognised) or ignored (inert).
- `settle()` skips actions whose `skipWhen` holds, cascading step completion.
- `tick(config, state, {engaged?, sweepDelta?}, dtMs, at, policy)` (`tick.ts:66`) advances
  continuous progress, then every hazard (rate × dt, clamp, threshold crossings → `effect` and
  `fireRuleById`). Under Learn, thresholds apply effects but fire no rules.
- `replay(config, actions, policy)` reproduces an attempt from its action log.
- Purity: no `Date.now()`, no randomness. The caller supplies `at` and `dtMs`.

**Can it run in Node without WebGL/DOM? Yes, confirmed.** `procedure.ts`, `tick.ts`,
`scoring.ts` import only types and `world.ts`. The only environment reference is
`import.meta.env?.DEV` (optional-chained, safe outside Vite). The **pure configs**
(`modules/*/config/base.ts`) import `.json` locales and an `.hdr` via the `@assets` alias, so they
need Vite's resolver: **`vitest` or `vite-node` works; plain `node`/`tsx` will not** without
handling those aliases and asset imports. Even the full modules *with renderers* import in Node
(`contract.test.ts` does it). Importing three/R3F components is harmless when they are not rendered.

Existing perfect-trainee runs: `modules/loto/config/procedure.test.ts` ("the correct procedure
passes with no violations") and `modules/fire-response/config/procedure.test.ts` ("passes clean
with CO2"). Both are **hand-scripted click lists for one module each**. There is **no generic
runner** that derives the perfect run from a config. The Fire run also needs scripted tick
inputs (`engaged`, `sweepDelta`) and waiting for the fire to go out.

## 5. What the LOTO and Fire configs contain (verified by loading them)

### LOTO (`src/modules/loto/config/*`, id `loto`)
- **Objects (16), one renderer each:** wall, panel, isolator, terminals, contactor, buttonStation,
  provingUnit, motor, load, noticeBoard, coworker, shelf, hasp, padlock, dangerTag, tester.
- **Points (15):** notice, stopButton, startButton, isolatorHandle, haspPickup, haspTarget,
  padlockPickup, padlockTarget, tagPickup, tagTarget, testerPickup, provingTerminals,
  panelTerminals, contactorTarget, allClear. Kinds: button, lever, pickup, target, terminal.
  `enabledWhen`/`visibleWhen` predicates on carrying-state (`points.ts`).
- **Steps (8) / actions (20) / points-weight:** notify(1, 5), stop(1, 5), isolate(1, 10),
  lock(4, 20), tag(2, 10), testDead(4, 25), work(1, 5, onEnter: no-lock-work, no-tag-work),
  restore(6, 20, with `skipWhen` on removals). None `mandatory`.
- **Rules (8), in precedence order:** live-work (action/fail/arcFlash), arc-flash
  (action/fail/arcFlash), tester-unproven (action/warn/warning), lock-blocks-isolator
  (action/warn/warning), restart-while-locked (action/warn/warning), out-of-order
  (action/deduct/warning), no-lock-work (stepEnter/fail/alarm, effect re-energises),
  no-tag-work (stepEnter/deduct/warning).
- **World keys (14):** notified, motorRunning, isolatorOpen, energized, haspFitted, lockApplied,
  tagged, carrying, testerProvedBefore, provenDead, testerProvedAfter, workDone, allClear,
  reenergizedByOther.
- **Hazards:** none. **Tools:** `inventory.tools` is empty; `equippedKey: 'carrying'`.
- **Stations (5):** view, board, panel, bench, motor; navGraph fully reachable.
- **Quiz:** 4 questions. **Scoring:** 100 = 80 procedure + 20 quiz; hint −3; fail 30 / deduct 8 /
  warn 2; fail ends attempt; pass 70.
- **Other:** 17 environment props, 9 ambient elements (bound to motorRunning/tagged), audio
  (10 point sounds, 3 rule sounds), tour of 30 shots **derived from steps** (`config/tour.ts`),
  locales 124 keys × en/te/hi (parity enforced by tests).

### Fire (`src/modules/fire-response/config/*`, id `fire-response`)
- **Objects (11), 8 renderers:** room, workbench, panel, mainSwitch, rack, extinguisher (×4
  objects: extWater/extFoam/extCo2/extPowder), callPoint, exitDoor.
- **Points (19)**, including 5 **station-arrival points** (atBench, atRack, atAttack, atExit,
  atFarSide) dispatched by navigation, not drawn. Kinds: button, target, lever, pickup. Point
  `effect`s carry the physics (alarm sounds, cylinder in hand, power off).
- **Steps (8) / actions (13):** alarm(2, 15), assess(1, 10), isolate(1, 10), select(1, 15,
  `altPointIds` accept all 4 cylinders), gaugeCheck(1, 10), approach(1, 10), attack(5, 20: pin,
  **aim = continuous hold 2000 ms**, squeeze, **sweep = continuous 3 sweeps**, confirm),
  evacuate(1, 10).
- **Rules (10):** 5 hazard-triggered (conduction fail/arcFlash, fire-spread fail/alarm,
  extinguisher-failed warn, beyond-incipient warn/alarm, wrong-agent-dead warn), 3 action
  (too-late-to-fight fail, escape-blocked fail, out-of-order deduct −5), 2 stepEnter
  (too-late-to-enter fail, no-alarm-first deduct −10).
- **Hazards (5):** fire (0–100; rate is a function of suppression/sweep progress; thresholds
  beyond@60, spread@100, out@1.5 falling), agent, fault (unchecked gauge dies at 2.5 s),
  conduction (rate 400 → fail), wrongUse.
- **Tools (4):** water, foam, co2, powder, all `useMode: 'sweep'`, with `params` colours/classes.
- **World keys (28).** **Stations (5):** bench, rack, attack, exit, farSide.
- **Quiz:** 4. **Scoring:** 80/20; hint −2; fail 25 / deduct 10 / warn 0; pass 70.
- **Other:** 40 environment props, 11 ambient, 7 point sounds, tour of 27 shots, locales 108 keys × 3.

### Catalogs implied by the type system (for Phase 0c)
- **Interaction point kinds:** `button | lever | terminal | target | pickup`.
- **Tool use modes:** `instant | aim | sweep | probe` (`ToolConfig.useMode`). `probe` is declared
  but **no module uses it** and no code path specific to it was found (**UNKNOWN** whether the UI
  supports it).
- **Continuous modes:** `hold` (durationMs, decayPerSecond, targetRadius) and `sweep` (sweeps).
- **Consequence effects:** `ViolationRule.consequence: 'arcFlash' | 'alarm' | 'warning'` ×
  `severity: 'fail' | 'deduct' | 'warn'`. Rendering is in `scene/ConsequenceFX.tsx` and
  `ui/ConsequenceOverlay.tsx`.
- **Rule triggers:** `action | stepEnter | hazard`.

## 6. How modules load; what a bad config does

- Build time: `vite.config.ts` `modulesPlugin` emits `virtual:modules` importing every
  `src/modules/*/index.ts` (or only `MODULE=<id>`). An unknown `MODULE` throws at build time.
- Runtime: `main.tsx` → `selectModule(location.search)` (`modules/registry.ts:28`) →
  `<App module>` → `setActiveModule` + `ModuleProvider`.
- **Adding a module requires a rebuild.** There is no runtime loading of a config from a URL or
  file. A generated module must be compiled into the bundle (or a loader must be added).
- **Bad-config behaviour (all silent):**
  - unknown `?module=` → falls back to `MODULES[0]`.
  - `scene.renderers[object.renderer]` missing → renders `null` (`scene/ObjectLayer.tsx:87`).
  - a predicate/effect throws → `safely()` returns the fallback, logs only in DEV.
  - missing translation → shows the key, warns only in DEV (`I18nProvider.tsx:52`).
  - a `stepEnter` rule id that doesn't exist, or has the wrong trigger → skipped silently.
  - `validateFeatures()` and all scene validators run **only in tests**.

## 7. i18n

- Two layers merged per locale: engine chrome `src/engine/i18n/locales/{en,te,hi}.json` (147 keys
  en) + module content `src/modules/<id>/locales/{en,te,hi}.json`, attached as `config.locales`.
- Keys are flat strings, namespaced `mod.loto.*` / `mod.fire.*`. The config holds **keys only**
  (`titleKey`, `instructionKey`, `hintKey`, `explanationKey`…), never text.
- Selection: `appStore.locale` (persisted with `storage.ts`, default `'en'`), switched in the top
  bar. Lookup order: active locale → English → the key. Interpolation `{var}`.
- Tutor narration is **English only** by design (README "Languages").
- Parity: `contract.test.ts` and `i18n/locales.test.ts` require identical key sets and no empty
  strings in all three locales. **A generated module must ship te and hi too, or tests fail.** The
  Generator has to produce Telugu/Hindi text, or the parity rule has to be relaxed for drafts.

## 8. Modes: config vs code

Modes are **code, not config**. The config has no per-mode fields.
- `AppMode = 'learn' | 'practice' | 'test'` (`state/appStore.ts:15`).
- `sessionStore.ts:86` `policyFor(mode)`: learn → `LEARN_POLICY` (block violations), else
  `ENFORCE_POLICY`.
- Test mode alone goes to the quiz and records a scored attempt (`sessionStore.ts:265`, `:319`).
  Hints count in practice. Test hides step names (README).
- Tutor/tour = Learn-only playback of `config.tour` (derived from steps in both modules).
- `config.features` can switch whole systems off (modes, quiz, scoring, procedure…).

## 9. Tests, CI, build, deploy

- **Tests:** Vitest 2, `environment: 'node'`, `src/**/*.test.ts`. **31 files, 533 tests, all
  passing** (measured 2 Nov 2026, Node v24.18.0, 28 s). Covers the FSM, tick, scoring, both
  modules' scenarios, the contract for every module, camera sweeps, locales, nav, visibility.
- **Typecheck:** `npm run typecheck` = `tsc --noEmit`. **Not run in this audit (UNKNOWN status).**
- **CI:** none (no `.github/`).
- **Build:** `npm run build` → `scripts/build.mjs` → one inlined `dist/<id>/index.html` per
  module, and **fails if any file exceeds 40 MB**. Existing `dist/` (built 6 Aug 2026, **stale**):
  loto 5,230,955 B (≈5.0 MiB), fire-response 5,380,612 B (≈5.1 MiB), villa 4,231,838 B. This is
  file size on disk of an old build, **not** a fresh measurement. There is no separate
  "LITE build": `low` is a runtime quality tier, not a build.
- **FPS:** never measured in code. README states a *target* (4 GB laptop, integrated GPU,
  1366×768). There is an adaptive frame-rate guard (README "Performance"). **No fps numbers
  exist.**
- **Deploy:** engine has none, only file copies. The site is Next with static-only intent
  (`genspatio/next.config.ts`). Its hosting target is **UNKNOWN**.
- **Dev server:** `.claude/launch.json` → `npm run dev -- --port 5181`. DEV exposes
  `window.__loto.go(pointId)` to drive the procedure from the console (`App.tsx`).

## 10. What blocks the Generator

| # | Blocker | Severity | Where |
|---|---|---|---|
| B1 | Configs are code (closures + React renderers). No JSON form exists. | **High**: must design a declarative spec + hydrator | `types/module.ts` |
| B2 | No runtime module loading. A module must be in `src/modules/` at build. | Medium: write generated modules to a folder the build discovers, or add a `?spec=` loader | `vite.config.ts`, `modules/registry.ts` |
| B3 | Renderers read LOTO world keys by name. | Medium: catalog must record each renderer's world-key bindings; the Compiler must reuse those keys | `modules/loto/renderers/*.tsx` |
| B4 | Locale parity across en/te/hi is enforced. | Medium: generate te/hi (LLM) or allow draft modules English-only | `contract.test.ts`, `i18n/locales.test.ts` |
| B5 | Zero commits, no remote, no CI. | Low effort but must be first | git |
| B6 | Silent failure on bad config at runtime. | Medium (Phase 0a goal) | §6 |
| B7 | No generic perfect-trainee runner; continuous actions and hazards need scripted inputs. | Medium (Phase 0b goal) | tests |
| B8 | Cameras/stations/colliders/visibility are hand-authored. A new layout fails sweep tests unless reused. | Medium: thin slice reuses LOTO's room layout wholesale | `contract.test.ts` |
| B9 | Pure configs need Vite resolution (`@assets/*.hdr`, json). | Low: run generator under `vite-node`/vitest, or keep asset URLs out of the spec | `config/base.ts` |
| B10 | Villa (construction) code is co-located. 3 engine tests import it. | Your call | §0.6 |

Not blocking: zod v4 is already in `genspatio/` (^4.4.3) but **not** in `ITI/` and would be a new
dependency. Langfuse needs Node 22+; this machine has Node 24.18.0.

## UNKNOWN list
- Whether `npm run typecheck` currently passes.
- Real fps on any device; size of a fresh build.
- Whether `useMode: 'probe'` is supported by the UI.
- Where the marketing site is hosted / how it deploys.
- Whether the villa module is the "third repo" you meant.
