/**
 * scale_object — resize a decorative item by a factor.
 *
 * Scaling is whitelisted to categories where size is a *stylistic* choice: art, rugs, and
 * mirrors. Scaling a sofa or table is a modelling error, not a design move (it breaks real-
 * world proportion and collision reasoning), so non-whitelisted categories are rejected with
 * a model-readable error the Resolver can act on. The factor is clamped to a sane band.
 *
 * Size lives in `item.dimensions` (both the box and GLB renderers derive their on-screen
 * scale from it), so scaling is just a multiply — no separate scale field, and whole-scene
 * undo snapshots make it reversible for free.
 */
import type { ItemNode } from './types'

export const SCALABLE = new Set(['art', 'rug', 'mirror'])
export const MIN_FACTOR = 0.5
export const MAX_FACTOR = 2.0

const categoryOf = (assetKey: string): string => assetKey.split('.')[0] ?? assetKey

export interface ScaleResult {
  ok: boolean
  dimensions?: ItemNode['dimensions']
  error?: string
}

export function scaleObject(item: ItemNode, factor: number): ScaleResult {
  const category = categoryOf(item.assetKey)
  if (!SCALABLE.has(category)) {
    return {
      ok: false,
      error: `can't scale a ${category} — only art, rugs, and mirrors can be resized (scaling furniture breaks its real proportions)`,
    }
  }
  if (!Number.isFinite(factor) || factor <= 0) {
    return { ok: false, error: `invalid scale factor: ${factor}` }
  }
  const f = Math.max(MIN_FACTOR, Math.min(MAX_FACTOR, factor))
  return {
    ok: true,
    dimensions: {
      width: item.dimensions.width * f,
      depth: item.dimensions.depth * f,
      height: item.dimensions.height * f,
    },
  }
}
