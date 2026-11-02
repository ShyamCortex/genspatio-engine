/**
 * THE WORLD, as something a capsule can bump into.
 *
 * One BVH over every mesh in the scene that has not opted out, rebuilt when
 * the scene's composition changes and queried a few times a frame. This is the
 * impure half of walking; the movement model in walk.ts owns the rest and
 * never learns what shape the house is.
 *
 * WHY A BVH AND NOT THE WALL BOXES. The engine already derives axis-aligned
 * colliders from wall runs, and for a rectilinear plan they are exact and
 * free. They are also only walls: they say nothing about stair treads, a door
 * leaf standing open across a threshold, a sofa, or the imported CC0 furniture
 * that arrives later and is not boxes at all. Colliding against the geometry
 * that is actually drawn means the thing you can see is the thing you cannot
 * walk through, with no second list to keep in step.
 *
 * The cost is one merged BufferGeometry and its tree. For this house that is
 * about 30k triangles and a few milliseconds, paid at load and at each
 * furniture change, never per frame.
 */

import * as THREE from 'three'
import {
  MeshBVH,
  acceleratedRaycast,
  computeBoundsTree,
  disposeBoundsTree,
  type MeshBVHOptions,
} from 'three-mesh-bvh'
import type { Vec3 } from '../types/world'
import { STEP_UP, WALK_HEIGHT, WALK_RADIUS } from './walk'
import type { WalkWorld } from './walk'

/**
 * three-mesh-bvh patches three's prototypes rather than wrapping them. Doing
 * it once, here, at the only place that uses it, keeps the rest of the engine
 * unaware that raycasting got faster.
 */
THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree
THREE.BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree
THREE.Mesh.prototype.raycast = acceleratedRaycast

/** Meshes tagged with this in userData are ignored by collision. */
export const NO_COLLIDE = 'noCollide'

const BVH_OPTIONS: MeshBVHOptions = { maxLeafTris: 8 }

/** Centre plus four points around the rim: see groundAt. */
const GROUND_SAMPLES: Array<[number, number]> = [
  [0, 0],
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
]

/** Transparent enough to be a helper rather than a surface. See below. */
function isSeeThrough(material: THREE.Material | THREE.Material[] | undefined): boolean {
  if (!material) return true
  const list = Array.isArray(material) ? material : [material]
  // `material.visible === false` is the engine's other way of writing an
  // invisible hit target — the mesh is visible, the material is not.
  return list.every((m) => m.visible === false || (m.transparent && m.opacity < 0.05))
}

export interface CollisionWorld extends WalkWorld {
  /** Triangle count, for the report and for a sanity check in the console. */
  triangles: number
  dispose(): void
}

/**
 * Merge every colliding mesh into one world-space geometry and index it.
 *
 * Skinned and instanced meshes are skipped deliberately: nothing in these
 * modules walks or is instanced except foliage, and foliage is not something
 * to bump into.
 */
export function buildCollisionWorld(root: THREE.Object3D): CollisionWorld {
  const positions: number[] = []
  const tri = new THREE.Vector3()
  const matrix = new THREE.Matrix4()

  root.updateWorldMatrix(true, true)
  root.traverse((object) => {
    const mesh = object as THREE.Mesh
    if (!mesh.isMesh || (mesh as unknown as { isInstancedMesh?: boolean }).isInstancedMesh) return
    if (mesh.userData?.[NO_COLLIDE]) return
    if (mesh.visible === false) return
    /**
     * A MESH YOU CANNOT SEE IS NOT A MESH YOU CAN BUMP INTO.
     *
     * The scene is full of invisible helpers that are nonetheless real meshes:
     * the room hover volumes are a fully transparent box around every room,
     * light shafts are transparent cones, contact shadows are a transparent
     * plane. Colliding with those would wall a walker into whichever room
     * they spawned in, and it would look like the walls were in the wrong
     * place rather than like a helper had been indexed.
     *
     * The threshold is 0.05 rather than 0 so a nearly-invisible helper is
     * caught too. Window glass sits at 0.22 and stays solid, which is what
     * stops anyone strolling out through a first-floor window.
     */
    if (isSeeThrough(mesh.material)) return
    const geometry = mesh.geometry as THREE.BufferGeometry | undefined
    const attribute = geometry?.getAttribute('position') as THREE.BufferAttribute | undefined
    if (!attribute) return

    matrix.copy(mesh.matrixWorld)
    const index = geometry!.getIndex()
    const count = index ? index.count : attribute.count
    for (let i = 0; i < count; i++) {
      const vertex = index ? index.getX(i) : i
      tri.fromBufferAttribute(attribute, vertex).applyMatrix4(matrix)
      positions.push(tri.x, tri.y, tri.z)
    }
  })

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  const bvh = new MeshBVH(geometry, BVH_OPTIONS)

  return {
    triangles: positions.length / 9,
    dispose: () => geometry.dispose(),
    ...capsuleQueries(bvh, geometry),
  }
}

