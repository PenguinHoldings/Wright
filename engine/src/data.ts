/**
 * The shipped data (built by `npm run data` from src/authoring), validated on load.
 */
import { z } from 'zod'
import catalogJson from '../../data/catalog.json'
import looksJson from '../../data/looks.json'
import plansJson from '../../data/plans.json'
import { CatalogEntry, Look, Plan } from './types'

const CatalogFile = z.object({ snapshot: z.string(), entries: z.array(CatalogEntry) })

const catalogFile = CatalogFile.parse(catalogJson)

export const PRICE_SNAPSHOT = catalogFile.snapshot
export const CATALOG: readonly CatalogEntry[] = catalogFile.entries
export const LOOKS: readonly Look[] = z.array(Look).parse(looksJson)
export const PLANS: readonly Plan[] = z.array(Plan).parse(plansJson)

const byId = new Map(CATALOG.map((e) => [e.id, e]))

export function entry(id: string): CatalogEntry {
  const e = byId.get(id)
  if (!e) throw new Error(`Unknown catalog entry ${id}`)
  return e
}

export const maybeEntry = (id: string): CatalogEntry | undefined => byId.get(id)

export function look(id: string): Look {
  const l = LOOKS.find((x) => x.id === id)
  if (!l) throw new Error(`Unknown look ${id}`)
  return l
}

export function plan(id: string): Plan {
  const p = PLANS.find((x) => x.id === id)
  if (!p) throw new Error(`Unknown plan ${id}`)
  return p
}
