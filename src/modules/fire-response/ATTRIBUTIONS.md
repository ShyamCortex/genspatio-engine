# Fire Emergency Response — asset attributions

## Textures

All texture sets are from [Poly Haven](https://polyhaven.com), **CC0 1.0
(public domain)** — no attribution legally required, credited anyway. They are
fetched at build time by `scripts/fetch-textures.mjs`, downscaled to 512 px,
and committed under `src/assets/textures/` (see the ATTRIBUTION.md there for
the full list). This module uses:

| Set | Poly Haven id | Author(s) | Used for |
| --- | --- | --- | --- |
| Concrete Floor Painted | `concrete_floor_painted` | Rob Tuytel | hall floor |
| Grey Plaster | `grey_plaster` | Rob Tuytel | walls |
| Metal Plate | `metal_plate` | Rob Tuytel | bench top, trusses (galvanised tint), shutter, steel parts |
| Painted Metal Shutter | `painted_metal_shutter` | D. Barresi, R. Cilliers, C. Baglioni | panel, cylinders, call point, walkway lines, roof deck |
| Rubber Tiles | `rubber_tiles` | Rob Tuytel | bench matting |

## Environment map

**Machine Shop 01** (`machine_shop_01`, 1K HDRI) — Sergej Majboroda, via Poly
Haven, CC0. The scene's image-based lighting; inlined as a data URI in the
single-file build (~1.7 MB). 1K rather than the brief's 2K: a 2K .hdr is
5–8 MB, which busts both the 3 MB env budget and the base64 inline tax, and
prefiltered through PMREM the difference is invisible on the target hardware.

No true galvanised-steel set exists on Poly Haven; galvanised surfaces are the
Metal Plate set with a zinc tint and adjusted gloss.

## Geometry

All geometry is procedural (bevelled primitives built in code) — there are no
downloaded models in this module. Colour-coding of the four extinguishers
follows the Indian rack conventions trainees will meet in life (IS 15683
construction, IS 2190 selection): red bodies; cream band foam, black band CO2,
blue band dry powder; horn on the CO2 in place of a gauge.

## Audio

Two layers, neither downloaded:

- **UI tones** are synthesised at runtime by the engine (`engine/audio/sfx.ts`).
- **Beds and event sounds** (hall ambience, fan, conveyor, fire crackle,
  discharge hiss, clank, latch, pin pull, footsteps, alarm bell) are mono
  ogg/vorbis files procedurally synthesised — deterministically — by
  `scripts/generate-audio.mjs` and vendored under `src/assets/audio/`
  (~176 KB total against the 3 MB audio budget; see the ATTRIBUTION.md
  there). Self-authored, so no external licence applies.

## Why no glTF / Draco / KTX2

The commissioning brief allowed Draco-compressed glTF and KTX2 textures. The
deliverable, however, is a **single self-contained `dist/index.html` that must
open from `file://` on a USB stick** — and Chrome blocks `fetch`/XHR (which
glTF loaders and the Draco/KTX2 decoders rely on) for `file://` pages. Runtime
model loading would therefore break the one non-negotiable constraint. The
module instead follows the same recipe as the LOTO module: procedural bevelled
geometry plus inlined CC0 PBR textures. The engine's environment layer does
support vendored `.glb` props (with Draco decoders under `assets/draco/`) for
deployments served over HTTP, but this module deliberately ships without any.

Total module asset weight: shares the ~1.1 MB repo texture pool; well inside
the 25 MB budget.
