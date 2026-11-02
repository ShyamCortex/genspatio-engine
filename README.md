# Lockout-Tagout Trainer — Electrician Trade

A procedural safety simulation for ITIs and polytechnic colleges: **Lockout-Tagout of a motor
control panel**, Electrician trade (DGT/NCVT). Three modes — **Learn**, **Practice**, **Test** —
plus a **projector view** for classroom demonstration, in **English, Telugu and Hindi**.

Single static site. No backend, no login, no runtime network calls.

---

## Running it

```bash
npm install
```

Development:

```bash
npm run dev
```

Production build:

```bash
npm run build
```

This produces **one self-contained file per trade module**:

```
dist/loto/index.html                ~5.0 MB
dist/fire-response/index.html       ~5.1 MB
dist/villa-30x40-east/index.html    ~4.0 MB
```

Each carries its own JavaScript, CSS, icons, locales, sounds, PBR textures and HDRI inlined as
data URIs — and nothing belonging to the other module.

- **Double-click one.** It runs off a USB stick or a Desktop folder. A normal Vite build would
  not: Chrome refuses to load `<script type="module">` over `file://`, which is why the build
  inlines everything instead.
- Or drop one on any static host, at its own URL. No server configuration of any kind, and no
  external references to resolve.

Once the page is open it makes no network requests at all.

Other build shapes:

```bash
npm run build loto         # a single module
npm run build:combined     # one bundle carrying every module, switched by ?module=<id>
npm run build:studio       # also copy the licensed STUDIO assets beside each build
```

**Adding a trade module** is one folder under `src/modules/` — no registry to edit.
See [docs/ADDING_A_MODULE.md](docs/ADDING_A_MODULE.md).

Check a deliverable actually stands alone:

```bash
node scripts/serve-dist.mjs villa-30x40-east 5182
```

It serves `dist/<id>/` and logs every request it receives. A correct deliverable produces exactly
one line — the document — however long you use it for.

```bash
npm test
```

```bash
npm run typecheck
```

---

## The three modes

**LEARN** — the step, the instruction, a ticked checklist, and the next hotspot highlighted with
a pulsing ring. Wrong clicks are blocked with a nudge and **nothing is recorded against the
trainee**. Nobody can be hurt in Learn mode.

**PRACTICE** — no guidance. A Hint button that is counted. Mistakes have real consequences, and
after a failure the trainee can retry from the start.

**TEST** — name and roll number captured first, then a timer, no hints, and no step names given
away. A serious mistake ends the attempt. Then four written questions, then the result: score
out of 100, per-step table, every violation with its explanation, attempt history, and a
printable score sheet.

**PROJECTOR VIEW** — a toggle that works *on top of* any of the three modes (unlike a mode, an
instructor demonstrating in Learn and an instructor invigilating a Test both want it). Real
browser fullscreen via the Fullscreen API, oversized text, a pure-black-on-white palette with
no mid-tones, and **FREEZE**, which holds the simulation still so the instructor can talk over
it. Keys: `F` freeze, `P` projector view, `Shift+R` restart.

The fullscreen request is made from inside the click or keypress, because a request issued
after the React commit has lost its user activation and the browser rejects it. Leaving with
Esc or F11 is picked up from the `fullscreenchange` event, so the browser is the source of
truth rather than our store. If fullscreen is refused — an iframe without permission, a
locked-down kiosk browser — the high-contrast layout still applies, which is most of the value.

**TUTOR MODE** (Learn only) — the app demonstrates the job itself. It releases the camera into
Free Look, flies to whatever it is talking about, narrates the reasoning aloud, and performs
each action through the ordinary dispatch path, so the tour can never show something a trainee
could not do. Stop at any moment and the camera and the controls are yours where the tour left
them.

Narration uses the Web Speech API with the operating system's installed voices, so it works
offline. It prefers a local **Indian English** voice (Windows ships Heera and Ravi) — a trainee
follows an accent they hear every day far more easily than a US one. Captions are shown
throughout, and if no voice is available the tour still paces itself from the length of each
line and reads on screen.

**Narration is English-only for now**, whatever the interface language is set to: a synthesised
Telugu or Hindi voice is rarely installed on a lab machine, and a silent tour is worse than an
English one. The button and status line around it are translated; the three spoken lines are
deliberately exempted from the locale-parity test, with the reason written next to the
exemption.

**FREE LOOK** — releases the camera: drag to orbit, right-drag to pan, scroll to zoom, and the
same two gestures on a touch screen. It is not a separate viewer or a paused snapshot — it is
the same scene, the same state machine and the same hotspots, so an instructor can walk the
class around the back of the panel *mid-procedure* and hand control straight back. The polar
angle is clamped so nobody ends up under the floor with no way to recover, and leaving Free
Look eases the camera back to the authored view rather than cutting. A badge in the corner
reports the real graphics backend and device.

### The score sheet

Behind `@media print`: institute header, trainee name and roll number, date, duration, mode,
per-step pass/fail table, every violation with its explanation, the written-question results,
the final mark with a PASS / FAIL / ATTEMPT FAILED stamp, and signature lines for the trainee
and the instructor. One A4 page out of an ordinary browser print dialog. Training officers file
paper.

