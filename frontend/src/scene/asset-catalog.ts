/**
 * Asset catalog — the furniture vocabulary the Resolver places (loaded from the backend).
 * Boxes stand in for GLBs in the 3D view; dimensions drive the placeholder geometry.
 */
import { apiUrl } from '../api-base'
import { assetUrl } from '../asset-base'
import { KITCHEN_ASSETS } from './kitchen-assets'
import { once } from '../once'

export interface Asset {
  key: string
  name: string
  category: string
  profile_tags: string[]
  glb_url: string
  dimensions: { width: number; depth: number; height: number }
  description: string
  /** Per-asset corrective transforms applied at render — Sketchfab GLBs ship facing
   *  arbitrary axes, so we offset their natural orientation here once and reason about
   *  placement in scene coordinates everywhere else. `liftY` nudges the asset up off the
   *  floor (metres) to kill z-fighting on flat pieces like rugs. */
  transform?: { rotationY?: number; liftY?: number }
  /** Real-product commerce fields (batch-generated from the scraped pricebook, Phase 2).
   *  When present, this asset IS a buyable Cairo product and its bill price is exact. */
  price_egp?: number
  retailer?: string
  product_url?: string
  generated?: boolean
  /** Author + license for a web-sourced proxy GLB (e.g. Poly Pizza CC-BY). Required to credit
   *  the model — see backend/data/asset-credits.md. */
  attribution?: string
}

// Kitchen cabinets/appliances are parametric (no GLB) and always available — independent of the
// backend fetch — so a kitchen is editable even offline and in tests. Backend furniture is
// merged on top when it loads.
let CACHE: Asset[] = [...KITCHEN_ASSETS]

async function fetchAssets(): Promise<void> {
  try {
    const res = await fetch(apiUrl('/api/catalog/assets'))
    if (!res.ok) {
      console.error(`[catalog] /api/catalog/assets returned ${res.status}`, await res.text())
      return
    }
    const data = await res.json()
    if (!Array.isArray(data)) {
      console.error('[catalog] expected array, got', data)
      return
    }
    // Point GLB URLs at the asset base (R2/CDN in prod; unchanged relative /assets in dev), then
    // keep the parametric kitchen assets alongside the fetched furniture.
    const fetched = (data as Asset[]).map((a) => ({ ...a, glb_url: assetUrl(a.glb_url) }))
    CACHE = [...fetched, ...KITCHEN_ASSETS]
    console.info(`[catalog] loaded ${fetched.length} assets (+${KITCHEN_ASSETS.length} kitchen)`)
  } catch (err) {
    console.error('[catalog] fetch failed (backend down? proxy misconfigured?):', err)
  }
}

/** Load the backend furniture catalog. Deduped: App, Home and the pickers all boot it, and
 *  StrictMode doubles every effect in dev. `loadAssets.reset()` forces a refetch (used after
 *  generating a new asset, which must resolve in the same turn). */
export const loadAssets = once(fetchAssets)

export const getAsset = (key: string): Asset | undefined => CACHE.find((a) => a.key === key)
export const allAssets = (): Asset[] => CACHE

/** Test-only: seed the catalog without the network (vitest has no backend). */
export const _setCatalogForTest = (assets: Asset[]): void => { CACHE = assets }
