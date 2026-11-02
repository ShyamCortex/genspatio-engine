/**
 * Pull CC0 PBR texture sets from the Poly Haven CDN and bake them into the repo.
 *
 * This runs at BUILD TIME, never at runtime. The whole point of the deliverable
 * is that it works off a USB stick in an ITI computer lab with no network, so
 * fetching textures when the page opens is not an option. Run this once, commit
 * what it writes, and the app stays offline forever after.
 *
 *   node scripts/fetch-textures.mjs
 *
 * Everything on Poly Haven is CC0 (public domain). ATTRIBUTION.md is written
 * alongside the files anyway, because a sales demo shown to a government
 * institute should be able to say where its assets came from.
 */

import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = join(HERE, '..', 'src', 'assets', 'textures')

/** Smallest resolution Poly Haven publishes; we downscale further ourselves. */
const SOURCE_RES = '1k'

/**
 * 512 px is the sweet spot for the TRAINING modules. Those surfaces are seen
 * at a distance on a projector, not up close, and every kilobyte is inlined as
 * base64 into a single HTML file that has to open off a memory stick.
 *
 * The villa is different and says so per set. It is shown to a buyer on a good
 * screen, at arm's length, standing on the floor being sold — and a 512 px
 * floor at that distance is a blur with a grout line in it. Its hero surfaces
 * take `px: 1024`, which is the brief's floor for them, and pay for it.
 */
const TARGET_PX = 512

/**
 * `arm` packs ambient-occlusion, roughness and metalness into R, G and B. Three
 * reads exactly those channels for aoMap / roughnessMap / metalnessMap, so one
 * download does the work of three.
 */
const MAPS = [
  { api: 'Diffuse', suffix: 'diff', srgb: true },
  { api: 'nor_gl', suffix: 'nor', srgb: false },
  { api: 'arm', suffix: 'arm', srgb: false },
]

const SETS = [
  { id: 'metal_plate', name: 'metal' },
  { id: 'painted_metal_shutter', name: 'painted' },
  { id: 'brushed_concrete', name: 'concrete' },
  { id: 'rusty_metal_04', name: 'rusty' },
  // The fire-response workshop: a painted shop floor and plastered walls, so
  // the two modules read as different rooms of the same institute.
  { id: 'concrete_floor_painted', name: 'floorpaint' },
  { id: 'grey_plaster', name: 'plaster' },
  // Rubber matting for the bench area and conveyor belt.
  { id: 'rubber_tiles', name: 'rubber' },

  /**
   * --- The villa, matched to the plan's own palette.
   *
   * HERO SURFACES take 1024: the hall floor you stand on, the bedroom floors,
   * the terracotta terrace and the façade. Everything else stays at 512.
   *
   * Interior walls reuse `plaster` above and the storage screed reuses
   * `concrete`; there is no reason for a second grey and every reason not to
   * pay for one twice.
   */
  // The hall, kitchen and stair lobby: a large-format tile with a visible
  // grout grid, laid SQUARE. The obvious candidate, `interior_tiles`, is laid
  // on the diagonal and the coloured sheet is emphatically not — a diamond
  // floor reads as a different house.
  { id: 'floor_tiles_04', name: 'halltile', px: 1024 },
  // The toilets: the same square tile as before, tinted pale blue in the
  // material table rather than downloaded twice in two colours.
  { id: 'floor_tiles_02', name: 'tile' },
  { id: 'laminate_floor_02', name: 'woodfloor', px: 1024 }, // bedrooms, light oak
  // Terrace, porch, apron and the stair's brown treads.
  { id: 'brown_floor_tiles', name: 'terracotta', px: 1024 },
  // The toilets: a small ceramic mosaic, tinted pale blue in the material
  // table. Marble was here before and read as a hotel lobby, not a bathroom.
  { id: 'floor_tiles_09', name: 'bathtile' },
  { id: 'beige_wall_001', name: 'exterior', px: 1024 }, // façade plaster
  { id: 'grass_medium_01', name: 'grass' },       // the garden strip
  { id: 'asphalt_04', name: 'asphalt' },          // the road beyond the gate
]

/**
 * The environment map: a real machine shop, 1K. Three's PMREM prefilters it
 * at load, and at 1K the .hdr stays ~2MB — it has to inline as a data URI in
 * the single-file build, so every megabyte is felt twice (base64 tax).
 */
const HDRIS = [
  { id: 'machine_shop_01', res: '1k' },
  /**
   * The villa's sky. A PURE SKY on purpose: it carries no ground geometry, so
   * it can be both the image-based light AND the visible backdrop over a real
   * ground plane, which a location HDRI cannot. Sunrise-to-sunset, clear and
   * high contrast — a low warm sun is the whole point of an east-facing house
   * at morning.
   */
  { id: 'syferfontein_1d_clear_puresky', res: '1k' },
]

