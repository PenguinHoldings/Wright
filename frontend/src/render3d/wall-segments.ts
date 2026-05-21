/**
 * Turns a solid wall + its openings into renderable pieces, so doors and windows are
 * actually cut out instead of the wall being a sealed box. Pieces are expressed in the
 * wall's LOCAL frame: `cx` = centre offset along the wall from its start (metres), `width`
 * along the wall, `[y0, y1]` vertical extent. The caller maps local → world.
 *
 *   solid columns   — full-height wall between openings
 *   sills           — solid below a window
 *   lintels         — solid above a door/window up to the wall top
 *   glass           — a thin transparent pane filling a window void
 */
import type { OpeningNode, WallNode } from '../scene/types'

export interface WallPiece { kind: 'solid' | 'glass'; cx: number; width: number; y0: number; y1: number }

export function wallPieces(wall: WallNode, openings: OpeningNode[]): WallPiece[] {
  const L = Math.hypot(wall.end[0] - wall.start[0], wall.end[1] - wall.start[1])
  const ops = openings
    .filter((o) => o.wallId === wall.id)
    .map((o) => {
      const c = o.position * L
      const x0 = Math.max(0, c - o.width / 2)
      const x1 = Math.min(L, c + o.width / 2)
      const y0 = o.type === 'window' ? (o.sill ?? 0.9) : 0
      const y1 = Math.min(wall.height, y0 + o.height)
      return { x0, x1, y0, y1, type: o.type }
    })
    .sort((a, b) => a.x0 - b.x0)

  const pieces: WallPiece[] = []
  const pushSolid = (x0: number, x1: number, y0: number, y1: number) => {
    if (x1 - x0 > 0.01 && y1 - y0 > 0.01) pieces.push({ kind: 'solid', cx: (x0 + x1) / 2, width: x1 - x0, y0, y1 })
  }

  let cursor = 0
  for (const o of ops) {
    pushSolid(cursor, o.x0, 0, wall.height)        // full-height column before the opening
    if (o.y0 > 0) pushSolid(o.x0, o.x1, 0, o.y0)    // sill below a window
    if (o.y1 < wall.height) pushSolid(o.x0, o.x1, o.y1, wall.height) // lintel above
    if (o.type === 'window') pieces.push({ kind: 'glass', cx: (o.x0 + o.x1) / 2, width: o.x1 - o.x0, y0: o.y0, y1: o.y1 })
    cursor = Math.max(cursor, o.x1)
  }
  pushSolid(cursor, L, 0, wall.height)             // remainder to the wall end
  return pieces
}
