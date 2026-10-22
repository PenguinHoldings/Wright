/**
 * The shared taste pool (docs/archive/taste-design.md §2): the whole catalog — every look's options plus
 * the IKEA products no look uses — each tagged on the taste vocabulary (data/tags.json, built by
 * `npm run data`).
 */
import { z } from 'zod'
import tagsJson from '../../../data/tags.json'
import { CATALOG } from '../data'
import type { CatalogEntry } from '../types'
import { Tags } from './vocabulary'

export const POOL: readonly CatalogEntry[] = CATALOG
export const POOL_TAGS: Readonly<Record<string, Tags>> = z.record(z.string(), Tags).parse(tagsJson)

/** Tags for pieces made at runtime (custom pieces), registered alongside the shipped ones. */
const runtimeTags = new Map<string, Tags>()
export const registerTags = (id: string, t: Tags) => { runtimeTags.set(id, t) }

export function tagsOf(id: string): Tags {
  const t = POOL_TAGS[id] ?? runtimeTags.get(id)
  if (!t) throw new Error(`No taste tags for ${id}`)
  return t
}
