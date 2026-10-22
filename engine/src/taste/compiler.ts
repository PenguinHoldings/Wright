/**
 * The style compiler (docs/archive/taste-design.md §7): taste profile → a pick for every finish and
 * furniture slot of a plan. Pure and deterministic.
 *
 * Two stages so results can be cached room by room (budget fitting resolves a design many
 * times with different room grades):
 *  1. Finishes: a small beam search over every (surface, grade) the plan needs — floors, walls,
 *     ceilings, kitchen, bath, doors — which also settles the home's metal and wood tone.
 *  2. Furniture: each room composed on its own, in order of visual weight, against that home
 *     context (one metal family, wood tones that sit together, one bold pattern, accents).
 */
import { CATALOG, entry } from '../data'
import { fitsEnvelope } from '../validate'
import { BEDROOMS, type CatalogEntry, type Grade, type LayoutVariant, type Plan, type RoomType, type Slot, type Surface } from '../types'
import { shownTags } from './palette'
import { contributions, scoreTags, vetoed, type Profile } from './profile'
import type { Tags } from './vocabulary'

const BEAM = 5
const CANDIDATES = 6

/** Profile nudges per room role: receptions make a statement, bedrooms are calmer. */
export function roleProfile(p: Profile, type: RoomType): Profile {
  const nudge: Partial<Record<'formality' | 'ornament' | 'saturation' | 'lightness' | 'pattern', number>> =
    type === 'reception' ? { formality: 0.2, ornament: 0.1 }
      : BEDROOMS.includes(type) ? { saturation: -0.2, lightness: 0.1, pattern: -0.2 }
        : {}
  const scales = { ...p.scales }
  for (const [dim, d] of Object.entries(nudge) as [keyof typeof nudge, number][]) {
    const cur = scales[dim]
    if (cur) scales[dim] = [Math.max(-1, Math.min(1, cur[0] + d)), cur[1]]
  }
  return { ...p, scales }
}

// ─── Coherence ─────────────────────────────────────────────────────────────

interface Pick { key: string; id: string; tags: Tags; big: boolean }

const WOOD_RANK: Record<string, number> = { pale: 0, mid: 1, dark: 2 }
const BIG: readonly string[] = ['sofa', 'bed', 'rug', 'wardrobe', 'dining_table']

/**
 * Penalty (≤ 0) for a set of picks seen together. `homeMetal`/`homeWood` are the home's settled
 * choices (stage 1) that room picks should agree with.
 */
export function coherence(picks: Pick[], p: Profile, home?: { metal?: string; wood?: string }): number {
  let pen = 0
  const metals = new Set(picks.map((x) => x.tags.metal?.v as string | undefined).filter(Boolean))
  if (home?.metal) metals.add(home.metal)
  pen -= 0.5 * Math.max(0, metals.size - 1) + 1.5 * Math.max(0, metals.size - 2)

  const woods = new Set(picks.map((x) => x.tags.wood_tone?.v as string | undefined).filter((w) => w && w !== 'none'))
  if (home?.wood) woods.add(home.wood)
  const ranks = [...woods].map((w) => WOOD_RANK[w!]!).filter((r) => r !== undefined)
  if (ranks.length) {
    const spanned = Math.max(...ranks) - Math.min(...ranks)
    pen -= spanned === 2 ? 1.2 : spanned === 1 ? 0.3 : 0
  }

  const patterned = picks.filter((x) => ((x.tags.pattern?.v as number) ?? -1) > 0.3).length
  pen -= 0.8 * Math.max(0, patterned - 1)

  const accents = new Set(picks.map((x) => x.tags.accent?.v as string | undefined).filter((a) => a && a !== 'none'))
  pen -= 0.6 * Math.max(0, accents.size - 1)

  // 60/30/10: big pieces carry the base palette unless the person likes rich colour.
  const sat = ((p.scales.saturation?.[0] ?? -0.3) + 1) / 2
  pen -= picks.filter((x) => x.big && x.tags.accent && x.tags.accent.v !== 'none').length * 0.6 * (1 - sat)
  return pen
}

// ─── Beam search ───────────────────────────────────────────────────────────

interface Decision { key: string; big: boolean; candidates: { id: string; tags: Tags; score: number }[] }
interface State { picks: Pick[]; base: number; total: number }

function beam(decisions: Decision[], p: Profile, home?: { metal?: string; wood?: string }): Pick[] {
  let states: State[] = [{ picks: [], base: 0, total: 0 }]
  for (const d of decisions) {
    const next: State[] = []
    for (const s of states) {
      for (const c of d.candidates) {
        const picks = [...s.picks, { key: d.key, id: c.id, tags: c.tags, big: d.big }]
        const base = s.base + c.score
        next.push({ picks, base, total: base + coherence(picks, p, home) })
      }
    }
    // Ties break by the pick ids so the result never depends on iteration order.
    next.sort((a, b) => b.total - a.total || sig(a).localeCompare(sig(b)))
    states = next.slice(0, BEAM)
  }
  return states[0]!.picks
}
const sig = (s: State) => s.picks.map((x) => x.id).join('|')

