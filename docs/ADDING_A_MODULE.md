# Adding a trade module

A module is one folder under `src/modules/`. Create it and the build finds it — there is no
registry to edit, no import to add, no build script to touch. On the next `npm test` it is held
to the whole module contract; on the next `npm run build` it exports as its own deliverable.

```
src/modules/<your-id>/
  index.ts            the ONLY required file: default-exports a ModuleConfig
  config/             pure data — no React, no THREE (so tests run in plain Node)
  renderers/          the 3D components
  locales/            en.json, te.json, hi.json
```

`src/modules/loto` and `src/modules/fire-response` are the two procedural worked examples. Copy
whichever is closer to your trade — LOTO for wall-panel work in one bay, fire-response for a hall
you move around in — and change it. `src/modules/villa-30x40-east` is the third example and a
different shape entirely: a walkthrough with no procedure at all. Reading
`src/engine/types/module.ts` once is worth the twenty minutes.

---

## The one hard rule

`index.ts` default-exports a `ModuleConfig`. Everything the engine does comes from that object.
The engine knows about scenes, points, steps, rules, quizzes and scores; it knows nothing about
isolators or extinguishers, and adding your trade must not require it to learn.

```ts
// src/modules/<your-id>/index.ts
import type { ModuleConfig } from '@engine/types/module'
import { MY_BASE } from './config/base'
import { Bench, Machine, Wall } from './renderers/machine'

export const myModule: ModuleConfig = {
  ...MY_BASE,
  scene: { ...MY_BASE.scene, renderers: { wall: Wall, machine: Machine, bench: Bench } },
}

export default myModule
```

Split the config away from the renderers (as both examples do) so the procedure tests can import
the real training content without dragging React and THREE into a test that only cares about
whether skipping the lock kills you.

---

## The minimum viable module

| Field | What it is |
|---|---|
| `id`, `titleKey`, `subtitleKey`, `instituteLineKey` | identity; the last one prints on the score sheet |
| `locales` | `{ en, te, hi }` — all three, same key set, no empty strings |
| `scene.camera` / `.objects` / `.renderers` | the fixed view, what is in it, how to draw it |
| `points` | every clickable thing. The **only** way a trainee can change the world |
| `procedure.initialWorld` / `.steps` / `.rules` | the world, the ordered job, what happens when it goes wrong |
| `quiz`, `scoring` | written questions and the marking |

Everything else is optional and costs nothing when omitted: `features`, `stations`, `navGraph`,
`sceneBounds`, `colliders`, `inventory`, `hazards`, `environment`, `ambient`, `audio`, `tour`,
`scene.fog`, `.environmentHdri`, `.sun`, `.post`, `.exposure`, `.lightShafts`, `.contactShadows`.

---

## When your module is not a procedure

Some modules are not an ordered assessed job at all — a property walkthrough, a showroom, a
machine you are shown rather than tested on. The `features` block says which engine systems to
mount, and anything left OFF is never mounted: not hidden behind a disabled button, not idling.

```ts
features: {
  briefing: false,      // open straight into the scene
  modes: false,         // no Learn / Practice / Test switch
  procedure: false,     // no step engine, no tick, no procedure UI
  consequences: false,  // no rules, no overlay, no arc/alarm FX
  narration: false,     // no Tutor button
  quiz: false,
  scoring: false,       // no marking, no results screen, no attempt history
}
```

Every flag defaults to **on**, so omitting the block entirely is what both trade modules do and
their behaviour is unchanged. `src/modules/villa-30x40-east` is the worked example of the other
setting.

Two things to know when `procedure` is off:

- `procedure.initialWorld`, `quiz` and `scoring` are still required by the type, and should be
  empty and zero. Nothing reads them, but the world is still where renderer state lives.
- Interaction points still work. A point's `effect` is applied on touch — a door opens, a fan
  starts — because that was always the *world* half of a click, separate from the credit half.
  What is gone is anything that could call the click right or wrong.

`validateFeatures()` runs in the contract test and rejects combinations that cannot mean
anything, such as declaring steps under a module whose step engine is off, or a `tour` that
nothing will ever play.

---

## Buildings: the `architecture` block

A module whose scene is a *building* declares it as data instead of writing geometry. See
`src/engine/types/architecture.ts` for the full contract and
`src/modules/villa-30x40-east/config/architecture.ts` for a worked two-storey house.

```ts
architecture: {
  plotNorth: [0, -1],   // unit [x,z] pointing to TRUE north; see below
  levels:   [{ id: 'ground', levelFt: 0, heightFt: 10 }, …],
  walls:    [{ id, level, from: [x,z], to: [x,z], thicknessFt?, heightFt?, baseFt?, material? }],
  openings: [{ id, wallRef, type: 'door'|'window'|'passage', offsetFt, widthFt, heightFt, sillFt? }],
  floors:   [{ id, level, polygon: [[x,z],…], thicknessFt?, material? }],
  ceilings: [ … same shape … ],
  stairs:   [{ id, from: [x,z], direction, widthFt, levelFrom, levelTo, shape?, turn? }],
  rooms:    [{ id, nameKey, level, polygon, dimsFt?, areaSqFt? }],
  materials: { wall: { color, roughness? }, … },
}
```