/**
 * The two questions the walk model asks, answered against one BVH.
 *
 * Both work on a vertical capsule standing on the feet. `sweep` is iterative
 * rather than analytic: move, find every triangle now inside the capsule, push
 * out along the shortest way, repeat a few times. Three passes settle every
 * corner in this building, and the alternative — a true swept-capsule solve —
 * buys accuracy that a person walking at 1.35 m/s cannot perceive.
 */
function capsuleQueries(
  bvh: MeshBVH,
  geometry: THREE.BufferGeometry,
): Pick<WalkWorld, 'sweep' | 'groundAt'> {
  const segment = new THREE.Line3()
  const box = new THREE.Box3()
  const point = new THREE.Vector3()
  const closest = new THREE.Vector3()
  const delta = new THREE.Vector3()
  const origin = new THREE.Vector3()
  const down = new THREE.Vector3(0, -1, 0)
  const raycaster = new THREE.Raycaster()
  raycaster.firstHitOnly = false

  /** The capsule's core segment: ankle to shoulder, above the feet. */
  const setSegment = (feet: THREE.Vector3) => {
    segment.start.set(feet.x, feet.y + WALK_RADIUS + STEP_UP, feet.z)
    segment.end.set(feet.x, feet.y + WALK_HEIGHT - WALK_RADIUS, feet.z)
  }

  const resolve = (feet: THREE.Vector3) => {
    for (let pass = 0; pass < 4; pass++) {
      setSegment(feet)
      box.makeEmpty()
      box.expandByPoint(segment.start)
      box.expandByPoint(segment.end)
      box.min.addScalar(-WALK_RADIUS)
      box.max.addScalar(WALK_RADIUS)

      let moved = false
      bvh.shapecast({
        intersectsBounds: (bounds) => bounds.intersectsBox(box),
        intersectsTriangle: (triangle) => {
          const distance = triangle.closestPointToSegment(segment, closest, point)
          if (distance >= WALK_RADIUS) return false
          const depth = WALK_RADIUS - distance
          delta.copy(point).sub(closest).normalize()
          // Push out horizontally only. Vertical separation is the ground
          // query's job, and letting a floor triangle shove the capsule
          // upward here is how a walker climbs a wall by leaning on it.
          delta.y = 0
          const flat = delta.length()
          if (flat < 1e-6) return false
          delta.multiplyScalar(depth / flat)
          feet.add(delta)
          segment.start.add(delta)
          segment.end.add(delta)
          moved = true
          return false
        },
      })
      if (!moved) break
    }
  }

  const mesh = new THREE.Mesh(geometry)
  mesh.geometry.boundsTree = bvh

  return {
    sweep(from: Vec3, move: Vec3): Vec3 {
      const wanted = new THREE.Vector3(from[0] + move[0], from[1] + move[1], from[2] + move[2])
      const feet = wanted.clone()
      resolve(feet)
      /**
       * REFUSE AN ABSURD CORRECTION.
       *
       * Iterative push-out is fine in open geometry and can tunnel in tight
       * geometry: wedge the capsule between a half landing, the flight above
       * it and the wall behind, and each pass shoves it out of the deepest
       * overlap until it pops through something. On a stair that means being
       * ejected into the garden, which is a spectacular way to lose a client's
       * confidence.
       *
       * A correction larger than the capsule itself is not a resolution, it is
       * an escape. Refusing it leaves the walker where they were — stuck for a
       * frame, which they can walk out of — instead of somewhere they could
       * never have reached.
       */
      if (feet.distanceTo(wanted) > WALK_RADIUS * 2) return [...from]
      return [feet.x, feet.y, feet.z]
    },

    /**
     * The highest surface a foot could be on, sampled across the capsule's
     * FOOTPRINT rather than at its centre.
     *
     * A single centre ray cannot climb a stair. On a dog-leg half landing the
     * first tread of the return flight sits in the far corner: a walker
     * pressed against the wall has that tread under the front of their feet
     * and the landing under the middle, and a centre ray only ever sees the
     * landing. They stand there and nothing happens, which reads as the stairs
     * being broken rather than as a sampling artefact.
     *
     * Five rays — the centre and four at 0.7 of the radius — is the cheapest
     * thing that gets a person up a stair, and it is what makes the walker's
     * feet behave like feet: the leading edge finds the next tread and the
     * step-up allowance does the rest.
     */
    groundAt(at: Vec3, maxDrop: number): number | null {
      const far = STEP_UP + 0.02 + Math.max(0, maxDrop)
      const r = WALK_RADIUS * 0.7
      let best: number | null = null

      for (const [ox, oz] of GROUND_SAMPLES) {
        // From a little above the feet, so a floor exactly underfoot is still
        // found, and no further down than the caller is willing to fall.
        origin.set(at[0] + ox * r, at[1] + STEP_UP + 0.02, at[2] + oz * r)
        raycaster.set(origin, down)
        raycaster.near = 0
        raycaster.far = far
        for (const hit of raycaster.intersectObject(mesh, false)) {
          const y = hit.point.y
          // At or below the raised origin: standing on a landing must not
          // report the floor two storeys down.
          if (y <= origin.y + 1e-4 && (best === null || y > best)) best = y
        }
      }
      return best
    },
  }
}
