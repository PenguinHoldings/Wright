/**
 * Item reference resolution — turn a model-supplied `item_ref` into a concrete scene item.
 *
 * The Resolver rarely knows an item's generated id; it says "the sofa", "it", "the white
 * sofa", "the chair I just added". This resolves those deterministically against the scene.
 *
 * Critically, it honors descriptive *qualifiers* (colour/material words like "white",
 * "leather", "linen"): "the white sofa" must hit sofa.white_linen even when a leather sofa
 * is also present. Without that, a qualified ref used to fall back to most-recent-of-category
 * and silently act on the wrong item. When a qualifier is given but matches no item in the
 * named category, we return null rather than guess — a clean "can't find it" beats editing
 * the wrong piece. Ordinal/spatial refs ("the second chair from the window") are a later pass.
 */
import type { ItemNode } from './types'

const categoryOf = (assetKey: string): string => assetKey.split('.')[0] ?? assetKey

/** Tokens of an asset key, e.g. "sofa.white_linen" → ["sofa","white","linen"]. */
const keyTokens = (assetKey: string): string[] => assetKey.toLowerCase().split(/[._\s]+/).filter(Boolean)

const LAST_WORDS = new Set(['it', 'that', 'this', 'last', 'the last one', 'that one', 'the one'])
// Filler words that carry no selection signal; dropped before matching.
const STOP = new Set(['the', 'a', 'an', 'my', 'our', 'please', 'one', 'piece', 'of'])

/**
 * Resolve `ref` to an item, or null. Resolution order:
 *   1. exact item id
 *   2. "it" / "that" / "the last one" → most recently added item
 *   3. qualified ref ("white sofa", "leather chair") → most recent item matching ALL
 *      qualifier tokens (within the named category, if one was given)
 *   4. bare category ("sofa", "chair") → most recently added of that category
 *   5. loose asset-key substring → most recent match
 */
export function resolveItemRef(items: ItemNode[], ref: string): ItemNode | null {
  if (!ref) return null
  const exact = items.find((it) => it.id === ref)
  if (exact) return exact

  const r = ref.trim().toLowerCase()
  if (!r) return null
  if (LAST_WORDS.has(r)) return items[items.length - 1] ?? null

  const mostRecent = (list: ItemNode[]) => [...list].reverse()[0] ?? null

  const categories = new Set(items.map((it) => categoryOf(it.assetKey).toLowerCase()))
  const tokens = r.split(/[^a-z0-9]+/).filter((t) => t && !STOP.has(t))
  const categoryToken = tokens.find((t) => categories.has(t)) ?? null
  const qualifiers = tokens.filter((t) => t !== categoryToken)

  const candidates = categoryToken
    ? items.filter((it) => categoryOf(it.assetKey).toLowerCase() === categoryToken)
    : items

  if (qualifiers.length) {
    const matched = candidates.filter((it) => {
      const toks = keyTokens(it.assetKey)
      return qualifiers.every((q) => toks.some((t) => t.includes(q) || q.includes(t)))
    })
    if (matched.length) return mostRecent(matched)
    // Qualifier given but nothing matches it: only safe to act if there's a single candidate;
    // otherwise refuse to guess the wrong item.
    if (candidates.length === 1) return candidates[0]
    if (categoryToken) return null
  } else if (categoryToken) {
    return mostRecent(candidates)
  }

  // Loose substring fallback (e.g. a partial key the model echoed back).
  return [...items].reverse().find((it) => it.assetKey.toLowerCase().includes(r)) ?? null
}