---

## Architecture

```
src/
  engine/            Knows about a 3D scene, hotspots, an ordered procedure,
                     rules, a quiz and a score. Knows nothing about isolators.
    types/module.ts    ← the module contract
    types/world.ts     ← module-defined facts, opaque to the engine
    machine/           the state machine, pure TypeScript, + scoring
    tutor/             the guided demonstration: framing, speech, the tour
    state/             zustand shells around it
    scoring/           attempt history in localStorage
    i18n/              bundle merging, live locale switching
    scene/             Canvas, camera, hotspots, quality guard
    screens/           briefing / run / quiz / results
    ui/                controls, consequence overlay, score sheet

  modules/loto/        Everything trade-specific.
    config/            scene objects, hotspots, 8 steps, violation rules, quiz
    renderers/         the 3D components + what this workshop is made of
    locales/           en.json, te.json, hi.json

  assets/textures/     CC0 PBR sets, fetched at build time (see ATTRIBUTION.md)

scripts/fetch-textures.mjs   re-download and re-encode the texture sets
```

The engine is handed exactly one `ModuleConfig` at boot (`src/main.tsx`). A second trade
module is a sibling folder exporting the same shape, and needs **no engine changes**.

### Reuse from the science-sim engine

About a third of the engine files came across near-verbatim from the Class 10 Electricity
project: cached geometry, the camera rig, the frame-rate guard, `localStorage` with its
`file://` guards, the i18n provider, the theme token system, the UI kit and the Web-Audio sound
layer.

The scene, interaction and machine layers did not, and that is deliberate. The science module is
a **sandbox** — place parts on a grid, wire them up, solve continuously. This is a
**procedure** — a fixed workplace, hotspots, and a strict ordered machine. Forcing LOTO into
the old `solve(state) → SolveResult` shape would have been dishonest architecture. The contract
here is built for procedures, which is what the trade modules that follow will be.

### Adding to this module

- **A scene object** — add to `config/objects.ts`, write a renderer, register it in `index.ts`.
- **An interaction point** — add to `config/points.ts`. `visibleWhen` controls whether it is
  drawn, `enabledWhen` whether it can be clicked.
- **A procedure step** — add to `config/steps.ts`. Actions within a step are strictly ordered.
- **A consequence** — add to `config/violations.ts`. Rules are evaluated **in list order** and
  the first match wins, so put the most specific first.
- **A material** — add a texture set to `scripts/fetch-textures.mjs`, re-run it, then name the
  surface in `renderers/surfaces.ts`. The engine knows how to build a PBR surface; the module
  decides that the panel is painted steel and the motor has seen a few years of service.

---

## The state machine

`engine/machine/procedure.ts` — pure TypeScript. No React, no THREE, no `Date.now()` (the
caller supplies `at`), no randomness. The same action log always produces the same state, which
is what makes a scored assessment defensible: an attempt can be replayed exactly, and a
training officer can be told precisely why a trainee failed.

The machine is `(stepIndex, actionIndex, world)`. On each action:

1. Matches the expected action → apply its effect and advance.
2. Learn policy → blocked, with the step hint. Nothing recorded.
3. Otherwise the module's `trigger: 'action'` rules run in order; the first match fires.
4. If the action starts a **later** step, jump to it, marking the stepped-over steps skipped,
   and run that step's `onEnter` rules before the action lands.
5. Recognised but not now → blocked. Unrecognised → ignored.

**Steps are skippable by default, and that default carries the whole product.** A machine that
simply refuses out-of-order clicks can never let anyone skip the padlock or the proof of dead —
so the consequences that teach this trade would be unreachable. Skipping has to be possible for
it to be punishable.

**Deferred consequences** are the other half. "A co-worker re-energises the panel" is not caused
by anything the trainee clicks; it fires on *arriving* at the work step without a lock fitted.
That is what `onEnterRuleIds` is for.

### The safety model

One flag does the real work: **`provenDead`**.

Opening the isolator sets `isolatorOpen` and `energized: false`. It does **not** set
`provenDead`. Only a completed three-point test does that. So the terminals stay dangerous until
they have been proved dead — not until the switch has been moved — and reaching for them
bare-handed at any point before that is fatal.

The arc-flash explanation says the circuit was back-fed from another supply. **This is a
deliberate teaching device, not a physical model:** in the canonical scenario a correct
three-point test reads dead and the eight steps complete cleanly, and the back-feed only
manifests if the trainee skips the proof and touches the terminals. That keeps the procedure
exactly as the syllabus lists it. The alternative — the tester genuinely reads live and the
trainee must trace and isolate a second supply — is a richer lesson but needs a ninth step; say
the word and it becomes a second scenario in the config.

No injury imagery anywhere: a red frame flash, a sound, and a card that explains why.

---

## Tests

101 tests across three suites:

- `engine/machine/procedure.test.ts` (43) — the machine, on a synthetic fixture so that changing
  the training content can never silently fix or break a machine test. Ordering, skipping, rule
  precedence, deferred consequences, fatal halts, Learn policy, purity, replay, scoring.
