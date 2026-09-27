/**
 * Learning taste from choices (docs/taste-design.md §5–§6). Free maths, no model calls:
 *  - S3 seeds: tapping starting-point images averages their (authored) profiles;
 *  - S4 pairs: two versions of one room differing along the one or two dimensions Wright is
 *    least sure about; a choice moves the profile toward the chosen side and makes it surer.
 * Every answer is kept on the profile, so a profile can be replayed and explained.
 */
import { entry, plan as getPlan } from '../data'
import { resolveDesign } from '../resolve'
import type { Design, RoomType } from '../types'
import { tasteDesign } from './design'
import { emptyProfile, Profile, scoreTags } from './profile'
import { shownTags } from './palette'
import { tagsOf } from './pool'
import { clamp1, type Scale, type SetDim } from './vocabulary'

// ─── S3: starting points ───────────────────────────────────────────────────

export interface Seed {
  id: string
  title: string
  /** The target profile the image was made from — its tags are known by construction. */
  profile: Profile
  /** Prompt for GPT Image 2 (owner generates offline); the image lives at /taste/seeds/<id>.jpg. */
  prompt: string
}

const S = (lightness: number, temperature: number, saturation: number, ornament: number, line: number, pattern: number, formality: number): Profile['scales'] => ({
  lightness: [lightness, 0.35], temperature: [temperature, 0.35], saturation: [saturation, 0.4],
  ornament: [ornament, 0.45], line: [line, 0.45], pattern: [pattern, 0.45], formality: [formality, 0.5],
})
const seed = (id: string, title: string, scales: Profile['scales'], sets: Profile['sets'], textiles: Record<string, number>, prompt: string): Seed =>
  ({ id, title, profile: { ...emptyProfile(), scales, sets, multi: { textiles } }, prompt })

const ROOM = 'Photorealistic interior photograph of the living room of a new apartment in a Cairo compound, 2.9 m ceiling, large window, natural daylight, shot at eye level with a 28 mm lens, no people, no text.'

/**
 * Nine starting points spanning the taste space (not the four looks): light ↔ dark, warm ↔
 * cool, plain ↔ detailed, calm ↔ layered, and the main material families.
 */
