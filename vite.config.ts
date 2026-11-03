import { defineConfig } from 'vitest/config'
import type { Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { fileURLToPath, URL } from 'node:url'
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url))

/**
 * Every trade module in the tree: a directory under src/modules with an
 * index.ts. Discovery rather than a hand-kept list, so adding a module is
 * creating its folder and nothing else.
 */
export function discoverModules(): string[] {
  const root = here('./src/modules')
  return readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(root, entry.name, 'index.ts')))
    .map((entry) => entry.name)
    .sort()
}

/**
 * `virtual:modules` — the build's module list, resolved at build time.
 *
 * With MODULE set, it imports that trade alone, so a single-module bundle
 * carries no other trade's locales, textures or audio. Without it (dev, or a
 * combined build) it imports every discovered module.
 */
function modulesPlugin(only?: string): Plugin {
  const VIRTUAL = 'virtual:modules'
  const RESOLVED = '\0virtual:modules'
  return {
    name: 'iti-modules',
    resolveId(id) {
      return id === VIRTUAL ? RESOLVED : null
    },
    load(id) {
      if (id !== RESOLVED) return null
      const ids = only ? [only] : discoverModules()
      const imports = ids
        .map((moduleId, i) => `import m${i} from '@modules/${moduleId}'`)
        .join('\n')
      const list = ids.map((_, i) => `m${i}`).join(', ')
      return `${imports}\nexport const ALL_MODULES = [${list}]\n`
    },
  }
}

/**
 * The build produces ONE self-contained index.html per module.
 *
 * A normal Vite build emits `<script type="module" src="./assets/...">`, and
 * Chrome refuses to load module scripts over file:// — so a double-clicked
 * dist/index.html would show a blank page. Inlining everything sidesteps that:
 * each deliverable is a single file that runs off a USB stick in an ITI
 * computer lab, and drops onto a website as one static asset.
 *
 * MODULE=<id> builds that trade alone into dist/<id>/index.html.
 * Unset builds every module together into dist/ (the `?module=` switcher).
 */
/**
 * DEV ONLY: let the running page save a frame to disk.
 *
 * POST a data URL to /__frame?name=foo and it lands in docs/shots/foo.png.
 *
 * This exists because the app is a canvas, and the thing worth checking about
 * a canvas is what it looks like. The tooling that drives this browser cannot
 * always composite a screenshot — it renders on demand and stops running a
 * frame loop when it is not on screen — and a walkthrough whose acceptance
 * gate is "show me the south-east view" cannot be signed off from a triangle
 * count. The page can always read its own canvas back; this gives it somewhere
 * to put the result.
 *
 * `apply: 'serve'` keeps it out of every build. Nothing ships.
 */
function frameGrabPlugin(): Plugin {
  return {
    name: 'frame-grab',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__frame', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405
          return res.end()
        }
        const name = (new URL(req.url ?? '', 'http://x').searchParams.get('name') ?? 'frame')
          .replace(/[^a-z0-9._-]/gi, '')
        let body = ''
        req.on('data', (chunk) => {
          body += chunk
        })
        req.on('end', () => {
          const base64 = body.slice(body.indexOf(',') + 1)
          const dir = here('./docs/shots')
          mkdirSync(dir, { recursive: true })
          writeFileSync(join(dir, `${name}.png`), Buffer.from(base64, 'base64'))
          res.statusCode = 204
          res.end()
        })
      })
    },
  }
}

export default defineConfig(() => {
  const only = process.env.MODULE
  if (only && !discoverModules().includes(only)) {
    throw new Error(`MODULE=${only} is not a module in src/modules`)
  }

  return {
    base: './',
    // .hdr environment maps ride the same inline-as-data-URI path as textures.
    assetsInclude: ['**/*.hdr'],
    plugins: [react(), viteSingleFile(), modulesPlugin(only), frameGrabPlugin()],
    resolve: {
      alias: {
        '@engine': here('./src/engine'),
        '@modules': here('./src/modules'),
        '@assets': here('./src/assets'),
      },
    },
    build: {
      target: 'es2020',
      outDir: only ? `dist/${only}` : 'dist',
      emptyOutDir: true,
      // Textures have to become data URIs, not separate files: Chrome blocks
      // XHR/fetch for a texture over file://, so a dist/ folder with sidecar
      // images would render untextured off a USB stick.
      assetsInlineLimit: 4 * 1024 * 1024,
      chunkSizeWarningLimit: 8000,
    },
    test: {
      globals: true,
      environment: 'node',
      include: ['src/**/*.test.ts', 'generator/**/*.test.ts'],
    },
  }
})