- `modules/loto/config/procedure.test.ts` (35) — the *lesson*. That the trade procedure passes
  clean; that reaching into a live panel kills you both before and after the isolator is opened;
  that an unproved tester warns without advancing; that working without a padlock is reachable
  and gets the panel switched back on; that the lock physically blocks the isolator; that
  out-of-order costs marks. Plus config integrity — every rule reachable, every key translated,
  every instruction short.
- `engine/i18n/locales.test.ts` (23) — three-way locale parity, matching placeholders, correct
  script per language, and a length ceiling on instructions.
- `engine/tutor/tutor.test.ts` (12) — the pure parts of Tutor mode: that a shot is always in
  front of the point and never inside the back wall, that every point the procedure uses can be
  framed, and that the narration does not say "Step 4. 4. Lock it off".

---

## Languages

All strings live in locale files; there is no user-facing text hardcoded anywhere. Engine chrome
and module content are separate bundles merged at runtime, so a module ships its own strings.
The locale switch is in the top bar on every screen and takes effect without a reload.

Tutor-mode narration is the one deliberate exception — see Tutor mode above.

**Telugu and Hindi are machine-generated first passes and need a native review before this is
shown to an institute.** The place to spend that review is the violation explanations in
`modules/loto/locales/*.json` — those are the sentences a trainee reads at the moment they have
just been told they would have been hurt.

Instructions are held to one short sentence in every language, enforced by test. Push-button
legends read as e.g. `బంద్ (STOP)` / `बंद (STOP)`: the trainee's language plus the English word
physically printed on the button.

No font is fetched at runtime — the stacks are `'Noto Sans Telugu', 'Nirmala UI', Gautami` and
`'Noto Sans Devanagari', 'Nirmala UI', Mangal`, all of which ship with Windows and Android.

---

## How it is rendered

WebGL 2, via react-three-fiber. Realism comes from surfacing and light, not from geometry:

- **PBR surfaces** — CC0 texture sets from [Poly Haven](https://polyhaven.com): base colour, an
  OpenGL-convention normal map, and an `arm` map packing ambient occlusion, roughness and
  metalness into R/G/B, which three reads natively. Twelve 512 px JPEGs, ~750 kB total.
- **Image-based lighting** — three's `RoomEnvironment` builds a small studio procedurally and
  PMREM turns it into a prefiltered probe. Metal needs something to reflect, and this costs
  **zero bytes** in the bundle where an HDRI would have cost megabytes of base64.
- **Bevelled edges** — `RoundedBoxGeometry` on every major box. Nothing in a real workshop has
  a perfectly sharp arris, and a 2 mm bevel catching the environment light is the cheapest step
  from "programmer box" to "manufactured object".
- **ACES filmic tone mapping** and one directional key light with a tight shadow frustum. The
  frustum matters more than the map size: 1024 over exactly the 14-unit scene is sharper than
  2048 over a default 100-unit box, at a quarter of the memory.

### About the CDN, and about WebGPU

Two deliberate departures from a literal reading of the brief, both to protect constraints you
set as non-negotiable:

**The CDN is used at build time, not at runtime.** `scripts/fetch-textures.mjs` pulls the sets
from Poly Haven's API, downscales them with sharp and commits them. Fetching textures when the
page opens would break "fully offline" and would leave the USB-stick deliverable rendering
untextured in a lab with no network. Re-run it with `node scripts/fetch-textures.mjs`.

**Rendering is WebGL 2, and the badge says so.** three ships a WebGPU renderer, but it is a
*separate 1.6 MB build* — adopting it means two copies of three in a single-file bundle and
rewriting every renderer against a second THREE instance, on hardware where WebGPU is often
unavailable. The badge reports the genuine backend and device, and separately notes when the
browser has WebGPU available. On the machine this was tested on that reads:
`WebGL 2 · ANGLE (Intel, Intel(R) UHD Graphics 620, D3D11) · WebGPU available` — which is
exactly the integrated-graphics profile this has to survive on.

## Performance

Target: a 4 GB laptop on integrated graphics driving a 1366×768 projector.

One `<Canvas>`, `dpr` capped at 1.5, no postprocessing. Stylised box/cylinder/sphere/torus
primitives with shared cached geometry and shared cached materials, so a scene of sixteen
objects uploads four texture sets and allocates one sphere. All text is DOM, never 3D.

The frame-rate guard now has more to give up, and gives it up in order of cost: below 45 fps it
drops the pixel ratio and the motion; below 30 it turns off **shadow maps** and strips the
**normal maps**, keeping colour and roughness so the scene still reads as a workshop instead of
collapsing to flat shading. It restores only after three consecutive healthy windows, so
nothing flickers mid-lesson.

---

## Development note

In dev builds only, `window.__loto` exposes the module, the stores and a `go(pointId)` helper,
so a scenario can be walked from the console without a pointer. The `import.meta.env.DEV` guard
strips it from the production bundle — verified against the built file.

---

## Deliberately not built

Logins, dashboards, servers, analytics, AI features, other trades.
