/**
 * The one place the scene's idea of "which way" is turned into a three.js rotation.
 *
 * THE BUG THIS EXISTS TO KILL. The scene IR measures a heading as atan2(dx, dy) with 0 = north
 * (+y) — waypoints.ts, spatial-report.ts and relative-placement.ts all agree on it. The
 * viewport, meanwhile, placed items at world z = -scene y (correct) but rotated them by the
 * heading UNCHANGED (wrong). Mirroring the position axis without mirroring the angle reflects
 * every heading about the east-west axis:
 *
 *     scene 0° (north)   rendered pointing SOUTH      exactly backwards
 *     scene 180° (south) rendered pointing NORTH      exactly backwards
 *     scene 90° / 270°   correct, by coincidence
 *     scene 45°          rendered at 135°             90° out
 *
 * So a chair could be turned exactly toward a table in the IR and render with its back to it,
 * and the two chairs at the head and foot of a table were ALWAYS wrong while the two at the
 * sides were always right. No amount of model reasoning or looking could fix that, because
 * nothing the model controls was wrong.
 *
 * It survived because the mapping was implicit and written out at four separate call sites.
 * It now exists once, is named, and is covered by facing-convention.test.ts.
 *
 * WHY 180 - yaw. A scene heading θ means the direction (sin θ, cos θ) in scene axes, which is
 * (sin θ, -cos θ) in world axes. A three.js Y-rotation of `a` sends a mesh's +Z forward to
 * (sin a, cos a). Setting those equal gives a = 180° - θ.
 */

const RAD = Math.PI / 180

/**
 * Scene heading (degrees, 0 = north) → three.js Y-rotation in radians.
 *
 * `offsetDeg` is the per-asset correction from the catalogue (`transform.rotationY`), which
 * squares a mesh whose own axes are not the ones it claims. It is a correction in the mesh's
 * own frame, so it adds to the result rather than to the heading.
 */
export const yawToThree = (headingDeg: number, offsetDeg = 0): number =>
  (180 - headingDeg + offsetDeg) * RAD

/** The inverse: a three.js Y-rotation back to a scene heading in degrees. */
export const threeToYaw = (rotY: number, offsetDeg = 0): number =>
  180 - (rotY / RAD - offsetDeg)
