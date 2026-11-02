/**
 * Top-down orthographic plan renders, straight from the built architecture.
 *
 *   node scripts/plan-render.mjs villa-30x40-east
 *
 * Writes docs/plans/<module>-<level>.svg and .png, one pair per level.
 *
 * WHY NOT A SCREENSHOT. A screenshot proves the renderer drew something; a
 * projection of the BUILT PANELS proves the building is the shape the config
 * claims, which is the thing being checked against the plan sheet. It also
 * runs with no GPU, no browser and no display, which is the difference
 * between a check that runs every time and one that runs when someone
 * remembers. The projection is the same orthographic transform a top-down
 * camera would apply — down -Y, with -Z up the page so north is up.
 *
 * The builder is pure TypeScript with only relative imports, and Node strips
 * the types on the way in, so there is no build step between the config and
 * this drawing.
 */

import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildArchitecture, FT } from '../src/engine/architecture/build.ts'

const root = fileURLToPath(new URL('..', import.meta.url))
const moduleId = process.argv[2] ?? 'villa-30x40-east'

const { VILLA_ARCHITECTURE } = await import(
  `../src/modules/${moduleId}/config/architecture.ts`
)
const en = (
  await import(`../src/modules/${moduleId}/locales/en.json`, { with: { type: 'json' } })
).default

const config = VILLA_ARCHITECTURE
const built = buildArchitecture(config)

// --- Page geometry ---------------------------------------------------------

const PX_PER_FT = 26
const MARGIN = 70
const planXs = built.panels.flatMap((p) => [p.position[0] / FT, p.position[0] / FT])
const planZs = built.panels.flatMap((p) => [p.position[2] / FT, p.position[2] / FT])
const minX = Math.min(...planXs) - 3
const maxX = Math.max(...planXs) + 3
const minZ = Math.min(...planZs) - 3
const maxZ = Math.max(...planZs) + 3

const W = (maxX - minX) * PX_PER_FT + MARGIN * 2
const H = (maxZ - minZ) * PX_PER_FT + MARGIN * 2

/**
 * Plan → page. East (+X) runs right and south (+Z) runs DOWN, which puts
 * north at the top of the sheet exactly as it is drawn.
 */
const px = (xFt) => MARGIN + (xFt - minX) * PX_PER_FT
const py = (zFt) => MARGIN + (zFt - minZ) * PX_PER_FT

const FILL = {
  exterior: '#3f4650',
  wall: '#5b6470',
  parapet: '#8a93a0',
  glass: '#4da3c7',
  door: '#c07a3e',
  frame: '#8b7355',
  stair: '#9aa4b0',
  floorTile: '#f3f0ea',
  terrace: '#e4ded2',
  ceiling: '#eeeae2',
  floor: '#f0ece4',
}

const esc = (s) => String(s).replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' })[c])
const ft = (v) => {
  const whole = Math.floor(v + 1e-6)
  const inches = Math.round((v - whole) * 12)
  return inches === 0 ? `${whole}'` : inches === 12 ? `${whole + 1}'` : `${whole}'${inches}"`
}

/** One panel as a rotated rectangle on the page. */
function panelRect(p, fill, opacity = 1) {
  const cx = px(p.position[0] / FT)
  const cy = py(p.position[2] / FT)
  const w = (p.size[0] / FT) * PX_PER_FT
  const h = (p.size[2] / FT) * PX_PER_FT
  // The builder's rotationY turns local +X onto the wall direction in a
  // right-handed Y-up frame; on a page with Z running down, that is the same
  // angle with the sign flipped.
  const deg = (-p.rotationY * 180) / Math.PI
  return `<rect x="${(cx - w / 2).toFixed(2)}" y="${(cy - h / 2).toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" fill="${fill}" fill-opacity="${opacity}" transform="rotate(${deg.toFixed(3)} ${cx.toFixed(2)} ${cy.toFixed(2)})" />`
}