export const SEEDS: readonly Seed[] = [
  seed('warm-minimal', 'Warm minimal', S(0.75, 0.5, -0.5, -0.7, 0, -0.6, -0.2),
    { wood_tone: { pale: 1, mid: 0.2, dark: -0.8 }, neutral: { cream: 1, beige: 0.8, grey: -0.5 }, floor: { stone: 1, wood: 0.5 }, metal: { brass: 0.4 } },
    { linen: 1, boucle: 0.3 }, `${ROOM} Warm minimal: limewashed cream walls, travertine-look floor, pale oak, low linen sofa, one olive accent, nothing on the surfaces.`),
  seed('japandi', 'Japandi', S(0.55, 0.3, -0.6, -0.8, -0.4, -0.5, -0.3),
    { wood_tone: { pale: 0.8, mid: 0.6, dark: -0.2 }, neutral: { greige: 1, beige: 0.6, white: 0.3 }, floor: { wood: 1 }, metal: { black: 0.6 } },
    { linen: 0.8, rattan: 0.3 }, `${ROOM} Japandi: greige plaster walls, wide oak floor, low rectilinear furniture, black metal details, paper pendant, a single branch in a vase.`),
  seed('quiet-luxury', 'Quiet luxury', S(0.1, 0.4, -0.3, 0.1, 0.5, -0.5, 0.4),
    { wood_tone: { dark: 1, mid: 0.3, pale: -0.6 }, stone: { marble: 1, travertine: 0.6 }, neutral: { greige: 1, beige: 0.5 }, accent: { brown: 0.8, green: 0.4 }, metal: { bronze: 1 } },
    { boucle: 1, leather: 0.6 }, `${ROOM} Quiet luxury: warm greige walls, veined marble, dark walnut joinery, curved ivory bouclé sofa, bronze details, a chocolate accent chair, evening light.`),
  seed('modern-classic', 'Modern classic', S(0.7, 0.2, -0.3, 0.7, 0.1, -0.2, 0.7),
    { wood_tone: { dark: 0.4, mid: 0.2 }, stone: { marble: 1 }, neutral: { white: 1, cream: 0.6 }, accent: { blue: 0.8 }, metal: { brass: 1 }, walls: { panelling: 1 }, ceiling: { coffered: 0.8, cove: 0.5 } },
    { velvet: 0.8, linen: 0.3 }, `${ROOM} Modern classic: ivory walls with painted mouldings, calacatta marble floor, symmetrical tufted sofa, navy velvet accents, satin brass, cove light.`),
  seed('boho', 'Boho', S(0.5, 0.8, 0.4, 0.2, 0.2, 0.7, -0.6),
    { wood_tone: { mid: 1, pale: 0.4 }, neutral: { white: 0.6, beige: 0.8 }, accent: { terracotta: 1, mustard: 0.7, green: 0.6 }, floor: { stone: 0.6, terrazzo: 0.4 } },
    { rattan: 1, linen: 0.5 }, `${ROOM} Boho: warm white walls, clay and mustard textiles, rattan chairs, kilim rug, mid-oak, many plants, layered but tidy.`),
  seed('mediterranean', 'Mediterranean', S(0.7, 0.7, 0.2, 0.1, 0.6, 0.1, -0.2),
    { wood_tone: { mid: 0.8, dark: 0.2 }, neutral: { white: 1, cream: 0.6 }, accent: { terracotta: 1, blue: 0.4 }, stone: { travertine: 0.8, terrazzo: 0.4 }, doors: { arched: 1 }, walls: { limewash: 1 } },
    { linen: 0.8, rattan: 0.5 }, `${ROOM} Mediterranean: white limewash walls, arched openings, terracotta and travertine, linen slipcovers, rounded forms, warm sun.`),
  seed('moody', 'Deep and moody', S(-0.6, 0.3, 0.2, 0.2, 0.2, -0.2, 0.3),
    { wood_tone: { dark: 1, mid: 0.3, pale: -0.7 }, neutral: { greige: 0.6, grey: 0.4 }, accent: { green: 1, brown: 0.8, black: 0.5 }, metal: { bronze: 0.8, brass: 0.5 }, stone: { dark: 0.8 } },
    { velvet: 1, leather: 0.7 }, `${ROOM} Deep and moody: forest-green drenched walls, dark walnut, velvet sofa, dark stone, bronze lamps, warm pools of light.`),
  seed('cool-contemporary', 'Cool contemporary', S(0.6, -0.4, -0.7, -0.6, -0.6, -0.5, 0.2),
    { wood_tone: { none: 0.6, pale: 0.3, dark: -0.3 }, neutral: { grey: 1, white: 0.8, greige: 0.2 }, metal: { chrome: 0.8, black: 0.6 }, stone: { marble: 0.4 }, floor: { stone: 1 } },
    { leather: 0.6, boucle: 0.3 }, `${ROOM} Cool contemporary: white and light-grey palette, large porcelain slabs, crisp rectilinear sofa, chrome and black metal, gallery-like calm.`),
  seed('mid-century', 'Mid-century', S(0.3, 0.5, 0.3, -0.2, 0.3, 0.2, 0),
    { wood_tone: { mid: 1, dark: 0.5 }, neutral: { cream: 0.6, beige: 0.5 }, accent: { mustard: 0.9, green: 0.6, blue: 0.4 }, metal: { brass: 0.7 }, floor: { wood: 1 } },
    { leather: 0.6, velvet: 0.3 }, `${ROOM} Mid-century: teak and walnut on slim tapered legs, mustard and olive upholstery, parquet floor, globe pendant, brass details.`),
]

