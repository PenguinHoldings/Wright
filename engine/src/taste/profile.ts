/**
 * A taste profile (docs/archive/taste-design.md §6): for each dimension a best guess and how sure Wright
 * is. Scales are [mean, spread] (spread 0 = certain, 1 = no idea); sets and textiles are
 * preference weights per value (−1 avoid … +1 love, 0 indifferent). Vetoes are hard filters;
 * heroes are catalog ids pinned where they fit.
 */
import { z } from 'zod'
import { Brief } from './brief'
import { Concept } from './concept-schema'
import { Evidence } from './evidence'
import { MULTIS, SCALES, SETS, SOURCE_WEIGHT, clamp1, type Dim, type MultiDim, type Scale, type SetDim, type Tag, type Tags } from './vocabulary'

const Weights = z.record(z.string(), z.number().min(-1).max(1))

/** Lifestyle facts (S2). `kids` and `cooks` change practical picks (see compiler). */
export const LIFESTYLE = ['kids', 'teens', 'extended', 'formal_guests', 'family_living', 'cooks', 'helper', 'wfh', 'pets'] as const
export const LIFESTYLE_LABEL: Record<(typeof LIFESTYLE)[number], string> = {
  kids: 'Young children', teens: 'Teenagers', extended: 'Extended family', formal_guests: 'Formal guests often',
  family_living: 'A separate family room', cooks: 'Heavy daily cooking', helper: "A helper's room", wfh: 'Work from home', pets: 'Pets',
}

export const Profile = z.object({
  scales: z.partialRecord(z.enum(Object.keys(SCALES) as [Scale, ...Scale[]]), z.tuple([z.number().min(-1).max(1), z.number().min(0).max(1)])).default({}),
  sets: z.partialRecord(z.enum(Object.keys(SETS) as [SetDim, ...SetDim[]]), Weights).default({}),
  multi: z.partialRecord(z.enum(Object.keys(MULTIS) as [MultiDim, ...MultiDim[]]), Weights).default({}),
  vetoes: z.array(z.string()).default([]),
  heroes: z.array(z.string()).default([]),
  /** How they live (S2): changes practical choices, not looks. */
  lifestyle: z.array(z.enum(LIFESTYLE)).optional(),
  /** Every "which feels more like home?" answer, in order — the profile is replayable. */
  answers: z.array(z.object({ round: z.number(), room: z.string(), axes: z.array(z.string()), choice: z.enum(['a', 'b', 'both', 'neither']) })).optional(),
  /** Everything they said, swiped and chose, in order (evidence.ts) — the numbers above are fitted from it. */
  evidence: z.array(Evidence).optional(),
  /** Their designer's written brief (brief.ts): the story, room intents, tensions, what stays. */
  brief: Brief.optional(),
  /** The design direction they chose (concept.ts): room programmes and moves the home is built from. */
  concept: Concept.optional(),
})
export type Profile = z.infer<typeof Profile>

export const emptyProfile = (): Profile => ({ scales: {}, sets: {}, multi: {}, vetoes: [], heroes: [] })

/**
 * How much each dimension matters when scoring a single option. Colour is seen first. Tuned with
 * scripts/tune-looks.ts (each look must compile back to its own designs).
 */
export const DIM_WEIGHT: Partial<Record<Dim, number>> = {
  lightness: 1.4, temperature: 1.2, saturation: 0.8, neutral: 1.1, accent: 1,
  wood_tone: 0.8, wood_presence: 0.6, stone: 1, metal: 1.7, textiles: 0.8, sheen: 0,
  line: 1.3, weight: 0.5, ornament: 0.9, formality: 0.6, pattern: 1.1,
  floor: 1.3, ceiling: 1, walls: 1, doors: 0.9,
}

// ─── Vetoes ────────────────────────────────────────────────────────────────

