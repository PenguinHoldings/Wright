/**
 * Catalog → room bridge (pillar B): turn a scraped retailer product into a placed scene item.
 *
 * Proxy-first: classify the product to a clean 3D PROXY and place that instantly (no per-product
 * 3D generation, no cost), then BIND the real product for the exact price/link. The viewport
 * shows a good category proxy; the bill and the "View product" link are the real thing. On-demand
 * SAM-3D generation is no longer the critical path (it stays available as an optional "exact 3D"
 * upgrade elsewhere). Shared by the Catalog tab's button and the Resolver's add_to_room tool.
 */
import { dispatch, type DispatchResult } from '../scene/mutators'
import { useScene } from '../scene/store'
import type { Vec2 } from '../scene/types'
import { fetchCatalog, type CatalogRow } from './catalog'
import { matchCatalogRow } from './asset-generate'
import { proxyForProduct } from './product-classifier'

function polygonArea(poly: Vec2[]): number {
  let a = 0
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    a += (poly[j][0] + poly[i][0]) * (poly[j][1] - poly[i][1])
  }
  return Math.abs(a / 2)
}

/** Default placement target when none is given: the largest room's region waypoint. */
export function defaultRegionRef(): string | null {
  const zones = useScene.getState().scene.zones
  if (zones.length === 0) return null
  const largest = zones.reduce((a, b) => (polygonArea(b.polygon) > polygonArea(a.polygon) ? b : a))
  return `region:${largest.id}`
}

export interface AddOutcome {
  result: DispatchResult
  row?: CatalogRow
}

/** Bind a scraped product's commerce facts onto the just-placed item (place_object appends). */
function bindProductToLastItem(row: CatalogRow): void {
  const items = useScene.getState().scene.items
  const placed = items[items.length - 1]
  if (placed) {
    useScene.getState().updateItem(placed.id, {
      product: { title: row.title, price_egp: row.price, url: row.url, retailer: row.retailerName, image: row.image },
      // Carry the product's dominant colour so the render describes the piece in its real colour
      // (B.3), consistent with the manual ProductPicker path. Only when known.
      ...(row.color ? { color: row.color } : {}),
    })
  }
}

/** Place a proxy for a specific catalog row and bind the real product. `at` takes the same
 *  waypoint forms as place_object; omitted → the middle of the largest room. Instant, no cost. */
export async function addRowToRoom(row: CatalogRow, at?: unknown): Promise<AddOutcome> {
  const target = at ?? (defaultRegionRef() ? { ref: defaultRegionRef() } : undefined)
  if (!target) {
    return { result: { tool: 'add_to_room', ok: false, error: 'no room to place into (scene has no zones)' }, row }
  }
  const proxy = proxyForProduct(row.title)
  if (!proxy) {
    return {
      result: { tool: 'add_to_room', ok: false, error: `couldn't tell what kind of piece "${row.title}" is — it may not be a placeable furniture item` },
      row,
    }
  }
  const [placed] = dispatch([{ name: 'place_object', arguments: { asset_key: proxy.key, at: target } }])
  if (!placed.ok) return { result: { ...placed, tool: 'add_to_room' }, row }
  bindProductToLastItem(row)
  const price = row.price != null ? ` · EGP ${Math.round(row.price).toLocaleString('en-US')}` : ''
  return {
    result: { tool: 'add_to_room', ok: true, detail: `${row.title} (${row.retailerName}${price}) — placed` },
    row,
  }
}

/** Resolver tool entry: search the price book by keywords, then place a proxy + bind the real
 *  product. Instant (no generation) — lets the model add a real, exactly-priced piece. */
export async function addQueryToRoom(args: Record<string, unknown>): Promise<DispatchResult> {
  const query = String(args.query ?? '').trim()
  if (!query) return { tool: 'add_to_room', ok: false, error: 'add_to_room needs a `query`' }
  let rows: CatalogRow[]
  try {
    rows = (await fetchCatalog()).rows
  } catch {
    return { tool: 'add_to_room', ok: false, error: 'price book unavailable (backend down or no scrape snapshots)' }
  }
  const row = matchCatalogRow(rows, query, args.category ? String(args.category) : undefined)
  if (!row) {
    return { tool: 'add_to_room', ok: false, error: `no catalog product matched "${query}" — try different keywords or place a built-in asset instead` }
  }
  return (await addRowToRoom(row, args.at)).result
}
