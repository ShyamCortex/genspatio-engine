# 30×40 East-Facing Villa — asset attributions

Every asset this module carries, and where it came from. The texture and HDRI credits below
are the ones `scripts/fetch-textures.mjs` wrote into `src/assets/textures/ATTRIBUTION.md`, which
is the generated source of truth. The module builds to a single
self-contained `dist/villa-30x40-east/index.html` with no external references at all, so
everything listed here is inlined into that file.

---

## 3D geometry

**None vendored. All geometry is procedural.** Textures, the sky and audio are covered below.

| What | Source |
|---|---|
| The building — walls, openings, door leaves, glazing, slabs, stair | Generated at runtime by the engine's `ArchitectureBuilder` from `config/architecture.ts`. No mesh files. |
| The site — ground, plinth, path, compound wall, road | `renderers/site.tsx`, parametric boxes. |
| Furniture — TV, console, sofa, coffee table, dining set, fridge, counter, bed, wardrobe, shelving, terrace seating | `renderers/furniture.tsx`, parametric. Each renderer is handed a variant's bounding box in metres and fills it. |

This follows the pattern of the two trade modules, which are also procedural end to end. The
reasons are the same here:

- The single-file build inlines every byte as a data URI against a 40 MB budget. Procedural
  geometry costs zero bytes; this module's whole deliverable is under 1.5 MB.
- There is no Draco or KTX2 compression pipeline in this repo to process a downloaded pack with.
- Parametric furniture makes variants nearly free: a 43″ TV and a 65″ TV are the same code with
  different numbers, which is what the placement system needs.

### If you want real CC0 models instead

The engine does not care which you use. `VariantDef.model` accepts **either** a key into
`placement.renderers` **or** a vendored `.glb` URL, and `validatePlacement` deliberately lets a
`.glb` through without a renderer because the loader owns that path. So:

1. Source from Quaternius, Kenney, or Poly Pizza (all CC0).
2. Vendor under `src/assets/villa/`, Draco-compress the geometry and KTX2 the textures.
3. Change `model: 'sofa'` to `model: 'assets/villa/sofa.glb'` on that variant. Nothing else moves.
4. Add a row to the table above with the model name, author, source URL and licence.

Keep the deliverable under 40 MB — the build fails above it.

---

## Textures

All from **[Poly Haven](https://polyhaven.com), CC0 1.0 (public domain)** — no attribution is
legally required; they are credited anyway. Downloaded at build time by
`scripts/fetch-textures.mjs`, downscaled to 512 px and committed. Each set is three maps: `_diff`
(base colour), `_nor` (OpenGL normal) and `_arm` (AO / roughness / metalness packed into R / G / B).

| Material key | Poly Haven set | Author | Used for |
|---|---|---|---|
| `floorTile`, `stair` | Floor Tiles 02 (`floor_tiles_02`) | Rob Tuytel | living, dining, kitchen, passage, stair |
| `floorWood` | Laminate Floor 02 (`laminate_floor_02`) | Dario Barresi, Charlotte Baglioni | both bedrooms |
| `floorBath`, `wallBath` | Marble 01 (`marble_01`) | Rob Tuytel | both toilets, floor and wall tiling |
| `exterior`, `parapet`, `terrace` | Beige Wall 001 (`beige_wall_001`) | Dimitrios Savva, Rico Cilliers | external plaster, parapet, terrace screed |
| `wall`, `ceiling` | Grey Plaster (`grey_plaster`) | Rob Tuytel | interior walls and soffits (shared with fire-response) |
| — (site) | Grass Medium 01 (`grass_medium_01`) | Rob Tuytel, Rico Cilliers | the garden strip and surrounding ground |
| — (site) | Asphalt 04 (`asphalt_04`) | Jenelle van Heerden, Sergej Majboroda | the road beyond the gate |

Tiling is declared in **metres per tile** (`ArchMaterialDef.tileM`), not repeat counts; the
architecture layer scales every face's UVs by that face's own size so texel density matches
across a wall, a pier and a window reveal.

**KTX2 is not used.** The brief asked for it and it would genuinely help texture memory on a 4 GB
integrated machine, but there is no Basis transcoder or encoder in this repo and adding the
pipeline is its own piece of work. The maps are 512 px JPEG, inlined as data URIs.

---

## Environment map

| Asset | Source | Author | Licence |
|---|---|---|---|
| Syferfontein 1d Clear (Pure Sky), 1K HDRI (`syferfontein_1d_clear_puresky`) | [Poly Haven](https://polyhaven.com) | Greg Zaal, Jarod Guest | CC0 1.0 |

Chosen as a **pure sky**: it carries no ground geometry, so the same map can be both the
image-based light and the visible backdrop over the module's own ground plane. A location HDRI
would bring its own horizon at the wrong height. Sunrise-to-sunset and clear, which is what an
east-facing house at morning needs.

---

## Audio

Procedurally synthesised by `scripts/generate-audio.mjs` — deterministic, self-authored, no
third-party material and therefore **no external licence**. The script reproducing the bytes
exactly is the provenance record.

| File | What |
|---|---|
| `ambience-morning.ogg` | 2D bed: slow air, distant road with two passing vehicles, sparse bird calls (swept whistles with fast attacks) |
| `ceiling-fan.ogg` | Positional: blade-pass whoosh over a quiet motor, gated and pitch-ramped on the fan's world flag |

---

## Fonts and icons

The UI uses the engine's own stack — system fonts and inline SVG icons drawn in
`src/engine/ui/icons.tsx`. Nothing third-party.

---

## Licence summary

| Category | Source | Licence |
|---|---|---|
| Geometry (building, site, furniture) | original, procedural | this repository |
| Textures (7 sets) | Poly Haven | CC0 1.0 |
| Sky HDRI | Poly Haven | CC0 1.0 |
| Audio | synthesised by `scripts/generate-audio.mjs` | none — self-authored |
| Fonts and icons | engine, system fonts + inline SVG | this repository |

**Any asset added later must be CC0** (Kenney, Quaternius, Poly Pizza, ambientCG, Poly Haven) and
must be recorded above before it ships.

## Phase 2 — navigation

### Code

**three-mesh-bvh** v0.7.8 — MIT License, © 2020 Garrett Johnson.
<https://github.com/gkjohnson/three-mesh-bvh>

Vendored as an npm dependency and bundled into the offline build. It indexes
the scene's own triangles so the capsule collides with the geometry that is
actually drawn: walls, stair treads, a door leaf standing open across a
threshold, and — once Phase 4 lands them — imported CC0 furniture that is not
boxes. The engine already derives axis-aligned colliders from wall runs, and
for this rectilinear plan those are exact and free, but they are only walls.

### Audio

The door latch reuses `src/assets/audio/latch-heavy.ogg`, already vendored and
already credited in `src/assets/audio/ATTRIBUTION.md`. No new audio was added:
every door in this house is the same door, so it is one file played positionally
at whichever leaf moved.
