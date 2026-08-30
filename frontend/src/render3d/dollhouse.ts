/**
 * The peek camera — one fixed view per room, precomputed from the plan.
 *
 * The rule is deliberately one line: stand in the corner OPPOSITE THE DOOR, high, and look
 * back across the room. Nothing about the furniture goes into it, so a room's camera never
 * moves as that room is designed — which is the entire point. Two peeks either side of an
 * edit differ only by what actually changed.
 *
 * (Earlier versions scored corners by distance from the windows, then by the furniture's
 * centroid. Both made the camera move as the design changed, which is exactly what a
 * before-and-after view must not do.)
 */
import type { Vec3 } from './camera-rig'

export interface Zone {
  name: string
  polygon: [number, number][]
}

export interface Opening {
  type: string
  /** Scene-space point on the wall. */
  at: [number, number]
}

export interface DollhouseView {
  /** World-space camera position (world Z = -sceneY). */
  position: Vec3
  /** World-space aim point. */
  target: Vec3
  /** Vertical FOV in degrees. */
  fov: number
}

/**
 * Height, and how far OUTSIDE the room's corner the camera sits.
 *
 * Standing inside at 2.4 m framed too tightly — a sofa ran off the edge. Going far out (2.6 m
 * back, 5.2 m up) went too far the other way: a 34-degree sightline that filled half the frame
 * with the OUTSIDE of the near wall. Just over the corner and steeply down (about 48 degrees)
 * holds the whole room and almost none of the building. Being above the wall tops is what stops
 * them occluding anything, which was the failure of every from-outside view tried at eye level.
 */
const EYE = 4.0
const OUTSET = 0.2

const sceneToWorld = (p: [number, number], y: number): Vec3 => [p[0], y, -p[1]]

/** The fixed view for one room: the corner furthest from its door, looking at the centre. */
export function dollhouseView(zone: Zone, openings: Opening[] = []): DollhouseView {
  const xs = zone.polygon.map((p) => p[0])
  const ys = zone.polygon.map((p) => p[1])
  const minX = Math.min(...xs), maxX = Math.max(...xs)
  const minY = Math.min(...ys), maxY = Math.max(...ys)
  const centre: [number, number] = [(minX + maxX) / 2, (minY + maxY) / 2]

  // Pushed out beyond each corner, so the camera looks back down into the room.
  const corners: [number, number][] = [
    [minX - OUTSET, minY - OUTSET],
    [maxX + OUTSET, minY - OUTSET],
    [maxX + OUTSET, maxY + OUTSET],
    [minX - OUTSET, maxY + OUTSET],
  ]

  // Doors on this room's walls. Standing opposite one shows the room the way someone walking
  // in sees it, and keeps the door leaf out of the near field.
  const doors = openings.filter((o) =>
    /door/i.test(o.type) &&
    o.at[0] >= minX - 0.4 && o.at[0] <= maxX + 0.4 &&
    o.at[1] >= minY - 0.4 && o.at[1] <= maxY + 0.4)

  let best = corners[0]
  if (doors.length) {
    let far = -Infinity
    for (const c of corners) {
      const d = Math.min(...doors.map((o) => Math.hypot(c[0] - o.at[0], c[1] - o.at[1])))
      if (d > far) { far = d; best = c }
    }
  }

  // From up here the room subtends less, so the field of view can be tighter than the
  // inside-the-room version needed.
  const diagonal = Math.hypot(maxX - minX, maxY - minY)
  return {
    position: sceneToWorld(best, EYE),
    target: sceneToWorld(centre, 0.4),
    fov: Math.round(Math.max(46, Math.min(66, 26 + diagonal * 3.2))),
  }
}
