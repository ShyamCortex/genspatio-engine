/**
 * Build the deliverables — one self-contained folder per trade module.
 *
 *   node scripts/build.mjs                 every module, separately
 *   node scripts/build.mjs loto            just that one
 *   node scripts/build.mjs --combined      one bundle carrying all modules,
 *                                          switched by ?module=<id>
 *   node scripts/build.mjs --studio        also copy the licensed STUDIO
 *                                          assets beside each build
 *
 * Each module lands in `dist/<id>/index.html`: a single file with every
 * texture, sound and locale inlined, no server and no network needed. Drop
 * one on a website, open one off a USB stick — same file either way.
 *
 * STUDIO's 4K environment map is 27MB and lives OUTSIDE the html, so it is
 * opt-in: without --studio the export is web-sized and the studio tier
 * quietly falls back to the bundled 1K map.
 */

import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { discoverModules } from '../vite.config.ts'

const root = fileURLToPath(new URL('..', import.meta.url))
const args = process.argv.slice(2)
const combined = args.includes('--combined')
const withStudio = args.includes('--studio')
const requested = args.filter((a) => !a.startsWith('--'))

const available = discoverModules()
for (const id of requested) {
  if (!available.includes(id)) {
    console.error(`No such module: ${id}\nAvailable: ${available.join(', ')}`)
    process.exit(1)
  }
}

// Vite's own entry, run on this Node — no npx, no shell, so nothing about
// the arguments depends on the platform's quoting rules.
const viteBin = join(root, 'node_modules', 'vite', 'bin', 'vite.js')

const vite = (env) =>
  execFileSync(process.execPath, [viteBin, 'build'], {
    cwd: root,
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'inherit'],
  })

const mb = (bytes) => `${(bytes / 1048576).toFixed(2)} MB`

const copyStudio = (into) => {
  const from = join(root, 'studio-assets')
  if (!existsSync(from)) {
    console.warn('  (no studio-assets/ to copy — skipping)')
    return
  }
  const to = join(into, 'studio')
  mkdirSync(to, { recursive: true })
  cpSync(from, to, { recursive: true })
  const size = readdirSync(to).reduce((sum, f) => sum + statSync(join(to, f)).size, 0)
  console.log(`  + studio/ ${mb(size)}`)
}

const rows = []

if (combined) {
  console.log('Building combined bundle (all modules, ?module=<id>)…')
  vite({ MODULE: '' })
  const out = join(root, 'dist')
  if (withStudio) copyStudio(out)
  rows.push(['dist/index.html', statSync(join(out, 'index.html')).size])
} else {
  const targets = requested.length > 0 ? requested : available
  for (const id of targets) {
    console.log(`Building ${id}…`)
    vite({ MODULE: id })
    const out = join(root, 'dist', id)
    if (withStudio) copyStudio(out)
    rows.push([`dist/${id}/index.html`, statSync(join(out, 'index.html')).size])
  }
}

console.log('\nDeliverables:')
for (const [path, size] of rows) console.log(`  ${path.padEnd(34)} ${mb(size)}`)

// The LITE bundle budget from the brief: one HTML file under 40MB.
const over = rows.filter(([, size]) => size > 40 * 1048576)
if (over.length > 0) {
  console.error(`\nBUDGET EXCEEDED (40MB): ${over.map(([p]) => p).join(', ')}`)
  process.exit(1)
}
