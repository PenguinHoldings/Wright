/**
 * The designer agent's eyes: one fixed camera per room, from the room's shape alone (not its
 * furniture), so every look at the room — before, after, any concept — is from the same place.
 * Standing in the corner by the door, as you would walking in, looking across the room.
 */
import { planGeometry } from '../geometry'
import type { CameraPreset, Plan, Room } from '../types'
import { anchors, worldFor } from './room'

const r2 = (n: number) => Math.round(n * 100) / 100

export const FIXED_CAMERA = 'fixed'

export const PHOTO_CAMERA = 'photo'
export const PHOTO_DINING_CAMERA = 'photo-dining'

/**
 * How an interiors photographer shoots a room: square-on to the focal wall, one-point perspective,
 * from the opposite wall at a little below eye height — so the composition (the axis, the pairs,
 * the empty wall) reads at a glance. One for the seating zone, and one for the dining zone in a
 * long room. From the room's shape alone, like the fixed camera.
 */
/**
 * How an interiors photographer shoots a room: toward the focal wall from the opposite wall, a little
 * below eye height, three-quarter on — and, like a photographer, moving along the wall until nothing
 * tall stands in front of the lens (pass the room's pieces as obstacles). One for the seating zone,
 * and one for the dining zone in a long room.
 */
export interface Obstacle { at: [number, number]; w: number; d: number; rot: number; h: number }

/**
 * `focus`: where the seating and the dining actually stand (the arranger puts groups where they fit,
 * not at fixed fractions of the room) — the photographer aims at them, not at the room's nominal zones.
 */
export interface Group { at: [number, number]; pieces?: [number, number][]; facing?: [number, number] }

export function photoCameras(plan: Plan, room: Room, obstacles: readonly Obstacle[] = [], focus: { seating?: Group; dining?: Group } = {}): CameraPreset[] {
  const world = worldFor(plan, room)
  const a = anchors(world)
  const { x, y, w, h } = room
  const tall = obstacles.filter((o) => o.h > 0.55)
  // A point in the room as a distance along the focal wall.
  const wallLen = a.focal === 'N' || a.focal === 'S' ? w : h
  const alongOf = (p: [number, number]) => Math.min(wallLen - 0.6, Math.max(0.6, a.focal === 'N' || a.focal === 'S' ? p[0] - x : p[1] - y))
  // Is a plan point inside a piece's footprint (rotated rectangle; thin pieces — a floor lamp — count
  // as at least 40 cm across, since they still cut through a photograph)?
  const inside = (p: [number, number], o: Obstacle) => {
    const c = Math.cos((o.rot * Math.PI) / 180), s = Math.sin((o.rot * Math.PI) / 180)
    const dx = p[0] - o.at[0], dy = p[1] - o.at[1]
    const u = dx * c - dy * s, v = dx * s + dy * c
    return Math.abs(u) <= Math.max(o.w / 2 + 0.05, 0.2) && Math.abs(v) <= Math.max(o.d / 2 + 0.05, 0.2)
  }
  /** How much tall furniture fills the first 3 m of the middle of the frame (a fan of sight lines; nearer weighs more). */
  const blocked = (eye: [number, number], target: [number, number]) => {
    const len = Math.hypot(target[0] - eye[0], target[1] - eye[1])
    const base = Math.atan2(target[1] - eye[1], target[0] - eye[0])
    let cost = 0
    for (const deg of [-18, -9, 0, 9, 18]) {
      const ang = base + (deg * Math.PI) / 180
      for (let d = 0.3; d <= Math.min(3, len); d += 0.1) {
        const p: [number, number] = [eye[0] + Math.cos(ang) * d, eye[1] + Math.sin(ang) * d]
        if (tall.some((o) => inside(p, o))) cost += ((3.2 - d) / 3) * (deg ? 0.6 : 1)
      }
    }
    return cost
  }
  const shot = (id: string, label: string, t: number): CameraPreset => {
    // t is along the focal wall; stand 0.35 m off the opposite wall, look at the focal wall.
    const at = (tt: number, wall: string, dist: number): [number, number] =>
      wall === 'N' ? [x + tt, y + h - dist] : wall === 'S' ? [x + tt, y + dist] : wall === 'W' ? [x + dist, y + tt] : [x + w - dist, y + tt]
    const L = a.focal === 'N' || a.focal === 'S' ? w : h
    const target = at(t, a.focal, 0.6)
    // Three-quarter by default: off to one side (away from the other zone in a long room), so the
    // seating group isn't a row of sofa backs and the focal wall still reads whole…
    const other = id === PHOTO_CAMERA ? (focus.dining ? alongOf(focus.dining.at) : a.dining) : (focus.seating ? alongOf(focus.seating.at) : a.seating)
    const side = a.long || focus.seating || focus.dining ? (t >= other ? 1 : -1) : t < L / 2 ? 1 : -1
    const preferred = Math.min(L - 1.2, Math.max(1.2, t + side * Math.min(L * 0.32, 2.2)))
    // …but keep the clearest position along the wall, nearest that three-quarter spot.
    let best = preferred, bestCost = Infinity
    for (let tt = 1.0; tt <= L - 1.0 + 1e-6; tt += 0.25) {
      const cost = blocked(at(tt, a.opposite, 0.35), target) * 2 + Math.abs(tt - preferred) * 0.25 + (Math.abs(tt - t) > L * 0.42 ? 1 : 0)
      if (cost < bestCost) { bestCost = cost; best = tt }
    }
    const eye = at(best, a.opposite, 0.35)
    return { id, label, eye: [r2(eye[0]), r2(eye[1]), 1.35], target: [r2(target[0]), r2(target[1]), 0.8], fov: 58 }
  }
  /**
   * A group that stands somewhere known is shot like a photographer would: walk the room's edge and
   * take the spot that sees the whole group from three or four metres, nothing tall in front of the
   * lens, and the seats from their front quarter rather than from behind.
   */
  const view = (id: string, label: string, g: Group): CameraPreset => {
    const edge: [number, number][] = []
    for (let t = 0.6; t <= w - 0.6 + 1e-6; t += 0.25) edge.push([x + t, y + 0.35], [x + t, y + h - 0.35])
    for (let t = 0.6; t <= h - 0.6 + 1e-6; t += 0.25) edge.push([x + 0.35, y + t], [x + w - 0.35, y + t])
    let eye = edge[0]!, bestCost = Infinity
    for (const e of edge) {
      const dx = e[0] - g.at[0], dy = e[1] - g.at[1], dist = Math.hypot(dx, dy)
      if (dist < 1.2) continue
      const aim = Math.atan2(-dy, -dx)
      const off = (p: [number, number]) => Math.abs(Math.atan2(Math.sin(Math.atan2(p[1] - e[1], p[0] - e[0]) - aim), Math.cos(Math.atan2(p[1] - e[1], p[0] - e[0]) - aim)))
      const cut = (g.pieces ?? []).filter((p) => off(p) > (30 * Math.PI) / 180).length
      // 1 = straight at the seats' fronts, -1 = at their backs; the front quarter is the photograph.
      const quarter = g.facing ? (g.facing[0] * dx + g.facing[1] * dy) / dist : 0.45
      const cost = blocked(e, g.at) * 2 + cut * 1.2
        + (dist < 2.2 ? (2.2 - dist) * 3 : dist > 5.5 ? (dist - 5.5) * 0.4 : 0)
        + Math.abs(quarter - 0.45) * 0.8 + (quarter < -0.1 ? 3 : 0)
      if (cost < bestCost) { bestCost = cost; eye = e }
    }
    return { id, label, eye: [r2(eye[0]), r2(eye[1]), 1.35], target: [r2(g.at[0]), r2(g.at[1]), 0.6], fov: 58 }
  }
  const cams = [focus.seating ? view(PHOTO_CAMERA, `${room.name} (photograph)`, focus.seating) : shot(PHOTO_CAMERA, `${room.name} (photograph)`, a.seating)]
  if (focus.dining) cams.push(view(PHOTO_DINING_CAMERA, `${room.name} (dining)`, focus.dining))
  else if (a.long) cams.push(shot(PHOTO_DINING_CAMERA, `${room.name} (dining)`, a.dining))
  return cams
}

