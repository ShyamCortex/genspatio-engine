/**
 * The shared walk input, in a module of its own.
 *
 * A plain mutable object rather than store state: the touch joystick writes to
 * it on every pointer move and the frame loop reads it, and routing sixty
 * writes a second through React would cost more than the walking does.
 *
 * It lives here rather than beside the camera because a file that exports a
 * component may only export components — anything else in it defeats Fast
 * Refresh, and a walkthrough is exactly the kind of thing you iterate on with
 * the app open.
 */

export interface WalkAxes {
  /** Strafe, -1 (left) .. 1 (right). */
  x: number
  /** Forward, -1 (back) .. 1 (forward). */
  z: number
}

export const touchInput: WalkAxes = { x: 0, z: 0 }