/** The profile implied by the starting points someone tapped (S3): their average, still unsure. */
export function seedProfile(ids: string[]): Profile {
  const picked = SEEDS.filter((s) => ids.includes(s.id))
  if (!picked.length) return baseProfile()
  const p = emptyProfile()
  const scaleSum = new Map<Scale, number[]>()
  for (const s of picked) for (const [dim, [mu]] of Object.entries(s.profile.scales) as [Scale, [number, number]][]) {
    if (!scaleSum.has(dim)) scaleSum.set(dim, [])
    scaleSum.get(dim)!.push(mu)
  }
  for (const [dim, vals] of scaleSum) {
    const mu = vals.reduce((a, b) => a + b, 0) / vals.length
    const disagreement = Math.sqrt(vals.reduce((a, v) => a + (v - mu) ** 2, 0) / vals.length)
    // Seeds are a rough start: spread starts high and grows where the picks disagree.
    p.scales[dim] = [r2(mu), r2(Math.min(0.9, 0.5 + disagreement))]
  }
  for (const kind of ['sets', 'multi'] as const) {
    const acc: Record<string, Record<string, number[]>> = {}
    for (const s of picked) for (const [dim, weights] of Object.entries(s.profile[kind])) {
      for (const [v, w] of Object.entries(weights as Record<string, number>)) ((acc[dim] ??= {})[v] ??= []).push(w)
    }
    for (const [dim, vs] of Object.entries(acc)) {
      // Averaged over all picks (a value a pick didn't mention counts as 0), halved: still a guess.
      ;(p[kind] as Record<string, Record<string, number>>)[dim] = Object.fromEntries(Object.entries(vs).map(([v, ws]) => [v, r2((ws.reduce((a, b) => a + b, 0) / picked.length) * 0.6)]))
    }
  }
  return p
}

/** Where someone who skipped S3 starts: the middle of the space, very unsure. */
export function baseProfile(): Profile {
  const p = emptyProfile()
  for (const dim of LEARNABLE) p.scales[dim] = [dim === 'lightness' ? 0.4 : dim === 'temperature' ? 0.3 : 0, 0.85]
  return p
}

// ─── S4: pairs ─────────────────────────────────────────────────────────────

/** Scales the pairs can ask about, and set dimensions (two values pitted against each other). */
const LEARNABLE: readonly Scale[] = ['lightness', 'temperature', 'saturation', 'ornament', 'line', 'pattern', 'formality']
const LEARNABLE_SETS: readonly SetDim[] = ['wood_tone', 'metal', 'floor', 'neutral']
const SET_CHOICES: Partial<Record<SetDim, readonly string[]>> = {
  wood_tone: ['pale', 'mid', 'dark'], metal: ['brass', 'bronze', 'black', 'chrome'], floor: ['stone', 'wood', 'marble'],
  neutral: ['white', 'cream', 'beige', 'greige', 'grey'],
}
/** Dimensions that don't show in a room are wasted questions there. */
const ROOM_DIMS: Partial<Record<RoomType, readonly (Scale | SetDim)[]>> = {
  master: ['lightness', 'temperature', 'saturation', 'wood_tone', 'pattern', 'line'],
}

export type Axis = { kind: 'scale'; dim: Scale } | { kind: 'set'; dim: SetDim; a: string; b: string }

export interface Pair {
  round: number
  roomId: string
  axes: Axis[]
  a: Design
  b: Design
  /** Plain words for what differs ("lighter vs darker"). */
  label: string
}

export type Choice = 'a' | 'b' | 'both' | 'neither'

/** Learning parameters, tuned with scripts/eval-learning.ts (held-out prediction + gain). */
export const LEARN_TUNING = { delta: 0.7, lr: 0.15 }

