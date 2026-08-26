/**
 * Catalog → room bridge: turn a scraped retailer product into a placed scene item.
 *
 * Shared by the Catalog tab's "Add to room" button and the Resolver's add_to_room tool:
 * generate the product's 3D asset on demand (SAM 3D via the backend, cached per product),
 * refresh the asset catalog, then place it through the normal place_object mutator so
 * collision, undo, edit-memory, and camera-follow all behave exactly like any other edit.
 */
import { dispatch, type DispatchResult } from '../scene/mutators'
import { useScene } from '../scene/store'
import type { Vec2 } from '../scene/types'
import { fetchCatalog, type CatalogRow } from './catalog'
import { generateAsset, matchCatalogRow, type GenerateResult } from './asset-generate'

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
  gen?: GenerateResult
  row?: CatalogRow
}

/** Generate the asset for a specific catalog row and place it. `at` takes the same
 *  waypoint forms as place_object; omitted → the middle of the largest room. */
export async function addRowToRoom(
  row: CatalogRow,
  at?: unknown,
  dimensions?: { width: number; depth: number; height: number },
): Promise<AddOutcome> {
  if (!row.image) {
    return { result: { tool: 'add_to_room', ok: false, error: `"${row.title}" has no product image to generate from` }, row }
  }
  let gen: GenerateResult
  try {
    gen = await generateAsset({
      image_url: row.image,
      name: row.title,
      category: row.category,
      dimensions,
    })
  } catch (e) {
    return { result: { tool: 'add_to_room', ok: false, error: e instanceof Error ? e.message : String(e) }, row }
  }
  const target = at ?? (defaultRegionRef() ? { ref: defaultRegionRef() } : undefined)
  if (!target) {
    return { result: { tool: 'add_to_room', ok: false, error: 'no room to place into (scene has no zones)' }, gen, row }
  }
  const [placed] = dispatch([{ name: 'place_object', arguments: { asset_key: gen.asset.key, at: target } }])
  if (!placed.ok) return { result: { ...placed, tool: 'add_to_room' }, gen, row }
  // Bind the real product to the just-placed item so the bill prices it EXACTLY (pillar B) —
  // the generated GLB is only the proxy; these are the commerce facts. place_object appends,
  // so the new item is the last one.
  const items = useScene.getState().scene.items
  const placedItem = items[items.length - 1]
  if (placedItem) {
    useScene.getState().updateItem(placedItem.id, {
      product: { title: row.title, price_egp: row.price, url: row.url, retailer: row.retailerName, image: row.image },
    })
  }
  const price = row.price != null ? ` · EGP ${Math.round(row.price).toLocaleString('en-US')}` : ''
  const genNote = gen.cached ? 'cached asset' : `generated for ~$${gen.cost_usd.toFixed(2)}`
  return {
    result: {
      tool: 'add_to_room',
      ok: true,
      detail: `${row.title} (${row.retailerName}${price}) — ${genNote}; ${placed.detail ?? 'placed'}`,
    },
    gen,
    row,
  }
}

/** Resolver tool entry: search the price book by keywords, then generate + place. */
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
  const dims = args.dimensions as { width: number; depth: number; height: number } | undefined
  return (await addRowToRoom(row, args.at, dims)).result
}