function renderLevel(levelId) {
  const parts = []
  parts.push(
    `<rect width="${W}" height="${H}" fill="#ffffff" />`,
    `<g stroke="#e8e8ea" stroke-width="1">`,
  )
  // A one-foot grid, so anything can be measured off the sheet by eye.
  for (let x = Math.ceil(minX); x <= maxX; x++) {
    parts.push(
      `<line x1="${px(x)}" y1="${py(minZ)}" x2="${px(x)}" y2="${py(maxZ)}" ${x % 5 === 0 ? 'stroke="#d5d5da"' : ''} />`,
    )
  }
  for (let z = Math.ceil(minZ); z <= maxZ; z++) {
    parts.push(
      `<line x1="${px(minX)}" y1="${py(z)}" x2="${px(maxX)}" y2="${py(z)}" ${z % 5 === 0 ? 'stroke="#d5d5da"' : ''} />`,
    )
  }
  parts.push(`</g>`)

  // A plan is a horizontal cut through the storey, so the roof over it is not
  // on the sheet. Drawing it greys out every room it covers and makes the
  // comparison against the plan sheet needlessly hard.
  const ceilingIds = new Set((config.ceilings ?? []).map((c) => c.id))
  const onLevel = built.panels.filter((p) => p.level === levelId && !ceilingIds.has(p.sourceId))

  // Slabs first, then rooms, then walls over the top.
  for (const p of onLevel.filter((p) => p.kind === 'slab')) {
    parts.push(panelRect(p, FILL[p.material] ?? '#f2efe9', 0.85))
  }

  for (const room of built.rooms.filter((r) => r.level === levelId)) {
    const points = room.polygon.map(([x, z]) => `${px(x / FT)},${py(z / FT)}`).join(' ')
    parts.push(`<polygon points="${points}" fill="#dfeaf4" fill-opacity="0.55" stroke="#9fb6cc" stroke-width="1" stroke-dasharray="3 3" />`)
  }

  const order = ['slab', 'tread', 'riser', 'landing', 'sill', 'lintel', 'wall', 'pier', 'frame', 'glass', 'doorLeaf']
  for (const kind of order) {
    if (kind === 'slab') continue
    for (const p of onLevel.filter((p) => p.kind === kind)) {
      parts.push(panelRect(p, FILL[p.material] ?? '#6b7480'))
    }
  }

  // Room labels: name, nominal size, area.
  for (const room of built.rooms.filter((r) => r.level === levelId)) {
    const cx = px(room.centroid[0] / FT)
    const cy = py(room.centroid[2] / FT)
    const name = esc(en[room.nameKey] ?? room.nameKey)
    const dims = room.dimsFt ? `${ft(room.dimsFt[0])} × ${ft(room.dimsFt[1])}` : ''
    parts.push(
      `<text x="${cx.toFixed(1)}" y="${(cy - 6).toFixed(1)}" text-anchor="middle" font-family="Segoe UI, sans-serif" font-size="13" font-weight="600" fill="#1d2530">${name}</text>`,
    )
    if (dims) {
      parts.push(
        `<text x="${cx.toFixed(1)}" y="${(cy + 9).toFixed(1)}" text-anchor="middle" font-family="Segoe UI, sans-serif" font-size="11" fill="#4a5666">${dims}</text>`,
      )
    }
    parts.push(
      `<text x="${cx.toFixed(1)}" y="${(cy + (dims ? 23 : 9)).toFixed(1)}" text-anchor="middle" font-family="Segoe UI, sans-serif" font-size="10" fill="#6b7684">${room.areaSqFt.toFixed(0)} sq ft</text>`,
    )
  }

  // Opening tags, so door and window sizes can be checked off the sheet.
  // Positioned from the WALL, not from a furniture panel: a passage has no
  // furniture, and a plan that silently omits its passages is missing the
  // openings most likely to be wrong.
  for (const o of config.openings) {
    const wall = config.walls.find((w) => w.id === o.wallRef)
    if (!wall || wall.level !== levelId) continue
    const dxw = wall.to[0] - wall.from[0]
    const dzw = wall.to[1] - wall.from[1]
    const len = Math.hypot(dxw, dzw) || 1
    const cx = px(wall.from[0] + (dxw / len) * o.offsetFt)
    const cy = py(wall.from[1] + (dzw / len) * o.offsetFt)
    const label = `${o.type === 'window' ? 'W' : o.type === 'door' ? 'D' : 'P'} ${ft(o.widthFt)}`
    parts.push(
      `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="8.5" fill="#ffffff" fill-opacity="0.92" stroke="#c07a3e" stroke-width="1" />`,
      `<text x="${cx.toFixed(1)}" y="${(cy + 3).toFixed(1)}" text-anchor="middle" font-family="Segoe UI, sans-serif" font-size="8" fill="#8a5320">${esc(label)}</text>`,
    )
  }

  // Stair direction arrow.
  for (const stair of built.stairs) {
    const first = stair.segments[0]
    parts.push(
      `<line x1="${px(first.from[0] / FT)}" y1="${py(first.from[2] / FT)}" x2="${px(first.to[0] / FT)}" y2="${py(first.to[2] / FT)}" stroke="#1d2530" stroke-width="2" marker-end="url(#arrow)" />`,
      `<text x="${px(first.from[0] / FT) + 10}" y="${py(first.from[2] / FT) - 6}" font-family="Segoe UI, sans-serif" font-size="10" fill="#1d2530">UP ${stair.steps} risers</text>`,
    )
  }

  // North arrow and the sheet title.
  const nx = W - MARGIN + 14
  parts.push(
    `<line x1="${nx}" y1="${MARGIN + 46}" x2="${nx}" y2="${MARGIN}" stroke="#1d2530" stroke-width="2" marker-end="url(#arrow)" />`,
    `<text x="${nx}" y="${MARGIN + 62}" text-anchor="middle" font-family="Segoe UI, sans-serif" font-size="12" font-weight="700" fill="#1d2530">N</text>`,
    `<text x="${MARGIN}" y="${MARGIN - 34}" font-family="Segoe UI, sans-serif" font-size="20" font-weight="700" fill="#12181f">${esc(en['mod.villa.title'] ?? moduleId)} — ${levelId === 'ground' ? 'Ground Floor' : 'First Floor'}</text>`,
    `<text x="${MARGIN}" y="${MARGIN - 14}" font-family="Segoe UI, sans-serif" font-size="12" fill="#5a6572">Orthographic plan projected from the built geometry. 1 ft grid. Road to the EAST (right).</text>`,
  )

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#1d2530" /></marker></defs>
${parts.join('\n')}
</svg>`
}

// --- Write -----------------------------------------------------------------

const outDir = join(root, 'docs', 'plans')
mkdirSync(outDir, { recursive: true })

let sharp = null
try {
  sharp = (await import('sharp')).default
} catch {
  console.warn('sharp not available — writing SVG only')
}

for (const level of config.levels) {
  const svg = renderLevel(level.id)
  const base = join(outDir, `${moduleId}-${level.id}`)
  writeFileSync(`${base}.svg`, svg, 'utf-8')
  if (sharp) await sharp(Buffer.from(svg)).png().toFile(`${base}.png`)
  console.log(`  docs/plans/${moduleId}-${level.id}.svg${sharp ? ' + .png' : ''}`)
}

// A printed summary is the other half of the check: the numbers the drawing
// is asserting, in a form that can be read against the plan sheet.
console.log('\nRooms as built:')
for (const level of config.levels) {
  const rooms = built.rooms.filter((r) => r.level === level.id)
  const total = rooms.reduce((s, r) => s + r.areaSqFt, 0)
  console.log(`\n  ${level.id.toUpperCase()}`)
  for (const room of rooms) {
    const name = (en[room.nameKey] ?? room.nameKey).padEnd(20)
    const dims = room.dimsFt ? `${ft(room.dimsFt[0])} × ${ft(room.dimsFt[1])}`.padEnd(16) : ''.padEnd(16)
    console.log(`    ${name} ${dims} ${room.areaSqFt.toFixed(1).padStart(7)} sq ft`)
  }
  console.log(`    ${'CARPET TOTAL'.padEnd(20)} ${''.padEnd(16)} ${total.toFixed(1).padStart(7)} sq ft`)
}

for (const stair of built.stairs) {
  console.log(
    `\nStair ${stair.id}: ${stair.steps} risers of ${(stair.riser / FT * 12).toFixed(2)}" ` +
      `on goings of ${(stair.going / FT * 12).toFixed(2)}", rise ${(stair.rise / FT).toFixed(2)} ft`,
  )
  for (const s of stair.segments) {
    const run = Math.hypot(s.to[0] - s.from[0], s.to[2] - s.from[2])
    const pitch = s.landing ? 0 : (Math.atan2(s.to[1] - s.from[1], run) * 180) / Math.PI
    console.log(
      `  ${s.landing ? 'landing' : 'flight '} run ${(run / FT).toFixed(2)} ft, pitch ${pitch.toFixed(1)}°`,
    )
  }
}

const issues = built.panels.length
console.log(`\n${issues} panels, ${built.colliders.length} colliders, ${built.rooms.length} rooms.`)