/** Hard "never" chips (§3) and what each removes. */
export const VETOES: Record<string, { label: string; test: (t: Tags) => boolean }> = {
  grey: { label: 'Grey', test: (t) => t.neutral?.v === 'grey' },
  gold: { label: 'Gold', test: (t) => t.metal?.v === 'brass' },
  chrome: { label: 'Chrome', test: (t) => t.metal?.v === 'chrome' },
  dark_wood: { label: 'Dark wood', test: (t) => t.wood_tone?.v === 'dark' },
  black: { label: 'Black', test: (t) => t.accent?.v === 'black' || t.metal?.v === 'black' },
  gloss: { label: 'Gloss', test: (t) => ((t.sheen?.v as number) ?? -1) > 0.4 },
  pattern: { label: 'Pattern', test: (t) => ((t.pattern?.v as number) ?? -1) > 0.3 },
  marble: { label: 'Marble', test: (t) => t.stone?.v === 'marble' || t.floor?.v === 'marble' },
  rattan: { label: 'Rattan', test: (t) => has(t, 'textiles', 'rattan') },
  velvet: { label: 'Velvet', test: (t) => has(t, 'textiles', 'velvet') },
  leather: { label: 'Leather', test: (t) => has(t, 'textiles', 'leather') },
  bright: { label: 'Bright colour', test: (t) => !!t.accent && t.accent.v !== 'black' && ((t.saturation?.v as number) ?? -1) > 0.4 },
}
const has = (t: Tags, dim: MultiDim, v: string) => Array.isArray(t[dim]?.v) && (t[dim]!.v as string[]).includes(v)

export const vetoed = (p: Profile, t: Tags) => p.vetoes.some((v) => VETOES[v]?.test(t))

// ─── Scoring ───────────────────────────────────────────────────────────────

export interface Contribution { dim: Dim; score: number; reason: string }

/** Confidence from a spread: a certain dimension counts fully, an unknown one barely. */
const confidence = (spread: number) => Math.max(0.05, 1 - spread)

/**
 * How well one option's tags match the profile, per dimension. Positive = matches. Only
 * dimensions both the option and the profile speak to count.
 */
export function contributions(p: Profile, t: Tags): Contribution[] {
  const out: Contribution[] = []
  for (const [dim, tag] of Object.entries(t) as [Dim, Tag][]) {
    const w = (DIM_WEIGHT[dim] ?? 0.5) * SOURCE_WEIGHT[tag.src]
    if (dim in SCALES) {
      const pref = p.scales[dim as Scale]
      if (!pref) continue
      const [mu, spread] = pref
      const v = tag.v as number
      out.push({ dim, score: w * confidence(spread) * (1 - Math.abs(mu - v)), reason: SCALES[dim as Scale][v >= 0 ? 1 : 0] })
    } else if (dim in SETS) {
      const pref = p.sets[dim as SetDim]?.[tag.v as string]
      if (pref === undefined) continue
      out.push({ dim, score: w * pref, reason: setReason(dim as SetDim, tag.v as string) })
    } else {
      const prefs = p.multi[dim as MultiDim]
      if (!prefs) continue
      const vs = (tag.v as string[]).filter((x) => prefs[x] !== undefined)
      if (!vs.length) continue
      out.push({ dim, score: w * vs.reduce((s, x) => s + prefs[x]!, 0) / vs.length, reason: vs.join(' and ') })
    }
  }
  return out
}

export const scoreTags = (p: Profile, t: Tags) => contributions(p, t).reduce((s, c) => s + c.score, 0)

function setReason(dim: SetDim, v: string): string {
  switch (dim) {
    case 'neutral': return `${v} tones`
    case 'accent': return v === 'none' ? 'no accent colour' : `${v} accents`
    case 'wood_tone': return v === 'none' ? 'no wood' : `${v} wood`
    case 'stone': return v === 'none' ? 'no stone' : v === 'dark' ? 'dark stone' : v
    case 'metal': return v
    case 'floor': return v === 'stone' ? 'stone-look floors' : `${v} floors`
    case 'ceiling': return v === 'flat' ? 'flat ceilings' : v === 'cove' ? 'cove lighting' : `${v} ceilings`
    case 'walls': return v === 'paint' ? 'painted walls' : v
    case 'doors': return `${v} doors`
  }
}