/**
 * Lifestyle changes practical choices, not looks (§3): heavy daily cooking keeps marble off the
 * worktop (it etches); young children and pets keep the palest fabrics off big upholstery.
 */
export function practical(target: string, t: Tags, lifestyle: readonly string[] = []): number {
  let s = 0
  if (lifestyle.includes('cooks') && target === 'kitchen_counter' && t.stone?.v === 'marble') s -= 1.5
  if ((lifestyle.includes('kids') || lifestyle.includes('pets')) && ['sofa', 'rug', 'armchair', 'lounge_chair', 'dining_chair'].includes(target)
    && ((t.lightness?.v as number) ?? 0) > 0.75) s -= 0.8
  return s
}

/** The profile as far as picks are concerned (answers are history, not taste) — a cache key. */
const pickKey = (p: Profile) => JSON.stringify({ ...p, answers: undefined })

function candidates(pool: CatalogEntry[], p: Profile, target = ''): Decision['candidates'] {
  const hero = pool.find((e) => p.heroes.includes(e.id))
  const scored = pool
    .map((e) => ({ id: e.id, tags: shownTags(e, p) }))
    .filter((c) => !vetoed(p, c.tags))
    .map((c) => ({ ...c, score: scoreTags(p, c.tags) + practical(target, c.tags, p.lifestyle) + (c.id === hero?.id ? 5 : 0) }))
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
  if (hero) return scored.filter((c) => c.id === hero.id)
  return scored.slice(0, CANDIDATES)
}

// ─── Stage 1: finishes ─────────────────────────────────────────────────────

const FINISH_ORDER: readonly Surface[] = [
  'floor', 'walls', 'bedroom_floor', 'ceiling', 'doors', 'kitchen_fronts', 'kitchen_counter', 'kitchen_backsplash',
  'bath_walls', 'bath_floor', 'bath_fittings',
]
const finishPool = (surface: Surface, grade: Grade) => CATALOG.filter((e) => e.kind === 'finish' && e.category === surface && e.grade === grade)

export interface FinishPicks {
  /** `${surface}|${grade}` → catalog id. */
  picks: Record<string, string>
  metal?: string
  wood?: string
}

const finishCache = new Map<string, FinishPicks>()

/** Every (surface, grade) the plan needs, decided together. */
export function compileFinishes(p: Profile, needs: [Surface, Grade][]): FinishPicks {
  const sorted = [...new Set(needs.map(([s, g]) => `${s}|${g}`))]
    .sort((a, b) => FINISH_ORDER.indexOf(a.split('|')[0] as Surface) - FINISH_ORDER.indexOf(b.split('|')[0] as Surface) || a.localeCompare(b))
  const key = `${pickKey(p)}#${sorted.join(',')}`
  const hit = finishCache.get(key)
  if (hit) return hit
  const decisions: Decision[] = sorted.map((k) => {
    const [surface, grade] = k.split('|') as [Surface, Grade]
    const pool = finishPool(surface, grade)
    const c = candidates(pool, p, surface)
    // Vetoes may empty a surface; never leave it undecided — fall back to the best unvetoed-by-score.
    return { key: k, big: surface === 'floor' || surface === 'walls', candidates: c.length ? c : candidates(pool, { ...p, vetoes: [] }, surface) }
  })
  const picks = beam(decisions, p)
  const metalPick = picks.find((x) => x.key.startsWith('bath_fittings'))?.tags.metal?.v as string | undefined
  const woodPick = picks.map((x) => x.tags.wood_tone?.v as string | undefined).find((w) => w && w !== 'none')
  const prefMetal = bestOf(p.sets.metal)
  const prefWood = bestOf(p.sets.wood_tone, ['none'])
  const out: FinishPicks = {
    picks: Object.fromEntries(picks.map((x) => [x.key, x.id])),
    metal: prefMetal ?? metalPick,
    wood: woodPick ?? prefWood,
  }
  finishCache.set(key, out)
  return out
}

function bestOf(w: Record<string, number> | undefined, skip: string[] = []): string | undefined {
  if (!w) return undefined
  const top = Object.entries(w).filter(([k]) => !skip.includes(k)).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]
  return top && top[1] > 0 ? top[0] : undefined
}

// ─── Stage 2: a room's furniture ───────────────────────────────────────────

const SLOT_ORDER: readonly Slot[] = [
  'sofa', 'bed', 'dining_table', 'rug', 'wardrobe', 'sideboard', 'media_unit', 'lounge_chair', 'armchair',
  'dining_chair', 'coffee_table', 'desk', 'dresser', 'console', 'vanity', 'nightstand', 'side_table', 'pendant',
  'floor_lamp', 'wall_art', 'bath_mirror',
]

