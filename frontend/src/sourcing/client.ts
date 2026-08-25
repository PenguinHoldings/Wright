/**
 * Sourcing client — turns a scene selection into real, buyable products via the stateless
 * backend (`POST /api/source`). Free web search is slow and rate-limited, so every result is
 * memoized in `localStorage` keyed by asset key / normalized material query — re-opening a
 * piece (or the shop drawer) is instant and costs no upstream call. Per the no-DB rule,
 * `localStorage` is the only persistence.
 */
import { getAsset } from '../scene/asset-catalog'
import { apiUrl } from '../api-base'

export interface ProductMatch {
  title: string
  retailer: string
  url: string
  image: string | null
  price: string | null
  source: 'curated' | 'search'
}

export interface SourceResult {
  exact: ProductMatch[]
  similar: ProductMatch[]
}

export type SourceRequest =
  | { kind: 'item'; assetKey: string }
  | { kind: 'material'; query: string }

const CACHE_PREFIX = 'wright.sourcing.'
const EMPTY: SourceResult = { exact: [], similar: [] }

const cacheKey = (req: SourceRequest): string =>
  req.kind === 'item'
    ? `${CACHE_PREFIX}item.${req.assetKey}`
    : `${CACHE_PREFIX}material.${req.query.trim().toLowerCase()}`

function readCache(key: string): SourceResult | null {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as SourceResult) : null
  } catch {
    return null
  }
}

function writeCache(key: string, value: SourceResult): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* quota / private mode — sourcing just won't memoize, no functional loss */
  }
}

/**
 * Fetch buyable products for a selection. Returns cached results when present. Never throws —
 * a backend/search failure resolves to empty `{exact, similar}` so the UI degrades to an empty
 * state. Empty results are NOT cached, so a transient failure can be retried by reopening.
 */
export async function fetchSources(req: SourceRequest): Promise<SourceResult> {
  const key = cacheKey(req)
  const cached = readCache(key)
  if (cached) return cached

  const body =
    req.kind === 'item'
      ? {
          kind: 'item',
          assetKey: req.assetKey,
          name: getAsset(req.assetKey)?.name,
          description: getAsset(req.assetKey)?.description,
        }
      : { kind: 'material', query: req.query }

  try {
    const res = await fetch(apiUrl('/api/source'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (!res.ok) {
      console.error(`[sourcing] /api/source returned ${res.status}`)
      return EMPTY
    }
    const data = (await res.json()) as SourceResult
    const result: SourceResult = { exact: data.exact ?? [], similar: data.similar ?? [] }
    if (result.exact.length || result.similar.length) writeCache(key, result)
    return result
  } catch (err) {
    console.error('[sourcing] fetch failed (backend down?):', err)
    return EMPTY
  }
}
