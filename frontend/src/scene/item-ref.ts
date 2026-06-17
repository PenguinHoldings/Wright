/**
 * Item reference resolution — turn a model-supplied `item_ref` into a concrete scene item.
 *
 * The Resolver rarely knows an item's generated id; it says "the sofa", "it", "the white
 * sofa", "the chair I just added", "the chair near the hearth", "the sofa in the kitchen",
 * "the second chair from the window". This resolves those deterministically against the
 * scene — no vision, the same leverage the waypoint index gives surfaces (main.tex §3.1).
 *
 * Resolution is layered, most-specific first. Each layer narrows a candidate set:
 *   1. exact item id
 *   2. selection ref ("this" / "the selected one") → the canvas-selected item, if any
 *   3. back-ref ("it" / "that" / "the last one") → most recently added item
 *   4. ordinal + class ("the second chair", "the first sofa from the window")
 *   5. class + region ("the sofa in the reading nook")  — needs scene context
 *   6. proximity to a focal point ("the chair near the hearth") — needs registry context
 *   7. colour / material qualifier ("the white sofa") within a category
 *   8. bare category ("sofa") → most recent of that category
 *   9. loose asset-key substring
 *
 * Layers 4–6 are skipped when no `ctx` (scene/registry) is supplied, so the bare
 * `resolveItemRef(items, ref)` form stays valid for callers and tests that don't need them.
 * When a qualifier or region is given but matches no item among several candidates, we return
 * null rather than guess — a clean "can't find it" beats editing the wrong piece.
 */
import type { ItemNode, Scene, Vec2 } from './types'
import type { WaypointRegistry } from './waypoints'

export interface RefContext {
  scene?: Scene
  registry?: WaypointRegistry
  /** Id of the item currently selected in the canvas, if any. Resolves "this"/"selected". */
  selectionItemId?: string | null
}

const categoryOf = (assetKey: string): string => assetKey.split('.')[0] ?? assetKey

/** Tokens of an asset key, e.g. "sofa.white_linen" → ["sofa","white","linen"]. */
const keyTokens = (assetKey: string): string[] => assetKey.toLowerCase().split(/[._\s]+/).filter(Boolean)

const LAST_WORDS = new Set(['it', 'that', 'this', 'last', 'the last one', 'that one', 'the one'])
const SELECTION_WORDS = new Set(['this', 'this one', 'the selected one', 'selected', 'the selection'])
// Filler words that carry no selection signal; dropped before matching.
const STOP = new Set(['the', 'a', 'an', 'my', 'our', 'please', 'one', 'piece', 'of'])
// Words that signal a proximity query, and the prepositions that introduce a region.
const NEAR_WORDS = new Set(['near', 'nearest', 'closest', 'by', 'beside', 'next', 'against', 'at', 'to'])
const ORDINALS: Record<string, number> = {
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6,
  '1st': 1, '2nd': 2, '3rd': 3, '4th': 4, '5th': 5, '6th': 6,
}

const dist = (a: Vec2, b: Vec2): number => Math.hypot(a[0] - b[0], a[1] - b[1])
const mostRecent = (list: ItemNode[]): ItemNode | null => list[list.length - 1] ?? null

/** Even-odd point-in-polygon test. */
function inPolygon(p: Vec2, poly: Vec2[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j]
    const intersect = yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi
    if (intersect) inside = !inside
  }
  return inside
}

/** Find the zone (polygon) the phrase names, by category or name word; null if none. */
function zoneFor(scene: Scene | undefined, tokens: string[]): Vec2[] | null {
  if (!scene) return null
  const set = new Set(tokens)
  for (const z of scene.zones) {
    const words = [z.category.toLowerCase(), ...z.name.toLowerCase().split(/[^a-z0-9]+/)].filter(Boolean)
    if (words.some((w) => set.has(w))) return z.polygon
  }
  return null
}

