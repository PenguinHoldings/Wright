/**
 * Catalog client — loads the scraped price book (`GET /api/catalog/pricebook`) for the
 * Catalog tab. The payload is the whole snapshot set (a few thousand rows), so it's fetched
 * once and held in a module-level promise for the session — switching tabs never refetches.
 * A hard reload re-pulls it, which is the only time prices could have changed (refresh is an
 * offline job). Per the no-DB rule there's no other persistence.
 */
import { apiUrl } from '../api-base'

export interface CatalogRow {
  title: string
  retailer: string
  retailerName: string
  category: string
  price: number | null
  unit: string
  availability: string | null
  brand: string | null
  image: string | null
  url: string
  /** Dominant colour of the product photo (hex), when known — used to tint the render prompt so
   *  a bound piece comes out its real colour (B.3). */
  color?: string | null
}

export interface CatalogRetailer {
  id: string
  name: string
  count: number
  priced: number
  scraped_at: string | null
}

export interface Catalog {
  retailers: CatalogRetailer[]
  rows: CatalogRow[]
}

let cache: Promise<Catalog> | null = null

export function fetchCatalog(): Promise<Catalog> {
  if (!cache) {
    cache = fetch(apiUrl('/api/catalog/pricebook'))
      .then((r) => {
        if (!r.ok) throw new Error(`catalog ${r.status}`)
        return r.json() as Promise<Catalog>
      })
      .catch((err) => {
        cache = null // let a later mount retry instead of caching the failure
        throw err
      })
  }
  return cache
}
