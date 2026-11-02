/**
 * Printed matter, painted onto canvases at load — the labels, plates and
 * stickers that make industrial kit read as owned and administered rather
 * than freshly modelled. Deterministic: fixed coordinates, no randomness,
 * cached one texture per kind.
 *
 * Language note: plate text is deliberately pictorial (bands, rules, symbol
 * shapes) plus the one word DANGER, which is standard English signage on
 * Indian plant equipment. Nothing here is text the trainee must READ to act —
 * that all lives in the localised DOM.
 */

import * as THREE from 'three'
import { planeGeometry } from '@engine/scene/geometry'

type DecalKind = 'dangerTag' | 'nameplate' | 'schedule' | 'shock' | 'permit'

const cache = new Map<DecalKind, THREE.CanvasTexture>()

function makeCanvas(w: number, h: number): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  return canvas.getContext('2d')
}

function finish(kind: DecalKind, ctx: CanvasRenderingContext2D): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(ctx.canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  cache.set(kind, texture)
  return texture
}

/** Faint pseudo-text: line rules of varying length, never legible words. */
function rules(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  rows: number,
  gap: number,
  color: string,
) {
  ctx.fillStyle = color
  const widths = [0.94, 0.72, 0.88, 0.5, 0.81, 0.66, 0.9, 0.44]
  for (let i = 0; i < rows; i++) {
    ctx.fillRect(x, y + i * gap, w * widths[i % widths.length], Math.max(2, gap * 0.28))
  }
}

export function decalTexture(kind: DecalKind): THREE.CanvasTexture | null {
  const hit = cache.get(kind)
  if (hit) return hit

  if (kind === 'dangerTag') {
    const ctx = makeCanvas(256, 384)
    if (!ctx) return null
    ctx.fillStyle = '#f7f5ee'
    ctx.fillRect(0, 0, 256, 384)
    // Red header band with the word that is the whole point of the tag.
    ctx.fillStyle = '#c62828'
    ctx.fillRect(0, 42, 256, 88)
    ctx.fillStyle = '#ffffff'
    ctx.font = 'bold 52px Arial, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('DANGER', 128, 105)
    ctx.fillStyle = '#1c1c1c'
    ctx.font = 'bold 20px Arial, sans-serif'
    ctx.fillText('DO NOT OPERATE', 128, 168)
    rules(ctx, 30, 200, 196, 5, 26, '#3a3a3a')
    // Signature rule and the eyelet hole.
    ctx.fillRect(30, 344, 196, 3)
    ctx.fillStyle = '#9aa0a4'
    ctx.beginPath()
    ctx.arc(128, 20, 11, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#f7f5ee'
    ctx.beginPath()
    ctx.arc(128, 20, 6, 0, Math.PI * 2)
    ctx.fill()
    return finish(kind, ctx)
  }

  if (kind === 'nameplate') {
    const ctx = makeCanvas(256, 128)
    if (!ctx) return null
    ctx.fillStyle = '#c9ced2'
    ctx.fillRect(0, 0, 256, 128)
    ctx.strokeStyle = '#7d858a'
    ctx.lineWidth = 3
    ctx.strokeRect(6, 6, 244, 116)
    ctx.fillStyle = '#2a2f33'
    ctx.font = 'bold 26px Arial, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('MCC-01', 128, 40)
    rules(ctx, 26, 58, 204, 3, 20, '#4a5055')
    // Rivet marks in the corners.
    ctx.fillStyle = '#868e93'
    for (const [x, y] of [[16, 16], [240, 16], [16, 112], [240, 112]]) {
      ctx.beginPath()
      ctx.arc(x, y, 5, 0, Math.PI * 2)
      ctx.fill()
    }
    return finish(kind, ctx)
  }

  if (kind === 'schedule') {
    const ctx = makeCanvas(192, 256)
    if (!ctx) return null
    ctx.fillStyle = '#f4f2ea'
    ctx.fillRect(0, 0, 192, 256)
    ctx.fillStyle = '#2f6db3'
    ctx.fillRect(0, 0, 192, 34)
    // A circuit-schedule grid.
    ctx.strokeStyle = '#8f9296'
    ctx.lineWidth = 2
    for (let y = 34; y <= 240; y += 29) {
      ctx.beginPath()
      ctx.moveTo(10, y)
      ctx.lineTo(182, y)
      ctx.stroke()
    }
    ctx.beginPath()
    ctx.moveTo(58, 34)
    ctx.lineTo(58, 240)
    ctx.stroke()
    rules(ctx, 16, 46, 34, 7, 29, '#54595e')
    rules(ctx, 68, 46, 106, 7, 29, '#6a7076')
    return finish(kind, ctx)
  }

  if (kind === 'shock') {
    const ctx = makeCanvas(256, 256)
    if (!ctx) return null
    ctx.fillStyle = '#f2b705'
    ctx.fillRect(0, 0, 256, 256)
    ctx.strokeStyle = '#1c1c1c'
    ctx.lineWidth = 10
    ctx.strokeRect(12, 12, 232, 232)
    // The lightning bolt, drawn as the standard arrow-headed flash.
    ctx.fillStyle = '#1c1c1c'
    ctx.beginPath()
    ctx.moveTo(150, 34)
    ctx.lineTo(84, 138)
    ctx.lineTo(122, 138)
    ctx.lineTo(96, 222)
    ctx.lineTo(178, 112)
    ctx.lineTo(136, 112)
    ctx.lineTo(174, 34)
    ctx.closePath()
    ctx.fill()
    return finish(kind, ctx)
  }

  // permit board sheet
  const ctx = makeCanvas(192, 256)
  if (!ctx) return null
  ctx.fillStyle = '#f7f5ee'
  ctx.fillRect(0, 0, 192, 256)
  ctx.fillStyle = '#2E7D32'
  ctx.fillRect(0, 0, 192, 40)
  rules(ctx, 18, 62, 156, 6, 26, '#44494e')
  ctx.strokeStyle = '#8f9296'
  ctx.lineWidth = 2
  ctx.strokeRect(18, 214, 70, 26)
  ctx.strokeRect(104, 214, 70, 26)
  return finish('permit', ctx)
}

/** A printed face, offset off its backing so it never z-fights. */
export function Decal({
  kind,
  position,
  rotation,
  size,
}: {
  kind: DecalKind
  position: [number, number, number]
  rotation?: [number, number, number]
  size: [number, number]
}) {
  const texture = decalTexture(kind)
  if (!texture) return null
  return (
    <mesh
      geometry={planeGeometry()}
      position={position}
      rotation={rotation ?? [0, 0, 0]}
      scale={[size[0], size[1], 1]}
      renderOrder={1}
    >
      <meshStandardMaterial
        map={texture}
        roughness={0.85}
        metalness={0.05}
        polygonOffset
        polygonOffsetFactor={-2}
      />
    </mesh>
  )
}
