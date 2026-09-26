/**
 * Gypsum drop ceilings: every Wright ceiling finish is gypsum with a cove, shadow gap or step,
 * so dry rooms get a lowered perimeter band (the room outline with its centre cut out) and a
 * vertical fascia at the band's inner edge; the main ceiling above stays at full height as the
 * recess. Wet rooms and narrow spaces keep a flat ceiling, as they would on site.
 */
import { CeilingNode, type AnyNode } from '@pascal-app/core'
import { ProceduralItemNode } from '@pascal-app/core/procedural-items'
import { RECIPES, type SceneModel } from '@wright/engine'
import type { MaterialBundle } from './materials'

type Zone = SceneModel['zones'][number]
const DROP = 0.3 // the usual Egyptian gypsum drop (and the panel recipe's minimum height)
const WET = /bath|wc|utility|laundry/

export function dropCeilingNodes(z: Zone, planId: string, levelId: string, mats: MaterialBundle, visible: boolean) {
  const xs = z.polygon.map((p) => p[0])
  const ys = z.polygon.map((p) => p[1])
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const w = x1 - x0
  const d = y1 - y0
  if (WET.test(z.roomId) || Math.min(w, d) < 2.2 || z.polygon.length !== 4) return null

  const band = Math.min(w, d) > 5 ? 0.6 : 0.45
  const [ix0, ix1, iy0, iy1] = [x0 + band, x1 - band, y0 + band, y1 - band]
  const surface = mats.refFor(z.ceiling.material)
  const low = z.ceilingHeight - DROP
  const base = `${planId}-${z.roomId}`.toLowerCase().replace(/[^a-z0-9_-]+/g, '-')
  const nodes: Record<string, AnyNode> = {}

  const bandId = `ceiling_${base}-drop`
  nodes[bandId] = CeilingNode.parse({
    id: bandId, name: `${z.name} gypsum drop`, parentId: levelId, visible,
    polygon: [[x0, -y0], [x1, -y0], [x1, -y1], [x0, -y1]],
    holes: [[[ix0, -iy0], [ix1, -iy0], [ix1, -iy1], [ix0, -iy1]]],
    height: low, slots: { surface },
    metadata: { wright: { roomId: z.roomId, surface: 'ceiling' } },
  }) as AnyNode

  // Fascia strips: plan edge centre + heading (width runs along the edge).
  const edges: [number, number, number, number][] = [
    [(ix0 + ix1) / 2, iy0, ix1 - ix0, 0], [(ix0 + ix1) / 2, iy1, ix1 - ix0, 180],
    [ix0, (iy0 + iy1) / 2, iy1 - iy0, 90], [ix1, (iy0 + iy1) / 2, iy1 - iy0, 270],
  ]
  // The panel recipe spans at most 3 m, so long edges are laid in equal segments.
  edges.forEach(([cx, cy, len, heading], i) => {
    const n = Math.ceil(len / 2.9)
    const seg = len / n
    const alongX = heading === 0 || heading === 180
    for (let k = 0; k < n; k++) {
      const off = -len / 2 + seg * (k + 0.5)
      const [px, py] = alongX ? [cx + off, cy] : [cx, cy + off]
      const id = `procedural-item_${base}-fascia-${i}-${k}`
      nodes[id] = ProceduralItemNode.parse({
        id, name: 'gypsum fascia', parentId: levelId, recipe: RECIPES.wall_panel, visible,
        parameters: { width: seg, depth: 0.02, height: DROP, frame: 0.005 },
        slots: { frame: surface, panel: surface },
        position: [px, low, -py], rotation: [0, ((180 - heading) * Math.PI) / 180, 0],
        metadata: { wright: { roomId: z.roomId, surface: 'ceiling' } },
      }) as AnyNode
    }
  })
  return { nodes, ids: Object.keys(nodes) }
}
