/**
 * What is actually rendering this.
 *
 * Reported rather than assumed: on the machines this ships to, "WebGL 2" is the
 * honest answer, and claiming otherwise on a badge would be the kind of thing a
 * training officer's IT department checks.
 */

import * as THREE from 'three'

export function rendererBackend(gl: THREE.WebGLRenderer): {
  api: string
  device: string
  webgpuAvailable: boolean
} {
  const context = gl.getContext()
  let device = ''
  try {
    const debugInfo = context.getExtension('WEBGL_debug_renderer_info')
    if (debugInfo) {
      device = String(context.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) ?? '')
    }
  } catch {
    /* the extension is blocked in some privacy configurations */
  }

  return {
    api: gl.capabilities.isWebGL2 ? 'WebGL 2' : 'WebGL 1',
    device,
    webgpuAvailable:
      typeof navigator !== 'undefined' && 'gpu' in navigator && navigator.gpu !== undefined,
  }
}
