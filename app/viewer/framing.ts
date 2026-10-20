/**
 * How a room is framed, with no renderer in it: shared by the full studio (Stage) and the phone's
 * light 3D (lite/LiteStage).
 */
import type { SceneModel } from '@wright/engine'

export type CameraView =
  | { kind: 'overview' }
  | { kind: 'room'; roomId: string; cameraId?: string }

const HERO_ORDER = ['sofa', 'bed', 'dining_table', 'vanity', 'console']

/** The piece a room is about — what the camera must keep in frame on a phone. */
export function heroOf(model: SceneModel, roomId: string): [number, number] | null {
  const items = model.items.filter((i) => i.roomId === roomId)
  for (const slot of HERO_ORDER) {
    const hit = items.find((i) => i.slot === slot)
    if (hit) return hit.at
  }
  const fixture = model.fixtures.find((f) => f.roomId === roomId && f.kind === 'kitchen_base')
  return fixture ? fixture.at : null
}

/** Height the room cameras aim at (eye ≈ 1.5–1.6 m): a slight, photographer's downward tilt. */
export const LEVEL_AIM = 1.15

/** Plan (x east, y north, z up) → three.js world (x east, y up, z south). */
export const toWorld = ([x, y, z]: [number, number, number]): [number, number, number] => [x, z, -y]

/**
 * Architectural-photography lens: hold a ~68° horizontal view so wide screens don't stretch
 * furniture at the frame edges, capped at 55° vertical; a portrait phone gets 70° vertical.
 */
export function roomFov(aspect: number): number {
  return aspect < 1 ? 70 : Math.min(55, Math.max(40, (2 * Math.atan(Math.tan((34 * Math.PI) / 180) / aspect) * 180) / Math.PI))
}
