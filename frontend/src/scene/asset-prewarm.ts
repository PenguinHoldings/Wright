/**
 * Prewarm likely GLBs while the model is thinking.
 *
 * Placing a piece is not done when the tool call lands — the GLB still has to arrive. Measured
 * against R2: the median asset is 2.5 MB and a sofa takes ~1.5s to download, which is MORE
 * than a whole model turn costs. Until then the viewport shows a placeholder box.
 *
 * The fetch does not have to happen then, though. A turn spends ~2.7s waiting on the model
 * with the network completely idle, and at submit time we already know what the user asked
 * for even if we don't yet know which asset the model will choose. So: token-match the brief
 * against the catalog and warm the few most likely GLBs into the HTTP cache during that
 * window. When the tool call arrives, the bytes are already local.
 *
 * Two deliberate choices:
 *
 *   - Plain `fetch`, NOT useGLTF.preload. preload also PARSES and uploads to the GPU, which is
 *     what made warming the library freeze the app for seconds (see SceneCanvas). A bare fetch
 *     only fills the HTTP cache; the parse still happens once, later, when the piece is really
 *     placed.
 *   - A hard cap on how many. A wrong guess costs bandwidth, so this stays a small bet on the
 *     most likely handful rather than a broad prefetch.
 */
import { allAssets } from './asset-catalog'

/** Never warm more than this per turn — a wrong guess costs the user bandwidth. */
const MAX_PREWARM = 4

/** Words that match half the catalog and so carry no signal. */
const STOP = new Set([
  'add', 'a', 'an', 'the', 'to', 'in', 'on', 'of', 'and', 'or', 'with', 'for', 'my', 'me',
  'please', 'put', 'place', 'some', 'that', 'this', 'it', 'is', 'are', 'make', 'set', 'into',
  'room', 'living', 'bedroom', 'kitchen', 'wall', 'floor', 'left', 'right', 'back', 'front',
  'new', 'can', 'you', 'i', 'want', 'would', 'like', 'up', 'at', 'by', 'next', 'near',
])

const tokens = (text: string): string[] =>
  text.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length > 2 && !STOP.has(t))

/** Assets whose key/name/category overlap the brief, best first. */
export function rankAssetsForBrief(text: string, max = MAX_PREWARM): string[] {
  const want = tokens(text)
  if (want.length === 0) return []

  const scored = allAssets()
    .filter((a) => a.glb_url)
    .map((a) => {
      const cat = (a.category ?? '').toLowerCase()
      const catWord = (a.key.split('.')[0] ?? '').toLowerCase()
      // A KIND must be named before anything is warmed. Descriptors alone are not enough:
      // "paint the wall a warm off-white" was pulling in white sofas, which is bandwidth
      // spent on a request that places no furniture at all.
      const named = want.some((t) => t === cat || t === catWord || cat.includes(t) || catWord.includes(t))
      if (!named) return { url: a.glb_url, score: 0 }

      const hay = `${a.key} ${a.name ?? ''} ${cat}`.toLowerCase()
      // Descriptors then decide WHICH of that kind -- "white" picks the white sofa.
      let score = 3 + want.filter((t) => hay.includes(t)).length
      if (want.includes(cat)) score += 1
      return { url: a.glb_url, score }
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)

  const seen = new Set<string>()
  const out: string[] = []
  for (const s of scored) {
    if (seen.has(s.url)) continue
    seen.add(s.url)
    out.push(s.url)
    if (out.length >= max) break
  }
  return out
}

/** URLs already warmed this session — never pay for the same asset twice. */
const warmed = new Set<string>()

/**
 * Warm the GLBs a brief is likely to need. Fire-and-forget: never throws, never blocks the
 * turn, and a failure just means the asset loads normally later.
 */
export function prewarmForBrief(text: string): string[] {
  if (typeof fetch !== 'function') return []
  const urls = rankAssetsForBrief(text).filter((u) => !warmed.has(u))
  for (const url of urls) {
    warmed.add(url)
    try {
      // `priority: low` keeps this behind the chat request itself on the connection.
      void fetch(url, { priority: 'low' } as RequestInit).catch(() => warmed.delete(url))
    } catch {
      warmed.delete(url)
    }
  }
  return urls
}

/** Test-only: forget what has been warmed. */
export const _resetPrewarmForTest = (): void => { warmed.clear() }
