/**
 * Where to put the camera to look at a given interaction point.
 *
 * Derived from the scene rather than authored per step, so a new module gets
 * usable tutor framing for free. The rule: stand off the point along +Z (this
 * is a wall-facing workshop, so everything is approached from the front), lift
 * a little, and slide sideways towards the middle of the room so the shot is
 * three-quarter rather than dead-on.
 */

import type { InteractionPoint, ModuleConfig, SceneObject } from '../types/module'
import type { Vec3 } from '../types/world'

/** How far back the camera stands from whatever it is looking at. */
const STANDOFF = 2.5
/** Eye height above the point. */
const LIFT = 0.75
/** How far towards the centre of the room, to avoid a flat head-on shot. */
const SWING = 0.42

export function objectOf(config: ModuleConfig, objectId: string): SceneObject | undefined {
  return config.scene.objects.find((o) => o.id === objectId)
}

/** World position of a point, accounting for its parent object's rotation. */
export function pointWorldPosition(config: ModuleConfig, point: InteractionPoint): Vec3 | null {
  const object = objectOf(config, point.objectId)
  if (!object) return null

  const [ox, oy, oz] = object.position
  const scale = object.scale ?? 1
  const [px, py, pz] = point.offset
  const rotation = object.rotationY ?? 0
  const cos = Math.cos(rotation)
  const sin = Math.sin(rotation)

  return [
    ox + (px * cos + pz * sin) * scale,
    oy + py * scale,
    oz + (-px * sin + pz * cos) * scale,
  ]
}

export interface Shot {
  position: Vec3
  target: Vec3
}

/** A camera position and look-at for one point. */
export function shotFor(config: ModuleConfig, point: InteractionPoint): Shot | null {
  const focus = pointWorldPosition(config, point)
  if (!focus) return null

  const centreX = config.scene.camera.target[0]
  // Sit off to whichever side puts more of the scene in shot.
  const swing = focus[0] > centreX ? -SWING : SWING

  return {
    position: [focus[0] + swing * STANDOFF, focus[1] + LIFT, focus[2] + STANDOFF],
    target: focus,
  }
}

/** A wide shot of the whole scene, for the opening and closing lines. */
export function establishingShot(config: ModuleConfig): Shot {
  const [x, y, z] = config.scene.camera.position
  return {
    // A touch closer and higher than the fixed view, so it reads as "a camera",
    // not as the default screen the user was already looking at.
    position: [x - 1.6, y + 0.5, z - 1.1],
    target: config.scene.camera.target,
  }
}