/** Find the focal point the phrase refers to (hearth/fireplace/tv/window/…); null if none. */
function focalFor(registry: WaypointRegistry | undefined, tokens: string[]): Vec2 | null {
  if (!registry) return null
  const set = new Set(tokens)
  for (const [name, fp] of Object.entries(registry.focalPoints)) {
    const words = [fp.source, ...name.split(':')[1].split('_'), ...fp.description.toLowerCase().split(/[^a-z0-9]+/)]
    if (words.some((w) => w && set.has(w))) return fp.position
  }
  // "fireplace" → focal source "hearth": handle the common synonym explicitly.
  if (set.has('fireplace') && registry.focalPoints['focal_point:hearth']) return registry.focalPoints['focal_point:hearth'].position
  return null
}

export function resolveItemRef(items: ItemNode[], ref: string, ctx: RefContext = {}): ItemNode | null {
  if (!ref) return null
  const exact = items.find((it) => it.id === ref)
  if (exact) return exact

  const r = ref.trim().toLowerCase()
  if (!r) return null

  // Selection ref wins over back-ref (explicit click beats "the last one"); see Plan A.
  if (SELECTION_WORDS.has(r) && ctx.selectionItemId) {
    const sel = items.find((it) => it.id === ctx.selectionItemId)
    if (sel) return sel
  }
  if (LAST_WORDS.has(r)) return mostRecent(items)

  const categories = new Set(items.map((it) => categoryOf(it.assetKey).toLowerCase()))
  const rawTokens = r.split(/[^a-z0-9]+/).filter(Boolean)
  const tokens = rawTokens.filter((t) => !STOP.has(t))
  const categoryToken = tokens.find((t) => categories.has(t)) ?? null

  let candidates = categoryToken
    ? items.filter((it) => categoryOf(it.assetKey).toLowerCase() === categoryToken)
    : items

  // ── class + region: "the sofa in the kitchen" / "the chair in the reading nook" ──
  const regionPoly = zoneFor(ctx.scene, tokens)
  if (regionPoly) {
    const inZone = candidates.filter((it) => inPolygon(it.position, regionPoly))
    // Only commit to the region filter if it leaves something; an empty result among a
    // named region means "no such item there" → fall through to null below if class-scoped.
    if (inZone.length) candidates = inZone
    else if (categoryToken) return null
  }

  // ── proximity: "the chair near the hearth", "the lamp by the window" ──
  if (rawTokens.some((t) => NEAR_WORDS.has(t))) {
    const focal = focalFor(ctx.registry, tokens)
    if (focal && candidates.length) {
      return [...candidates].sort((a, b) => dist(a.position, focal) - dist(b.position, focal))[0]
    }
  }

  // ── ordinal: "the second chair", "the first sofa from the window" ──
  const ordinalToken = tokens.find((t) => t in ORDINALS)
  const wantsLast = tokens.includes('last')
  if ((ordinalToken || wantsLast) && candidates.length) {
    // Sort order: distance from a named focal point if one is referenced ("from the window"),
    // else left-to-right by x (west→east), the documented enter-frame approximation.
    const focal = focalFor(ctx.registry, tokens)
    const ordered = focal
      ? [...candidates].sort((a, b) => dist(a.position, focal) - dist(b.position, focal))
      : [...candidates].sort((a, b) => a.position[0] - b.position[0] || a.position[1] - b.position[1])
    if (wantsLast) return ordered[ordered.length - 1]
    const idx = ORDINALS[ordinalToken!] - 1
    return ordered[idx] ?? null
  }

  // ── colour / material qualifier within the (possibly region-narrowed) candidate set ──
  const qualifiers = tokens.filter((t) => t !== categoryToken && !(t in ORDINALS) && !NEAR_WORDS.has(t))
  if (qualifiers.length) {
    const matched = candidates.filter((it) => {
      const toks = keyTokens(it.assetKey)
      return qualifiers.every((q) => toks.some((t) => t.includes(q) || q.includes(t)))
    })
    if (matched.length) return mostRecent(matched)
    // Qualifier given but nothing matches: only safe to act if there's a single candidate.
    if (candidates.length === 1) return candidates[0]
    if (categoryToken) return null
  } else if (categoryToken) {
    return mostRecent(candidates)
  }

  // Loose substring fallback (e.g. a partial key the model echoed back).
  return [...items].reverse().find((it) => it.assetKey.toLowerCase().includes(r)) ?? null
}