export function fixedCamera(plan: Plan, room: Room): CameraPreset {
  const { x, y, w, h } = room
  const inset = 0.35
  const corners: [number, number][] = [[x + inset, y + inset], [x + w - inset, y + inset], [x + inset, y + h - inset], [x + w - inset, y + h - inset]]
  // The door into the room: the opening on its boundary.
  const door = planGeometry(plan).openings.find((o) => o.type === 'door' && o.at[0] >= x - 0.01 && o.at[0] <= x + w + 0.01 && o.at[1] >= y - 0.01 && o.at[1] <= y + h + 0.01
    && (Math.abs(o.at[0] - x) < 0.01 || Math.abs(o.at[0] - x - w) < 0.01 || Math.abs(o.at[1] - y) < 0.01 || Math.abs(o.at[1] - y - h) < 0.01))
  const from: [number, number] = door ? [door.at[0], door.at[1]] : [x, y]
  const eye = [...corners].sort((a, b) => Math.hypot(a[0] - from[0], a[1] - from[1]) - Math.hypot(b[0] - from[0], b[1] - from[1]))[0]!
  // Aim past the centre, toward the far corner, just below eye level.
  const far: [number, number] = [2 * (x + w / 2) - eye[0], 2 * (y + h / 2) - eye[1]]
  const target: [number, number] = [(x + w / 2) * 0.55 + far[0] * 0.45, (y + h / 2) * 0.55 + far[1] * 0.45]
  const fov = Math.min(w, h) < 2.6 ? 74 : Math.min(w, h) < 4.5 ? 70 : 64
  return { id: FIXED_CAMERA, label: `${room.name} (fixed)`, eye: [r2(eye[0]), r2(eye[1]), 1.55], target: [r2(target[0]), r2(target[1]), 0.85], fov }
}
