/**
 * Serve a built deliverable, so it can be checked the way it will be used.
 *
 *   node scripts/serve-dist.mjs villa-30x40-east 5182
 *
 * The whole claim of this build is that `dist/<id>/index.html` is ONE file
 * that needs nothing else — no server config, no sibling assets, no network
 * after it loads. That claim is only worth anything if somebody tests it, and
 * testing it needs an origin: a browser will not run a page's JavaScript the
 * same way over file:// as over http://, and the network log is the evidence.
 *
 * So this is deliberately the dumbest possible static server. It serves the
 * dist folder and NOTHING else, and it logs every request it receives — which
 * is the measurement. A correct deliverable produces exactly one line.
 */

import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, normalize, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const moduleId = process.argv[2] ?? 'villa-30x40-east'
const port = Number(process.argv[3] ?? 5182)
const dir = join(ROOT, 'dist', moduleId)

if (!existsSync(join(dir, 'index.html'))) {
  console.error(`No build at dist/${moduleId}/index.html — run: npm run build ${moduleId}`)
  process.exit(1)
}

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.hdr': 'image/vnd.radiance',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.ogg': 'audio/ogg',
}

let served = 0

createServer((req, res) => {
  const url = (req.url ?? '/').split('?')[0]
  // Normalise and re-resolve, so nothing outside the dist folder is reachable.
  const path = resolve(join(dir, normalize(url === '/' ? '/index.html' : url)))
  const inside = path.startsWith(resolve(dir))
  const ok = inside && existsSync(path) && statSync(path).isFile()

  served++
  console.log(`${String(served).padStart(3)}  ${res.statusCode = ok ? 200 : 404}  ${url}`)

  if (!ok) {
    res.end('not found')
    return
  }
  res.setHeader('content-type', TYPES[extname(path)] ?? 'application/octet-stream')
  createReadStream(path).pipe(res)
}).listen(port, () => {
  const size = statSync(join(dir, 'index.html')).size
  console.log(`dist/${moduleId}/index.html  ${(size / 1048576).toFixed(2)} MB`)
  console.log(`http://localhost:${port}/`)
  console.log('Every request below is a request the deliverable made. There should be one.')
})
