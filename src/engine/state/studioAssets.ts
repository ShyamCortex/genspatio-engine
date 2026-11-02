/**
 * The STUDIO asset manifest — the heavyweight files that live BESIDE the
 * single-file build (`studio/` next to index.html), never inside it.
 *
 * LITE/MEDIUM/HIGH must run from one HTML file over file:// with the network
 * cable out; STUDIO targets a licensed, installed machine that can fetch a
 * sibling directory over http. A missing or unreachable manifest is not an
 * error — it means "no studio assets here", and the scene keeps its bundled
 * 1K map at studio settings. Graceful, quiet, and honest about what it has.
 */

export interface StudioManifest {
  version: number
  /** Filename of the 4K equirect .hdr inside studio/. */
  hdri?: string
}

let manifestPromise: Promise<StudioManifest | null> | null = null

export function loadStudioManifest(): Promise<StudioManifest | null> {
  if (!manifestPromise) {
    manifestPromise = fetch('studio/manifest.json')
      .then((response) => (response.ok ? (response.json() as Promise<StudioManifest>) : null))
      .catch(() => null)
  }
  return manifestPromise
}

/** URL of the studio HDRI relative to index.html, or null if unavailable. */
export async function studioHdriUrl(): Promise<string | null> {
  const manifest = await loadStudioManifest()
  return manifest?.hdri ? `studio/${manifest.hdri}` : null
}
