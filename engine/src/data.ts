/**
 * The shipped data (built by `npm run data` from src/authoring), validated on load.
 */
import { z } from 'zod'
import catalogJson from '../../data/catalog.json'
import looksJson from '../../data/looks.json'
import openJson from '../../data/open.json'
import plansJson from '../../data/plans.json'
import { CatalogEntry, Look, Plan } from './types'

const CatalogFile = z.object({ snapshot: z.string(), entries: z.array(CatalogEntry) })

const catalogFile = CatalogFile.parse(catalogJson)

export const PRICE_SNAPSHOT = catalogFile.snapshot
export const CATALOG: readonly CatalogEntry[] = catalogFile.entries
export const LOOKS: readonly Look[] = z.array(Look).parse(looksJson)
export const PLANS: readonly Plan[] = z.array(Plan).parse(plansJson)

/**
 * The open pool: every other IKEA product with a 3D model and a size. The designer chooses from it
 * (a piece is placed in one real room, and checked there); the looks and the style compiler don't.
 */
export const OPEN: readonly CatalogEntry[] = z.object({ entries: z.array(CatalogEntry) }).parse(openJson).entries

const byId = new Map([...CATALOG, ...OPEN].map((e) => [e.id, e]))

export function entry(id: string): CatalogEntry {
  const e = byId.get(id)
  if (!e) throw new Error(`Unknown catalog entry ${id}`)
  return e
}

export const maybeEntry = (id: string): CatalogEntry | undefined => byId.get(id)

/** Made-to-measure pieces (a design's `custom`), registered at runtime like drawn plans. */
export function registerEntry(e: CatalogEntry): CatalogEntry {
  byId.set(e.id, e)
  return e
}

export function look(id: string): Look {
  const l = LOOKS.find((x) => x.id === id)
  if (!l) throw new Error(`Unknown look ${id}`)
  return l
}

/** Plans drawn by people (REWORK.md §4), registered at runtime from a design's draft. */
const customPlans = new Map<string, Plan>()

export function registerPlan(p: Plan): Plan {
  customPlans.set(p.id, p)
  return p
}

export function plan(id: string): Plan {
  const p = PLANS.find((x) => x.id === id) ?? customPlans.get(id)
  if (!p) throw new Error(`Unknown plan ${id}`)
  return p
}
