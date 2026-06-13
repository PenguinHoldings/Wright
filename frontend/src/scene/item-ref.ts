/**
 * Item reference resolution — turn a model-supplied `item_ref` into a concrete scene item.
 *
 * The Resolver rarely knows an item's generated id; it says "the sofa", "it", "the chair I
 * just added". This resolves those deterministically against the scene (and, for "it"/"that",
 * the most recent placement). Ordinal and spatial refs ("the second chair from the window")
 * are a later pass (A3) — this covers id, category, and last-placed, which is what
 * delete/swap/duplicate/rotate need today.
 */
import type { ItemNode } from './types'

const categoryOf = (assetKey: string): string => assetKey.split('.')[0] ?? assetKey

const LAST_WORDS = new Set(['it', 'that', 'this', 'last', 'the last one', 'that one', 'the one'])

/**
 * Resolve `ref` to an item, or null. Resolution order:
 *   1. exact item id
 *   2. "it" / "that" / "the last one" → most recently added item
 *   3. category ("sofa", "chair", "lamp") → most recently added item of that category
 *   4. loose asset-key substring → most recent match
 */
export function resolveItemRef(items: ItemNode[], ref: string): ItemNode | null {
  if (!ref) return null
  const exact = items.find((it) => it.id === ref)
  if (exact) return exact

  const r = ref.trim().toLowerCase()
  if (!r) return null
  if (LAST_WORDS.has(r)) return items[items.length - 1] ?? null

  return (
    [...items].reverse().find(
      (it) => categoryOf(it.assetKey).toLowerCase() === r || it.assetKey.toLowerCase().includes(r),
    ) ?? null
  )
}
