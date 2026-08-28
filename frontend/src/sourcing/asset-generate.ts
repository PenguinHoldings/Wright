/**
 * On-demand asset generation client — catalog product photo → placeable GLB.
 *
 * POST /api/assets/generate runs Meta SAM 3D (via FAL) on the retailer's product image,
 * saves the GLB under /assets/, and appends the entry to the backend asset catalog.
 * Generation costs real money (~$0.02/asset, cached per product after the first run) —
 * every UI that triggers it shows the cost disclaimer (`GEN_COST_NOTE`).
 *
 * After a successful generation the module-level asset cache is refreshed so
 * `getAsset(key)` (and therefore place_object) resolves the new key immediately.
 */
import { loadAssets, type Asset } from '../scene/asset-catalog'
import { bearerHeader } from '../auth/store'
import type { CatalogRow } from './catalog'
import { apiUrl } from '../api-base'

export interface GenerateResult {
  asset: Asset
  cached: boolean
  cost_usd: number
}

/** The honest price tag shown next to every generate affordance. */
export const GEN_COST_NOTE = '≈ $0.02 per asset (FAL · SAM 3D) — one-time; re-adding is cached & free'

export async function generateAsset(req: {
  image_url: string
  name: string
  category?: string
  dimensions?: { width: number; depth: number; height: number }
  prompt?: string
}): Promise<GenerateResult> {
  const res = await fetch(apiUrl('/api/assets/generate'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...bearerHeader() },
    body: JSON.stringify(req),
  })
  if (!res.ok) {
    let detail = `generation failed (${res.status})`
    try {
      const body = await res.json()
      if (body?.detail) detail = String(body.detail)
    } catch { /* keep the status fallback */ }
    throw new Error(detail)
  }
  const out = (await res.json()) as GenerateResult
  // The new key must resolve for place_object in this same turn, so bypass the dedup cache
  // and genuinely refetch — the cached catalog predates the asset we just generated.
  loadAssets.reset()
  await loadAssets()
  return out
}

/** Best price-book match for a keyword query — token-overlap scored, preferring rows
 *  that have an image (required to generate), a price, and stock. */
export function matchCatalogRow(rows: CatalogRow[], query: string, category?: string): CatalogRow | null {
  const tokens = query.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length > 1)
  if (tokens.length === 0) return null
  const cat = category?.toLowerCase()
  let best: CatalogRow | null = null
  let bestScore = 0
  for (const r of rows) {
    if (!r.image) continue
    if (cat && !`${r.category} ${r.title}`.toLowerCase().includes(cat)) continue
    const hay = `${r.title} ${r.brand ?? ''} ${r.category} ${r.retailerName}`.toLowerCase()
    let score = 0
    for (const t of tokens) if (hay.includes(t)) score += 1
    if (score === 0) continue
    score += (r.price != null ? 0.5 : 0) + (r.availability === 'in_stock' ? 0.25 : 0)
    if (score > bestScore) { bestScore = score; best = r }
  }
  // Demand at least half the query tokens matched — a 1-of-6 hit is noise, not a match.
  return best && bestScore >= tokens.length / 2 ? best : null
}
