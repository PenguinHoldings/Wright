/**
 * The taste vocabulary (docs/archive/taste-design.md §3): the dimensions a profile and every pool entry
 * are described on. Scales run −1…+1; sets take one value; multi-sets take several.
 *
 * Contrast, density and symmetry describe a whole room, not a product, so products are never
 * tagged on them — the style compiler uses them when composing.
 */
import { z } from 'zod'

export const SCALES = {
  lightness: ['dark, moody', 'light, airy'],
  temperature: ['cool', 'warm'],
  saturation: ['muted', 'rich'],
  contrast: ['tonal', 'high contrast'],
  wood_presence: ['little wood', 'lots of wood'],
  sheen: ['matte', 'gloss, polished'],
  line: ['rectilinear', 'curved'],
  weight: ['light, leggy', 'grounded, heavy'],
  ornament: ['plain', 'detailed'],
  formality: ['relaxed, low', 'upright, formal'],
  pattern: ['plain', 'layered pattern'],
  density: ['minimal', 'collected'],
  symmetry: ['relaxed', 'symmetrical'],
} as const satisfies Record<string, readonly [string, string]>
export type Scale = keyof typeof SCALES
export const SCALE_DIMS = Object.keys(SCALES) as Scale[]

export const SETS = {
  neutral: ['white', 'cream', 'beige', 'greige', 'grey'],
  accent: ['none', 'green', 'blue', 'terracotta', 'mustard', 'brown', 'black', 'red', 'purple'],
  wood_tone: ['none', 'pale', 'mid', 'dark'],
  stone: ['none', 'marble', 'travertine', 'terrazzo', 'dark'],
  metal: ['brass', 'bronze', 'black', 'chrome'],
  floor: ['stone', 'wood', 'marble', 'terrazzo'],
  ceiling: ['flat', 'cove', 'stepped', 'coffered', 'beams'],
  walls: ['paint', 'limewash', 'panelling', 'stone'],
  doors: ['flush', 'panelled', 'arched'],
} as const satisfies Record<string, readonly string[]>
export type SetDim = keyof typeof SETS
export const SET_DIMS = Object.keys(SETS) as SetDim[]

export const MULTIS = {
  textiles: ['linen', 'boucle', 'velvet', 'leather', 'rattan'],
} as const satisfies Record<string, readonly string[]>
export type MultiDim = keyof typeof MULTIS
export const MULTI_DIMS = Object.keys(MULTIS) as MultiDim[]

export type Dim = Scale | SetDim | MultiDim
export const DIMS: readonly Dim[] = [...SCALE_DIMS, ...SET_DIMS, ...MULTI_DIMS]

/** Room-level dimensions: never on a product. */
export const ROOM_DIMS: readonly Scale[] = ['contrast', 'density', 'symmetry']

/**
 * Where a tag came from. Weak sources count for less and can be replaced later:
 * `authored` — written by us (finish specs, look palettes, S3 prompt vectors);
 * `hand` — hand-tagged per IKEA product family; `parsed` — derived from names, colourways,
 * material values; `vision` — read from a photo (waits for the testing budget).
 */
export const TAG_SOURCES = ['authored', 'hand', 'parsed', 'vision'] as const
export const TagSource = z.enum(TAG_SOURCES)
export type TagSource = z.infer<typeof TagSource>
export const SOURCE_WEIGHT: Record<TagSource, number> = { authored: 1, hand: 0.8, vision: 0.7, parsed: 0.6 }

export const Tag = z.object({
  v: z.union([z.number().min(-1).max(1), z.string(), z.array(z.string()).min(1)]),
  src: TagSource,
})
export type Tag = z.infer<typeof Tag>

export const Tags = z.partialRecord(z.enum(DIMS as [Dim, ...Dim[]]), Tag).superRefine((tags, ctx) => {
  for (const [dim, tag] of Object.entries(tags) as [Dim, Tag][]) {
    const bad = (message: string) => ctx.addIssue({ code: 'custom', path: [dim], message })
    if (dim in SCALES) {
      if (typeof tag.v !== 'number') bad('scale needs a number')
      else if (ROOM_DIMS.includes(dim as Scale)) bad('room-level dimension on a product')
    } else if (dim in SETS) {
      if (typeof tag.v !== 'string' || !(SETS[dim as SetDim] as readonly string[]).includes(tag.v)) bad(`not a ${dim} value: ${String(tag.v)}`)
    } else if (!Array.isArray(tag.v) || tag.v.some((x) => !(MULTIS[dim as MultiDim] as readonly string[]).includes(x))) {
      bad(`not ${dim} values: ${String(tag.v)}`)
    }
  }
})
export type Tags = Partial<Record<Dim, Tag>>

export const clamp1 = (n: number) => Math.max(-1, Math.min(1, n))