async function getJson(url) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`)
  return res.json()
}

async function getBuffer(url) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`)
  return Buffer.from(await res.arrayBuffer())
}

/** Walk the files payload, which nests as map -> resolution -> format. */
function pickUrl(files, mapName) {
  const map = files[mapName]
  if (!map) return null
  const res = map[SOURCE_RES] ?? map[Object.keys(map)[0]]
  if (!res) return null
  const format = res.jpg ?? res.png ?? res[Object.keys(res)[0]]
  return format?.url ?? null
}

async function main() {
  await mkdir(OUT, { recursive: true })
  const written = []
  const credits = []

  for (const set of SETS) {
    const info = await getJson(`https://api.polyhaven.com/info/${set.id}`)
    const files = await getJson(`https://api.polyhaven.com/files/${set.id}`)
    credits.push({
      name: set.name,
      id: set.id,
      title: info.name ?? set.id,
      authors: Object.keys(info.authors ?? {}).join(', '),
    })

    for (const map of MAPS) {
      const url = pickUrl(files, map.api)
      if (!url) {
        console.warn(`  ! ${set.id}: no "${map.api}" map, skipping`)
        continue
      }

      const raw = await getBuffer(url)
      const px = set.px ?? TARGET_PX
      const pipeline = sharp(raw).resize(px, px, { fit: 'cover' })
      // Normal maps carry geometry in their colour channels, so they get a
      // higher quality and no chroma subsampling — artefacts there show up as
      // visible dents in the lighting.
      const encoded = map.srgb
        ? await pipeline.jpeg({ quality: 78, mozjpeg: true }).toBuffer()
        : await pipeline.jpeg({ quality: 88, chromaSubsampling: '4:4:4', mozjpeg: true }).toBuffer()

      const file = `${set.name}_${map.suffix}.jpg`
      await writeFile(join(OUT, file), encoded)
      written.push({ file, kb: Math.round(encoded.length / 1024) })
      console.log(`  ${file.padEnd(22)} ${String(Math.round(encoded.length / 1024)).padStart(4)} kB`)
    }
  }

  // --- HDRI environment maps ----------------------------------------------
  const ENV_OUT = join(HERE, '..', 'src', 'assets', 'env')
  await mkdir(ENV_OUT, { recursive: true })
  for (const hdri of HDRIS) {
    const info = await getJson(`https://api.polyhaven.com/info/${hdri.id}`)
    const files = await getJson(`https://api.polyhaven.com/files/${hdri.id}`)
    credits.push({
      name: `env/${hdri.id}`,
      id: hdri.id,
      title: `${info.name ?? hdri.id} (HDRI, ${hdri.res})`,
      authors: Object.keys(info.authors ?? {}).join(', '),
    })
    const url = files?.hdri?.[hdri.res]?.hdr?.url
    if (!url) {
      console.warn(`  ! ${hdri.id}: no ${hdri.res} .hdr, skipping`)
      continue
    }
    const raw = await getBuffer(url)
    const file = `${hdri.id}_${hdri.res}.hdr`
    await writeFile(join(ENV_OUT, file), raw)
    written.push({ file, kb: Math.round(raw.length / 1024) })
    console.log(`  env/${file.padEnd(24)} ${String(Math.round(raw.length / 1024)).padStart(5)} kB`)
  }

  const total = written.reduce((sum, w) => sum + w.kb, 0)
  console.log(`\n${written.length} assets, ${total} kB total`)

  await writeFile(
    join(OUT, 'ATTRIBUTION.md'),
    [
      '# Texture attribution',
      '',
      'All texture sets below are from [Poly Haven](https://polyhaven.com) and are',
      'released under **CC0 1.0 (public domain)** — no attribution is legally required.',
      'They are credited here anyway.',
      '',
      'Downloaded at build time by `scripts/fetch-textures.mjs`, downscaled and',
      'committed to this repository. The application makes no network requests',
      'at runtime.',
      '',
      `Most sets are ${TARGET_PX}px. The villa's hero surfaces — the hall floor, the`,
      'bedroom floors, the terracotta and the façade — are 1024px, because they',
      'are seen at arm.s length on a good screen rather than across a room on a',
      'projector, and a 512px floor at that distance is a blur with a grout line',
      'in it. Each set says which it is in `SETS`.',
      '',
      ...credits.map((c) => `- **${c.title}** (\`${c.id}\`) — ${c.authors || 'Poly Haven'}`),
      '',
      'Each set provides three maps: `_diff` (base colour), `_nor` (OpenGL-convention',
      'normal) and `_arm` (ambient occlusion / roughness / metalness packed into R / G / B).',
      '',
    ].join('\n'),
  )
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
