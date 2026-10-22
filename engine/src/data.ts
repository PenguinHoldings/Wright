/**
 * The shipped data (built by `npm run data` from src/authoring), validated on load.
 */
import { z } from 'zod'
import { withRoomChoices } from './layout/auto'
import catalogJson from '../../data/catalog.json'
import looksJson from '../../data/looks.json'
import sizesJson from '../../data/ikea-sizes.json'
import openJson from '../../data/open.json'
import photoColoursJson from '../../data/photo-colours.json'
import plansJson from '../../data/plans.json'
import { CatalogEntry, Look, Plan, SIZED_SLOTS } from './types'

const CatalogFile = z.object({ snapshot: z.string(), entries: z.array(CatalogEntry) })

const catalogFile = CatalogFile.parse(catalogJson)

export const PRICE_SNAPSHOT = catalogFile.snapshot
export const CATALOG: readonly CatalogEntry[] = catalogFile.entries
export const LOOKS: readonly Look[] = z.array(Look).parse(looksJson)
export const PLANS: readonly Plan[] = z.array(Plan).parse(plansJson).map(withRoomChoices)

/**
 * The open pool: every other IKEA product with a 3D model and a size. The designer chooses from it
 * (a piece is placed in one real room, and checked there); the looks and the style compiler don't.
 */
export const OPEN: readonly CatalogEntry[] = z.object({ entries: z.array(CatalogEntry) }).parse(openJson).entries

/**
 * A real product's main colour, measured from its own photograph (scripts/photo-colours.ts): its name
 * rarely says it. Only for ranking what the designer's search offers — never for taste tags.
 */
export const PHOTO_COLOUR = photoColoursJson as unknown as Record<string, string>

const byId = new Map([...CATALOG, ...OPEN].map((e) => [e.id, e]))

export function entry(id: string): CatalogEntry {
  const e = byId.get(id)
  if (!e) throw new Error(`Unknown catalog entry ${id}`)
  return e
}

export const maybeEntry = (id: string): CatalogEntry | undefined => byId.get(id)

/**
 * A product at the size its 3D model really is. IKEA's published measurements differ from the model
 * for about one product in four (width and depth swapped, an arched lamp's reach), and what stands in
 * the room is the model — so anything that PLACES a piece uses this. The entry itself is unchanged
 * (the looks and the style compiler were tuned on the published sizes); products sold by size (beds,
 * rugs, wardrobes) keep theirs, since they are scaled to the place they're given.
 */
const SIZES = sizesJson as unknown as Record<string, [number, number, number]>
export function sized(e: CatalogEntry): CatalogEntry {
  const s = e.asset?.kind === 'ikea' && !(SIZED_SLOTS as readonly string[]).includes(e.category) ? SIZES[e.asset.id] : undefined
  return s && e.dims && (Math.abs(s[0] - e.dims.w) > 0.02 || Math.abs(s[1] - e.dims.d) > 0.02) ? { ...e, dims: { w: s[0], d: s[1], h: s[2] } } : e
}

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

/** Plans drawn by people (docs/archive/REWORK.md §4), registered at runtime from a design's draft. */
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