/** The top reasons an option was chosen, in plain words ("pale wood · light, airy"). */
export function explain(p: Profile, t: Tags, n = 2): string[] {
  return contributions(p, t).filter((c) => c.score > 0.15).sort((a, b) => b.score - a.score).slice(0, n).map((c) => c.reason)
}

// ─── Building profiles from tagged options ─────────────────────────────────

/**
 * The profile a set of options implies (used for looks and for S3 seeds): each scale's mean and
 * spread, and set values weighted by how often they appear (the commonest → +1, absent → −0.5).
 */
export function profileFromTags(all: { tags: Tags; weight?: number }[], spreadFloor = 0.15): Profile {
  const p = emptyProfile()
  const scaleVals = new Map<Scale, [number, number][]>()
  const setCounts = new Map<SetDim | MultiDim, Map<string, number>>()
  for (const { tags, weight = 1 } of all) {
    for (const [dim, tag] of Object.entries(tags) as [Dim, Tag][]) {
      const w = weight * SOURCE_WEIGHT[tag.src]
      if (dim in SCALES) {
        if (!scaleVals.has(dim as Scale)) scaleVals.set(dim as Scale, [])
        scaleVals.get(dim as Scale)!.push([tag.v as number, w])
      } else {
        if (!setCounts.has(dim as SetDim)) setCounts.set(dim as SetDim, new Map())
        const m = setCounts.get(dim as SetDim)!
        for (const v of Array.isArray(tag.v) ? tag.v : [tag.v as string]) m.set(v, (m.get(v) ?? 0) + w)
      }
    }
  }
  const total = all.reduce((s, x) => s + (x.weight ?? 1), 0)
  for (const [dim, vals] of scaleVals) {
    const W = vals.reduce((s, [, w]) => s + w, 0)
    const mu = vals.reduce((s, [v, w]) => s + v * w, 0) / W
    const sd = Math.sqrt(vals.reduce((s, [v, w]) => s + w * (v - mu) ** 2, 0) / W)
    // Some tags are only emitted when present ("patterned"), so a dimension few options speak to
    // is weak evidence: widen its spread by how little of the set carries it.
    const coverage = Math.min(1, vals.length / Math.max(1, all.length), W / Math.max(1e-9, total))
    p.scales[dim] = [round(clamp1(mu)), round(Math.min(1, Math.max(spreadFloor, sd) + (1 - coverage) * 0.5))]
  }
  for (const [dim, counts] of setCounts) {
    const max = Math.max(...counts.values())
    const values = dim in SETS ? SETS[dim as SetDim] : MULTIS[dim as MultiDim]
    const weights = Object.fromEntries(values.map((v) => [v, round(counts.has(v) ? (counts.get(v)! / max) * 1.5 - 0.5 : -0.5)]))
    if (dim in SETS) p.sets[dim as SetDim] = weights
    else p.multi[dim as MultiDim] = weights
  }
  return p
}

const round = (n: number) => Math.round(n * 100) / 100

/** Similarity of two profiles on their shared dimensions (−1…1), for "nearest look". */
export function profileSimilarity(a: Profile, b: Profile): number {
  let s = 0
  let n = 0
  for (const [dim, av] of Object.entries(a.scales) as [Scale, [number, number]][]) {
    const bv = b.scales[dim]
    if (!bv) continue
    s += 1 - Math.abs(av[0] - bv[0])
    n++
  }
  for (const [dim, aw] of Object.entries(a.sets) as [SetDim, Record<string, number>][]) {
    const bw = b.sets[dim]
    if (!bw) continue
    const keys = Object.keys(aw).filter((k) => k in bw)
    if (!keys.length) continue
    s += keys.reduce((x, k) => x + aw[k]! * bw[k]!, 0) / keys.length
    n++
  }
  return n ? s / n : 0
}