/** How unsure the profile is about each learnable axis (1 = no idea). */
function uncertainty(p: Profile): { axis: Axis; u: number }[] {
  const out: { axis: Axis; u: number }[] = []
  for (const dim of LEARNABLE) out.push({ axis: { kind: 'scale', dim }, u: p.scales[dim]?.[1] ?? 1 })
  for (const dim of LEARNABLE_SETS) {
    const choices = SET_CHOICES[dim]!
    const w = p.sets[dim] ?? {}
    const ranked = [...choices].sort((x, y) => (w[y] ?? 0) - (w[x] ?? 0) || x.localeCompare(y))
    const [a, b] = [ranked[0]!, ranked[1]!]
    // Unsure when the top two are close and neither is strongly held.
    const gap = Math.abs((w[a] ?? 0) - (w[b] ?? 0))
    out.push({ axis: { kind: 'set', dim, a, b }, u: Math.max(0, 1 - gap) * (1 - Math.min(0.8, Math.abs(w[a] ?? 0) * 0.5)) })
  }
  return out
}

const axisKey = (x: Axis) => (x.kind === 'scale' ? x.dim : `${x.dim}:${x.a}/${x.b}`)

function nudge(p: Profile, axis: Axis, side: 1 | -1): Profile {
  if (axis.kind === 'scale') {
    const [mu] = p.scales[axis.dim] ?? [0, 1]
    // The two versions sit either side of the current guess, confidently, so they differ visibly.
    return { ...p, scales: { ...p.scales, [axis.dim]: [clamp1(mu + side * LEARN_TUNING.delta), 0.1] } }
  }
  const w = { ...(p.sets[axis.dim] ?? {}) }
  w[axis.a] = side > 0 ? 1 : -1
  w[axis.b] = side > 0 ? -1 : 1
  return { ...p, sets: { ...p.sets, [axis.dim]: w } }
}

const WORDS: Record<Scale, [string, string]> = {
  lightness: ['darker', 'lighter'], temperature: ['cooler', 'warmer'], saturation: ['calmer colour', 'richer colour'],
  ornament: ['plainer', 'more detailed'], line: ['straighter', 'softer curves'], pattern: ['plainer', 'more pattern'],
  formality: ['more relaxed', 'more formal'], contrast: ['tonal', 'contrasting'], wood_presence: ['less wood', 'more wood'],
  sheen: ['matte', 'polished'], weight: ['lighter pieces', 'heavier pieces'], density: ['sparer', 'fuller'], symmetry: ['relaxed', 'symmetrical'],
}
const axisWords = (x: Axis, side: 1 | -1) => (x.kind === 'scale' ? WORDS[x.dim][side > 0 ? 1 : 0] : `${side > 0 ? x.a : x.b} ${x.dim === 'wood_tone' ? 'wood' : x.dim === 'floor' ? 'floor' : x.dim === 'metal' ? 'metal' : 'tones'}`)

/** The picks a room shows (finishes and furniture), for comparing two versions. */
function roomPicks(d: Design, roomId: string): string[] {
  const r = resolveDesign(d).rooms.find((x) => x.room.id === roomId)!
  return [...Object.values(r.finishes), ...Object.values(r.furniture)].map((e) => e!.id)
}

/**
 * The next pair for a room: the one or two most uncertain axes that visibly change that room,
 * everything else held at the current guess. Null when nothing left changes the room.
 */
export function nextPair(p: Profile, planId: string, roomId: string, round: number, asked: string[] = []): Pair | null {
  const room = getPlan(planId).rooms.find((r) => r.id === roomId)
  if (!room) throw new Error(`Unknown room ${roomId}`)
  const allowed = ROOM_DIMS[room.type]
  const ranked = uncertainty(p)
    .filter((x) => !allowed || allowed.includes(x.axis.dim))
    // Recently asked axes wait a round, so the questions vary.
    .map((x) => ({ ...x, u: x.u * (asked.slice(-2).includes(axisKey(x.axis)) ? 0.4 : 1) }))
    .sort((a, b) => b.u - a.u || axisKey(a.axis).localeCompare(axisKey(b.axis)))
  for (let i = 0; i < ranked.length; i++) {
    const first = ranked[i]!.axis
    const second = ranked.slice(i + 1).find((x) => x.axis.dim !== first.dim && x.u > 0.6)?.axis
    for (const axes of second ? [[first, second], [first]] : [[first]]) {
      let a = p
      let b = p
      axes.forEach((x, k) => { const s = (k === 0 ? 1 : (round % 2 ? 1 : -1)) as 1 | -1; a = nudge(a, x, s); b = nudge(b, x, (-s) as 1 | -1) })
      const da = tasteDesign(planId, a)
      const db = tasteDesign(planId, b)
      const pa = roomPicks(da, roomId)
      const pb = roomPicks(db, roomId)
      if (pa.filter((id) => !pb.includes(id)).length < 2) continue
      const label = axes.map((x, k) => { const s = (k === 0 ? 1 : (round % 2 ? 1 : -1)) as 1 | -1; return `${axisWords(x, s)} vs ${axisWords(x, (-s) as 1 | -1)}` }).join(' · ')
      return { round, roomId, axes, a: da, b: db, label }
    }
  }
  return null
}


