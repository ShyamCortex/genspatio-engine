/**
 * The plant beyond the partition — PURE DATA, all instanced.
 *
 * LOTO's room is an electrical bay at the edge of a working plant floor. The
 * mesh partition (drawn by the room renderer, because primitives cannot be
 * translucent) marks the boundary at x ≈ 5.6; everything here lives past it,
 * receding into the fog: columns, machine masses, tanks and an overhead pipe
 * run. Depth, not play space — the trainee never goes there.
 *
 * One prop = one draw call however many instances. Positions carry the
 * imperfection conventions from the fire hall: nothing exactly on grid,
 * nothing exactly plumb, no two masses at the same yaw.
 */

import type { EnvironmentProp } from '@engine/types/module'

export const ENVIRONMENT: EnvironmentProp[] = [
  {
    id: 'plant-partition-posts',
    primitive: { kind: 'box', size: [0.07, 2.4, 0.07], color: '#8f979d', roughness: 0.5, metalness: 0.85 },
    position: [5.6, 1.2, -2.9],
    instances: [
      { position: [5.62, 1.2, -1.7] },
      { position: [5.6, 1.2, -0.48] },
      { position: [5.58, 1.2, 0.72] },
      { position: [5.6, 1.2, 1.94] },
      { position: [5.61, 1.2, 3.14] },
      { position: [5.6, 1.2, 4.3] },
    ],
  },
  {
    id: 'plant-partition-rails',
    primitive: { kind: 'box', size: [0.05, 0.05, 7.35], color: '#8f979d', roughness: 0.5, metalness: 0.85 },
    position: [5.6, 2.36, 0.7],
    instances: [{ position: [5.6, 1.18, 0.7] }],
  },

  {
    id: 'plant-columns',
    blobShadow: true,
    wear: 0.55,
    primitive: { kind: 'box', size: [0.32, 4.2, 0.32], color: '#5b6770', roughness: 0.5, metalness: 0.85 },
    position: [7.3, 2.1, -1.9],
    instances: [
      { position: [7.26, 2.1, 2.55] },
      { position: [10.44, 2.1, -1.85] },
      { position: [10.5, 2.1, 2.62] },
    ],
  },
  {
    id: 'plant-machines',
    blobShadow: true,
    wear: 0.5,
    primitive: { kind: 'box', size: [1.8, 1.6, 1.4], color: '#48594f', roughness: 0.6, metalness: 0.45 },
    position: [7.6, 0.8, 0.4],
    rotationY: 0.09,
    instances: [
      { position: [9.85, 0.8, -1.35], rotationY: -0.11 },
      { position: [10.7, 0.8, 2.75], rotationY: 0.06 },
    ],
  },
  {
    id: 'plant-tanks',
    blobShadow: true,
    wear: 0.6,
    primitive: { kind: 'cylinder', size: [1.8, 2.6, 1.8], color: '#7c8489', roughness: 0.4, metalness: 0.8 },
    position: [8.7, 1.3, 4.7],
    rotationY: 0.4,
    instances: [{ position: [11.0, 1.3, 4.95], rotationY: 1.1 }],
  },
  {
    // Overhead pipe run crossing the plant, lying along x.
    id: 'plant-pipes',
    primitive: { kind: 'cylinder', size: [0.3, 6.4, 0.3], color: '#8a9299', roughness: 0.35, metalness: 0.95 },
    position: [8.9, 3.55, 0.85],
    rotation: [0, 0, Math.PI / 2],
    instances: [{ position: [8.9, 3.2, 1.25], rotation: [0, 0, Math.PI / 2] }],
  },

  // ---- Part D: the distant conveyor (ambient-scrolled) --------------------
  {
    id: 'plant-conveyor-belt',
    primitive: { kind: 'box', size: [0.9, 0.1, 6.4], color: '#33383d', roughness: 0.95, metalness: 0 },
    position: [11.6, 0.85, 0.7],
    rotationY: 0.05,
  },
  {
    id: 'plant-conveyor-legs',
    primitive: { kind: 'box', size: [0.08, 0.8, 0.08], color: '#4d5860', roughness: 0.5, metalness: 0.85 },
    position: [11.35, 0.4, -1.9],
    instances: [
      { position: [11.9, 0.4, -1.88] },
      { position: [11.44, 0.4, 0.65] },
      { position: [11.96, 0.4, 0.7] },
      { position: [11.5, 0.4, 3.24] },
      { position: [12.02, 0.4, 3.3] },
    ],
  },

  // ---- Part D: non-functional clutter. Bay PERIPHERY only — the audit in
  // readability.test.ts proves none of it crosses a sightline to a target.
  // Nothing on grid, nothing plumb: 3–7° off axis, per-instance wear. ------
  {
    id: 'bay-pallet',
    blobShadow: true,
    wear: 0.7,
    primitive: { kind: 'box', size: [1.1, 0.13, 0.9], color: '#8a6f4d', roughness: 0.95, metalness: 0 },
    position: [-6.9, 0.065, 1.8],
    rotationY: 0.09,
  },
  {
    id: 'bay-crates',
    blobShadow: true,
    wear: 0.55,
    primitive: { kind: 'box', size: [0.52, 0.5, 0.52], color: '#7d6a4a', roughness: 0.9, metalness: 0.05 },
    position: [-7.05, 0.38, 1.65],
    rotationY: 0.12,
    instances: [
      { position: [-6.6, 0.38, 2.0], rotationY: -0.07 },
      { position: [-6.85, 0.88, 1.82], rotationY: 0.31 },
      { position: [-7.6, 0.25, -0.6], rotationY: -0.1 },
    ],
  },
  {
    id: 'bay-drums',
    blobShadow: true,
    wear: 0.65,
    primitive: { kind: 'cylinder', size: [0.58, 0.9, 0.58], color: '#2e5e8e', roughness: 0.5, metalness: 0.6 },
    position: [6.3, 0.45, -2.2],
    rotation: [0.02, 0.7, -0.03],
    instances: [
      { position: [6.95, 0.45, -1.75], rotation: [0, 1.9, 0.04] },
      { position: [6.45, 0.45, -1.1], rotation: [-0.03, 0.3, 0] },
    ],
  },
  {
    id: 'bay-spill-kit',
    blobShadow: true,
    wear: 0.3,
    primitive: { kind: 'box', size: [0.52, 0.62, 0.4], color: '#c9a51a', roughness: 0.6, metalness: 0.15 },
    position: [-5.95, 0.31, -2.65],
    rotationY: -0.07,
  },
  {
    id: 'bay-toolbox',
    blobShadow: true,
    wear: 0.6,
    primitive: { kind: 'box', size: [0.5, 0.22, 0.26], color: '#a33327', roughness: 0.55, metalness: 0.4 },
    position: [-4.95, 0.11, -0.35],
    rotationY: 0.11,
  },
  {
    // Its lid, left open against the box — nobody tidies mid-job.
    id: 'bay-toolbox-lid',
    wear: 0.6,
    primitive: { kind: 'box', size: [0.5, 0.02, 0.26], color: '#a33327', roughness: 0.55, metalness: 0.4 },
    position: [-4.95, 0.28, -0.52],
    rotation: [-2.1, 0.11, 0],
  },
  {
    id: 'bay-broom-handle',
    wear: 0.4,
    primitive: { kind: 'cylinder', size: [0.035, 1.45, 0.035], color: '#9a7b52', roughness: 0.85, metalness: 0 },
    position: [-8.22, 0.78, 0.85],
    rotation: [0.04, 0, 0.16],
  },
  {
    id: 'bay-broom-head',
    primitive: { kind: 'box', size: [0.34, 0.07, 0.08], color: '#3d3a34', roughness: 0.95, metalness: 0 },
    position: [-8.1, 0.05, 0.87],
    rotationY: 0.35,
  },
  {
    // Hi-vis jacket hung over the partition rail — a person was here.
    id: 'hi-vis-jacket',
    wear: 0.25,
    primitive: { kind: 'box', size: [0.42, 0.56, 0.09], color: '#e8871a', roughness: 0.85, metalness: 0 },
    position: [5.6, 2.05, 3.62],
    rotation: [0.06, 0.08, 0.04],
  },
]

/**
 * Just enough haze to push the plant back without dimming the bay: the panel
 * wall (~10m from the eye) keeps ~80% contrast, the far tanks (~14m) drop to
 * two-thirds, and the plant wall beyond is a rumour. Colour sits between the
 * concrete wall tint and the ceiling grey so the haze reads as the room's own
 * air. (This also becomes the canvas background — the Teach view's flat
 * backdrop goes with it; flagged in the step report.)
 */
export const FOG = { color: '#83878b', density: 0.045 }
