/**
 * The shared taste pool (docs/taste-design.md §2): every catalog entry plus the IKEA products
 * no look uses yet, each tagged on the taste vocabulary. Built by `npm run data` into
 * data/pool.json. Kept out of the main engine entry so the app only loads it where taste is used.
 */
import { z } from 'zod'
import poolJson from '../../../data/pool.json'
import { CATALOG } from '../data'
import { CatalogEntry } from '../types'
import { Tags } from './vocabulary'

const PoolFile = z.object({ extra: z.array(CatalogEntry), tags: z.record(z.string(), Tags) })
const file = PoolFile.parse(poolJson)

export const POOL: readonly CatalogEntry[] = [...CATALOG, ...file.extra]
export const POOL_TAGS: Readonly<Record<string, Tags>> = file.tags

const byId = new Map(POOL.map((e) => [e.id, e]))
export const poolEntry = (id: string): CatalogEntry | undefined => byId.get(id)

export function tagsOf(id: string): Tags {
  const t = POOL_TAGS[id]
  if (!t) throw new Error(`No taste tags for ${id}`)
  return t
}