Declaring it gets you, with no geometry code at all: walls split around their openings, door
leaves and glazing, floor and ceiling slabs, a generated stair with a navigation ramp, **camera
colliders** and **room volumes** ready for hover and placement.

`plotNorth` is the one field the builder never reads. It records which way true north points in
*your* plan coordinates, because a plan sheet is very often not drawn north-up — the villa's is
drawn with west at the top — and everything that does care (a compass overlay, a sun direction,
the words "north-facing") would otherwise each guess separately. Omit it and you are saying the
module has no opinion, not that up is north.

Five things that will save you an afternoon:

**Everything is in FEET.** The builder converts once, on the way out; every number it emits is
metres. There is no second place the conversion could go wrong.

**Walls are centrelines, rooms are finished faces.** That split is why changing a wall thickness
does not silently resize a bedroom, and why `dimsFt` is the number a tape measure would give.

**Openings split walls; nothing is subtracted.** A wall with two windows is emitted as the piers,
sills and lintels that remain around them. That is what keeps the whole builder pure arithmetic
that a headless test can check.

**Doors and passages are collider gaps; windows are not.** A doorway has to be walkable and a
window must never let the camera drift out over its sill, so a window's collider runs the full
height of the wall.

**Read colliders through `collidersOf(config)`**, never `config.colliders` — the derived half
would go missing and a module would pass the sweep test while walking through its own walls.

`validateArchitecture()` runs in the contract test: openings running off the end of a wall or
overlapping each other, doors under the minimum width, slabs sharing a plane over overlapping
ground (z-fighting), stairs that do not go up, and rooms whose stated size disagrees with the
polygon drawn for them.

### Standpoints in a building

Three optional fields on `StationConfig` earn their keep once a module has storeys:

| Field | What it buys |
|---|---|
| `level` | Which storey. Drives the floor switcher, the floor indicator, and the stair traversal — a leg between two levels is walked along the stair's own flights instead of flown through the slab. |
| `bounds` | A tighter interior clamp than `sceneBounds` for this standpoint alone. The scene box is the whole site; leaning inside a 6 ft closet wants the closet. |
| `floorEntry` | Where the floor switcher lands for this level. Without it the switcher takes the first standpoint on the level, which is wrong exactly when that standpoint is a gate or a doorstep. |

Derive them from the architecture rather than typing them twice — see
`src/modules/villa-30x40-east/config/stations.ts`, where every standpoint is a room's centroid
clamped to the room's own box. Move a wall and the standpoint moves with it, instead of ending up
inside the new plaster and failing the sweep test three commits later.

### Hover info

`RoomVolumes` mounts an invisible, inset, back-faced box per room on the storey being stood on.
Point anywhere in a room and you get a card with its name, size and area; point at something
nearer — a tagged object, a piece of placed furniture — and that wins by being closer. Nothing
to declare: a module with `architecture.rooms` gets it.

Every string on a card is a **locale key**, units included. `12′0″ × 12′0″` looks like it needs
no translation until Telugu wants `చ.అడుగులు` for square feet, so numbers stay numbers in
`info.ts` and the bundle owns the punctuation. Build cards with `roomCard()` / `itemCard()`.

### Furnishing: the `placement` block

An empty building can be furnished at runtime. Declare anchors — where a thing goes and what
could go there — and the engine supplies the panel, the snapping, the swap and remove, and an
info card on every placed piece.

```ts
placement: {
  anchors: [{
    id, roomRef, type: 'wall' | 'floor',
    position: [x, z],          // FEET, plan coordinates, the piece's CENTRE
    facing: 'north' | 'south' | 'east' | 'west',
    heightFt,                  // wall anchors: the BASE height a fitter measures
    category, categoryKey,     // one row in the panel; one anchor per category per room
    variants: [{ id, labelKey, model, dimsFt: [w, d, h], params }],
  }],
  renderers: { sofa: Sofa, bed: Bed, … },   // attached in index.ts, not in config
}
```

- **`dimsFt` is `[width, depth, height]`.** Getting this wrong puts a fridge on its side and is
  the single easiest mistake to make here; the contract test checks every variant's corners
  against its room.
- **State is in memory only.** `placementStore` writes nothing to storage, so a reload gives the
  next visitor the empty house. That is deliberate for a showroom.
- **`model` takes a renderer key or a `.glb` URL.** Procedural furniture costs no bytes in a
  single-file build; a vendored CC0 model drops in behind the same variant id later and nothing
  else moves. `validatePlacement` lets a `.glb` through without a renderer for that reason.
- **Instance repeated parts.** Four separate leg meshes per chair took a six-seat dining set to
  41 draw calls on its own. The contract test holds a *fully furnished* house inside the MEDIUM
  budget, which is the case nobody hits by hand and everybody hits eventually.