/** Apply one answer: move toward the chosen side and grow surer; record it on the profile. */
export function answer(p: Profile, pair: Pair, choice: Choice): Profile {
  let next: Profile = { ...p, scales: { ...p.scales }, sets: { ...p.sets } }
  pair.axes.forEach((axis, k) => {
    const sideA = (k === 0 ? 1 : (pair.round % 2 ? 1 : -1)) as 1 | -1
    const dir = choice === 'a' ? sideA : choice === 'b' ? -sideA : 0
    if (axis.kind === 'scale') {
      const [mu, spread] = next.scales[axis.dim] ?? [0, 1]
      if (choice === 'both') next.scales[axis.dim] = [mu, r2(Math.min(1, spread + 0.1))]
      else if (choice === 'neither') next.scales[axis.dim] = [r2(mu * 0.5), r2(Math.min(1, spread + 0.15))]
      else {
        // Move toward the chosen version by a share of how unsure we were (bigger steps early).
        const target = clamp1(mu + dir * LEARN_TUNING.delta)
        next.scales[axis.dim] = [r2(clamp1(mu + (target - mu) * Math.min(1, LEARN_TUNING.lr * (0.5 + spread)))), r2(Math.max(0.12, spread * 0.7))]
      }
    } else {
      const w = { ...(next.sets[axis.dim] ?? {}) }
      if (choice === 'neither') { w[axis.a] = r2((w[axis.a] ?? 0) - 0.3); w[axis.b] = r2((w[axis.b] ?? 0) - 0.3) }
      else if (choice === 'both') { w[axis.a] = r2((w[axis.a] ?? 0) + 0.1); w[axis.b] = r2((w[axis.b] ?? 0) + 0.1) }
      else {
        const [win, lose] = dir > 0 ? [axis.a, axis.b] : [axis.b, axis.a]
        w[win] = r2(clamp1((w[win] ?? 0) + 0.5))
        w[lose] = r2(clamp1((w[lose] ?? 0) - 0.4))
      }
      next.sets = { ...next.sets, [axis.dim]: w }
    }
  })
  next = { ...next, answers: [...(p.answers ?? []), { round: pair.round, room: pair.roomId, axes: pair.axes.map(axisKey), choice }] }
  return next
}

/** Enough learned: every learnable scale is fairly sure, or the round limit is reached. */
export function confident(p: Profile, rounds: number, maxRounds = 10): boolean {
  if (rounds >= maxRounds) return true
  return rounds >= 5 && LEARNABLE.every((d) => (p.scales[d]?.[1] ?? 1) < 0.35)
}

/** How well a profile's compiled room matches a hidden target — for synthetic-buyer tests. */
export function roomAffinity(target: Profile, d: Design, roomId: string): number {
  // Judge what the room shows: procedural pieces in the design's own palette.
  return roomPicks(d, roomId).reduce((s, id) => s + scoreTags(target, d.taste ? shownTags(entry(id), d.taste) : tagsOf(id)), 0)
}

const r2 = (n: number) => Math.round(n * 100) / 100
