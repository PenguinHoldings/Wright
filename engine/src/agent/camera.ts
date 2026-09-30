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
export function photoCameras(plan: Plan, room: Room): CameraPreset[] {
  const world = worldFor(plan, room)
  const a = anchors(world)
  const { x, y, w, h } = room
  const shot = (id: string, label: string, t: number): CameraPreset => {
    // t is along the focal wall; stand 0.4 m off the opposite wall, look at the focal wall.
    const on = (wall: string, dist: number): [number, number] =>
      wall === 'N' ? [x + t, y + h - dist] : wall === 'S' ? [x + t, y + dist] : wall === 'W' ? [x + dist, y + t] : [x + w - dist, y + t]
    // A three-quarter view: from the opposite wall but off to one side (the side with more room),
    // so the seating group isn't a row of sofa backs and the focal wall still reads whole.
    const L = a.focal === 'N' || a.focal === 'S' ? w : h
    // Toward the side with more room — and in a long room, away from the other zone, so the
    // photographer isn't standing behind the dining table to shoot the salon.
    const side = a.long ? (t >= (id === PHOTO_CAMERA ? a.dining : a.seating) ? 1 : -1) : t < L / 2 ? 1 : -1
    const eyeT = Math.min(L - 1.2, Math.max(1.2, t + side * Math.min(L * 0.32, 2.2)))
    const at = (tt: number, wall: string, dist: number): [number, number] =>
      wall === 'N' ? [x + tt, y + h - dist] : wall === 'S' ? [x + tt, y + dist] : wall === 'W' ? [x + dist, y + tt] : [x + w - dist, y + tt]
    const eye = at(eyeT, a.opposite, 0.35)
    const target = on(a.focal, 0.6)
    return { id, label, eye: [r2(eye[0]), r2(eye[1]), 1.35], target: [r2(target[0]), r2(target[1]), 0.8], fov: 58 }
  }
  const cams = [shot(PHOTO_CAMERA, `${room.name} (photograph)`, a.seating)]
  if (a.long) cams.push(shot(PHOTO_DINING_CAMERA, `${room.name} (dining)`, a.dining))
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