Placed pieces get an InfoHover card automatically, built from the category, the variant and the
width — nothing to declare.

### Checking a plan against its sheet

```bash
node scripts/plan-render.mjs villa-30x40-east
```

Writes `docs/plans/<module>-<level>.svg` and `.png`: a top-down orthographic projection of the
**built panels**, north up, on a 1 ft grid, with every room labelled and every opening tagged
with its width — plus a printed schedule of room areas and the stair's real riser, going and
pitch. It runs with no browser, no GPU and no display, straight off the pure builder.

### Two things worth getting right the first time

**IDs are forever.** Points, objects, steps and rules are referenced from the procedure, the
violation rules, the tour and (if you use it) the visibility sets. Put them all in a
`config/ids.ts` as `const` objects the way both examples do, so a typo is a compile error rather
than a step that silently never fires.

**Skipping must be possible.** `ProcedureStep.mandatory` defaults to `true` in spirit but the
machine lets a trainee start a later step, and that is deliberate: a simulation that simply
refuses out-of-order clicks can never let anyone skip the lock, so the consequence that teaches
the trade would be unreachable. Punish it with a rule; do not forbid it.

---

## What you get for free

Declare the data and these arrive without any code:

- **Three modes** (Learn guides and blocks, Practice enforces, Test scores), the projector view,
  the freeze control, the printable score sheet, attempt history.
- **Standpoint camera** with collision, bounds and occlusion fade — from `stations` + `colliders`
  + `sceneBounds`. Idle sway, dolly FOV easing and the head-turn lead come with it.
  Mark precision steps `steadyCamera: true` and the sway stops for them.
- **Tutor mode** from `tour` (or derive it from the steps — see `loto/config/tour.ts`).
- **Ambient life** from `ambient`: `rotate`, `oscillate`, `flicker`, `scroll`, `jitter`,
  `particles`. Gate any of it on the world with `when` and ease it with `ramp` to bind the
  environment to your state machine without writing a second one.
- **Audio** from `audio`: looping beds (positional or 2D, world-gated, gain from a world value,
  pitch-ramped) and one-shots keyed to points, rules, steps and travel.
- **Lighting and grounding**: HDRI + one sun, light shafts, contact shadows, per-standpoint
  reflection probes, the tiered post chain, layered material weathering.
- **Quality tiers** LOW→STUDIO with auto-detection and live frame-rate stepping.

Add sounds by extending `scripts/generate-audio.mjs` (synthesised, deterministic, no licences)
and textures via `scripts/fetch-textures.mjs` (CC0 Poly Haven). Keep audio under 3 MB total.

---

## What the tests will demand

`src/modules/contract.test.ts` runs over every discovered module. Your new folder is subject to
all of it the moment it exists:

- a `features` block that mounts everything you authored (and nothing authored for a system you
  switched off);
- locale completeness and parity across en/te/hi, and every `mod.*` key you reference resolving;
- no duplicate ids; every point riding a real object; every renderer key existing; every rule id
  a step names existing;
- `totalStepPoints === scoring.total`, and the procedure actually starting (a module with
  `features.procedure: false` is held to `startExplore` instead);
- every scene-data validator clean (environment, ambient, light shafts, probes, visibility sets);
- **every standpoint keeping the camera out of every collider across its whole yaw/pitch/dolly
  envelope** — this one catches bad collider authoring immediately;
- **every step target visible from at least one standpoint** — the readability audit; no prop of
  yours may stand in a sightline to something the trainee must click;
- the dressing half of the draw-call budget.

Write your own `config/procedure.test.ts` for the trade logic itself (both examples have one):
the happy path passing, and every violation path firing the rule you meant.

---

## Building and shipping

```bash
npm run build              # every module, each to dist/<id>/index.html
npm run build loto         # just one
npm run build:combined     # one bundle carrying all modules, ?module=<id>
npm run build:studio       # also copy the licensed STUDIO assets beside each build
```

Each `dist/<id>/index.html` is a **single self-contained file** — every texture, sound, locale
and the HDRI inlined, no external references at all. That is what makes one file work as a
website asset, an LMS upload, and a double-clicked file off a USB stick in a lab with no network.
A per-module build carries only that trade, so nothing another module owns inflates it.

The budget is 40 MB per file and the build fails if a deliverable exceeds it.

**Proving it stands alone.** `node scripts/serve-dist.mjs <id> 5182` serves the built folder and
logs every request. Open it, use it, and read the log: a correct deliverable requests the
document and nothing else, ever. That is the check that catches an asset which quietly stayed a
URL instead of becoming a data URI.

**Keep `config/` importable by plain Node.** `scripts/plan-render.mjs` reads a module's
architecture with no bundler in front of it, so nothing under `config/` may import an asset —
put anything that does (material tables, audio) in `renderers/` and attach it in `index.ts`, the
same way `scene.renderers` already are.