const roomCache = new Map<string, Partial<Record<Slot, string>>>()

export function compileRoom(p: Profile, type: RoomType, grade: Grade, layout: LayoutVariant, slots: readonly Slot[], home: { metal?: string; wood?: string }): Partial<Record<Slot, string>> {
  const key = `${pickKey(p)}#${type}#${grade}#${JSON.stringify(layout.placements)}#${home.metal}#${home.wood}`
  const hit = roomCache.get(key)
  if (hit) return hit
  const rp = roleProfile(p, type)
  const decisions: Decision[] = []
  for (const slot of [...slots].sort((a, b) => SLOT_ORDER.indexOf(a) - SLOT_ORDER.indexOf(b))) {
    const placements = layout.placements.filter((x) => x.slot === slot)
    if (!placements.length) continue
    const pool = CATALOG.filter((e) => e.kind === 'furniture' && e.category === slot && e.grade === grade && placements.every((x) => fitsEnvelope(e, x)))
    const c = candidates(pool, rp, slot)
    const cs = c.length ? c : candidates(pool, { ...rp, vetoes: [] }, slot)
    if (cs.length) decisions.push({ key: slot, big: BIG.includes(slot), candidates: cs })
  }
  const out = Object.fromEntries(beam(decisions, rp, home).map((x) => [x.key, x.id])) as Partial<Record<Slot, string>>
  roomCache.set(key, out)
  return out
}

// ─── Whole plan ────────────────────────────────────────────────────────────

export interface StylePicks {
  finishes: FinishPicks
  rooms: Record<string, Partial<Record<Slot, string>>>
}

/** Picks for a plan given each room's grade and layout. */
export function compileStyle(
  p: Profile, plan: Plan, grades: Record<string, Grade>, doorGrade: Grade,
  layouts: Record<string, LayoutVariant>, surfacesFor: (t: RoomType) => Surface[], slotsFor: (t: RoomType) => readonly Slot[],
  /** Households decided by room: the profile that leads each room's furniture. */
  roomProfiles: Record<string, Profile> = {},
): StylePicks {
  const needs: [Surface, Grade][] = [['doors', doorGrade]]
  for (const r of plan.rooms) for (const s of surfacesFor(r.type)) needs.push([s, grades[r.id]!])
  const finishes = compileFinishes(p, needs)
  const home = { metal: finishes.metal, wood: finishes.wood }
  const rooms: StylePicks['rooms'] = {}
  for (const r of plan.rooms) {
    // The type's slots plus any a concept's programme added (a reading chair in the master).
    const slots = [...new Set([...slotsFor(r.type), ...layouts[r.id]!.placements.map((x) => x.slot)])]
    rooms[r.id] = slots.length ? compileRoom(roomProfiles[r.id] ?? p, r.type, grades[r.id]!, layouts[r.id]!, slots, home) : {}
  }
  return { finishes, rooms }
}

/**
 * Options to offer for one slot or surface under a profile: the best `n` for the room's role,
 * vetoes removed, with the current pick always included (so a swap never loses it).
 */
export function rankOptions(p: Profile, pool: CatalogEntry[], roomType: RoomType, n: number, current?: string): CatalogEntry[] {
  const rp = roleProfile(p, roomType)
  const ranked = pool
    .filter((e) => !vetoed(rp, shownTags(e, rp)))
    .map((e) => ({ e, s: scoreTags(rp, shownTags(e, rp)) + practical(e.category, shownTags(e, rp), rp.lifestyle) }))
    .sort((a, b) => b.s - a.s || a.e.id.localeCompare(b.e.id))
    .map((x) => x.e)
  const top = ranked.slice(0, n)
  const cur = current ? pool.find((e) => e.id === current) : undefined
  return cur && !top.includes(cur) ? [...top, cur] : top.length ? top : pool.slice(0, n)
}

/** Forget cached picks (after retuning weights). */
export function clearStyleCache() {
  finishCache.clear()
  roomCache.clear()
}

/** "Why this?" for one option under a profile, in plain words. */
export function whyThis(p: Profile, id: string, roomType?: RoomType): string[] {
  const rp = roomType ? roleProfile(p, roomType) : p
  const top = contributions(rp, shownTags(entry(id), p)).filter((c) => c.score > 0.15).sort((a, b) => b.score - a.score).slice(0, 2)
  // Trace each reason to the rounds where the person chose it (docs/archive/taste-design.md §5).
  return top.map((c) => {
    const rounds = (p.answers ?? []).filter((a) => (a.choice === 'a' || a.choice === 'b') && a.axes.some((x) => x === c.dim || x.startsWith(`${c.dim}:`))).map((a) => a.round)
    if (!rounds.length) return c.reason
    const list = rounds.length === 1 ? `round ${rounds[0]}` : `rounds ${rounds.slice(0, -1).join(', ')} and ${rounds.at(-1)}`
    return `${c.reason} (you chose it in ${list})`
  })
}
