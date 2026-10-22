/**
 * Taste designs: a Design carrying a profile (docs/archive/taste-design.md §5–§7). The profile decides
 * every default; the person refines with three plain sliders and "Why this?" swaps.
 */
import { LOOKS, plan as getPlan } from '../data'
import { resolveDesign } from '../resolve'
import { Design, type Grade } from '../types'
import { blend, Household, proposeRooms, type Member } from './household'
import { lookProfile, nearestLook } from './looks'
import { recolour } from './palette'
import { tagsOf } from './pool'
import { Profile, profileSimilarity, VETOES } from './profile'
import { colourFamily, lab, mainColour } from './tagger'
import { clamp1, type Scale } from './vocabulary'

/** A new design for a plan, compiled from a profile. */
export function tasteDesign(planId: string, profile: Profile, grade: Grade = 'super_lux'): Design {
  getPlan(planId)
  const taste = Profile.parse(profile)
  return Design.parse({ version: 1, plan: planId, look: nearestLook(taste).id, grade, budget_egp: null, finishes: {}, rooms: {}, taste })
}

/**
 * A couple's design (S7): the blend drives the whole home; `rooms` mode lets one person lead
 * chosen rooms (Wright proposes the split when none is given); `tiebreak` starts from the blend
 * and is refined by a shared round (`setTaste` with the refined profile).
 */
export function householdDesign(planId: string, members: [Member, Member], mode: Household['mode'], grade: Grade = 'super_lux', rooms?: Record<string, 0 | 1>): Design {
  const plan = getPlan(planId)
  const [a, b] = members.map((m) => ({ ...m, taste: Profile.parse(m.taste) })) as [Member, Member]
  const household = Household.parse({ members: [a, b], mode, rooms: mode === 'rooms' ? (rooms ?? proposeRooms(a.taste, b.taste, plan)) : {} })
  return { ...tasteDesign(planId, blend(a.taste, b.taste), grade), household }
}

/** Replace a design's profile: layouts, grades and budget stay; choices re-derive from taste. */
export function setTaste(d: Design, profile: Profile): Design {
  const taste = Profile.parse(profile)
  const rooms = Object.fromEntries(Object.entries(d.rooms).map(([id, r]) => [id, { layout: r.layout, grade: r.grade, finishes: {}, furniture: {} }]))
  return { ...d, look: nearestLook(taste).id, finishes: {}, rooms, taste }
}

// ─── The three sliders (owner decision: no per-dimension controls) ──────────

export const SLIDERS = {
  light: { label: ['Darker', 'Lighter'], dims: { lightness: 1 } },
  bold: { label: ['Calmer', 'Bolder'], dims: { saturation: 1, pattern: 0.7, ornament: 0.4 } },
  warm: { label: ['Cooler', 'Warmer'], dims: { temperature: 1 } },
} as const satisfies Record<string, { label: readonly [string, string]; dims: Partial<Record<Scale, number>> }>
export type Slider = keyof typeof SLIDERS

/** Move a profile along one slider by `amount` (−1…1). A moved dimension becomes surer. */
export function adjust(p: Profile, slider: Slider, amount: number): Profile {
  const scales = { ...p.scales }
  for (const [dim, k] of Object.entries(SLIDERS[slider].dims) as [Scale, number][]) {
    const [mu, spread] = scales[dim] ?? [0, 0.6]
    scales[dim] = [round(clamp1(mu + amount * k * 0.5)), round(Math.max(0.15, spread - Math.abs(amount) * 0.1))]
  }
  return { ...p, scales }
}

/** Where a profile sits on each slider (−1…1), for drawing them. */
export function sliderValue(p: Profile, slider: Slider): number {
  const dims = Object.entries(SLIDERS[slider].dims) as [Scale, number][]
  const w = dims.reduce((s, [, k]) => s + k, 0)
  return round(dims.reduce((s, [dim, k]) => s + (p.scales[dim]?.[0] ?? 0) * k, 0) / w)
}

const round = (n: number) => Math.round(n * 100) / 100

// ─── The style card (S6) ────────────────────────────────────────────────────

const GENRE: Record<string, string> = {
  'sand-linen': 'Warm minimal', 'quiet-luxury': 'Quiet luxury', 'neo-classic': 'Modern classic', boho: 'Boho',
}

export interface StyleSummary {
  name: string
  look: string
  palette: { hex: string; share: number; name: string }[]
  materials: string[]
  learned: string[]
  avoid: string[]
}

/**
 * The style card: a name ("Warm minimal, leaning Japandi"), the palette of the compiled home
 * with proportions, three material chips and what was learned, in plain words.
 */
export function styleSummary(d: Design): StyleSummary {
  if (!d.taste) throw new Error('Not a taste design')
  const p = d.taste
  const ranked = [...LOOKS].map((l) => ({ l, s: profileSimilarity(p, lookProfile(l)) })).sort((a, b) => b.s - a.s || a.l.id.localeCompare(b.l.id))
  // The four looks are all warm; a clearly cool profile is its own region.
  const base = (p.scales.temperature?.[0] ?? 0) < -0.15 ? 'Cool contemporary' : GENRE[ranked[0]!.l.id]!
  const lean = leaning(p) ?? (ranked[1] && ranked[0]!.s - ranked[1].s < 0.08 ? GENRE[ranked[1].l.id] : undefined)
  // Proper names keep their capital ("leaning Japandi"); descriptive ones read as words ("leaning warm minimal").
  const leanWord = lean && (/^(Japandi|Mediterranean|Mid-century)$/.test(lean) ? lean : lean.toLowerCase())
  // Once their designer has named the style in the brief, that name is used everywhere.
  const name = p.brief?.genre || (lean && lean !== base ? `${base}, leaning ${leanWord}` : base)

  // Palette: what the compiled home actually shows, weighted by visual size.
  const r = resolveDesign(d)
  const weights = new Map<string, number>()
  const add = (hex: string | undefined, w: number) => { if (hex) weights.set(hex.toLowerCase(), (weights.get(hex.toLowerCase()) ?? 0) + w) }
  for (const room of r.rooms) {
    const area = room.room.w * room.room.h
    // Ceilings are white everywhere and fittings are small: the palette is walls, floors and pieces.
    for (const [surface, e] of Object.entries(room.finishes)) {
      if (surface === 'ceiling' || surface === 'bath_fittings') continue
      add(e?.material?.color, surface.includes('floor') ? area * 0.5 : surface.includes('wall') ? area * 0.6 : area * 0.15)
    }
    for (const e of Object.values(room.furniture)) {
      // What is shown: procedural pieces in the profile's palette, real products in theirs.
      const hex = e?.model ? mainColour(recolour(e, e.model, p)) : undefined
      // Accents are small pieces but carry the 10% the eye goes to first.
      const accent = hex && colourFamily(hex).dim === 'accent' ? 3 : 1
      add(hex, (e?.dims ? Math.max(0.4, e.dims.w * e.dims.d) * 4 : 1) * accent)
    }
  }
  // Swatches that read as the same colour name merge; slivers under 3% drop out.
  const named = new Map<string, { hex: string; w: number }>()
  for (const c of cluster([...weights])) {
    const n = colourName(c.hex)
    const cur = named.get(n)
    if (cur) cur.w += c.w
    else named.set(n, { ...c })
  }
  const all = [...named.values()].sort((a, b) => b.w - a.w || a.hex.localeCompare(b.hex))
  const sum = all.reduce((s, x) => s + x.w, 0)
  const palette = all.filter((x) => x.w / sum >= 0.03).slice(0, 5)
  const total = palette.reduce((s, x) => s + x.w, 0)

  const materials = topMaterials(p)
  return {
    name,
    look: ranked[0]!.l.id,
    palette: palette.map((x) => ({ hex: x.hex, share: Math.round((x.w / total) * 100), name: colourName(x.hex) })),
    materials,
    learned: learnedLines(p),
    avoid: p.vetoes.map((v) => VETOES[v]?.label ?? v),
  }
}

function leaning(p: Profile): string | undefined {
  const s = (d: Scale) => p.scales[d]?.[0] ?? 0
  const w = (dim: 'wood_tone' | 'accent' | 'stone', v: string) => p.sets[dim]?.[v] ?? 0
  if (w('wood_tone', 'pale') > 0.4 && s('ornament') < -0.2 && s('lightness') > 0.3) return 'Japandi'
  if (w('accent', 'terracotta') > 0.4 && s('temperature') > 0.4) return 'Mediterranean'
  if (s('lightness') < -0.2) return 'Deep and moody'
  if (w('wood_tone', 'mid') > 0.4 && s('line') > 0.1 && s('weight') <= 0 && s('saturation') > 0) return 'Mid-century'
  if (s('ornament') > 0.3 && s('formality') > 0.3) return 'Neo-classic'
  return undefined
}

function topMaterials(p: Profile): string[] {
  const out: [string, number][] = []
  const wood = p.sets.wood_tone
  for (const [v, w] of Object.entries(wood ?? {})) if (v !== 'none') out.push([`${v === 'pale' ? 'Pale' : v === 'mid' ? 'Mid-tone' : 'Dark'} wood`, w])
  for (const [v, w] of Object.entries(p.sets.stone ?? {})) if (v !== 'none') out.push([v === 'marble' ? 'Marble' : v === 'travertine' ? 'Travertine' : v === 'terrazzo' ? 'Terrazzo' : 'Dark stone', w])
  for (const [v, w] of Object.entries(p.sets.metal ?? {})) out.push([v === 'brass' ? 'Brass' : v === 'bronze' ? 'Bronze' : v === 'black' ? 'Black metal' : 'Chrome', w * 0.9])
  for (const [v, w] of Object.entries(p.multi.textiles ?? {})) out.push([v === 'boucle' ? 'Bouclé' : v === 'rattan' ? 'Rattan & cane' : v.charAt(0).toUpperCase() + v.slice(1), w])
  return out.filter(([, w]) => w > 0.2).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 3).map(([m]) => m)
}

function learnedLines(p: Profile): string[] {
  const likes: string[] = []
  const dislikes: string[] = []
  const s = (d: Scale) => p.scales[d]
  const sure = (d: Scale, t = 0.3) => { const v = s(d); return v && Math.abs(v[0]) > t && v[1] < 0.6 ? v[0] : 0 }
  if (sure('lightness') > 0) likes.push('light, airy rooms'); else if (sure('lightness') < 0) likes.push('deep, moody rooms')
  if (sure('temperature') > 0) likes.push('warm tones'); else if (sure('temperature') < 0) likes.push('cool tones')
  if (sure('line', 0.2) > 0) likes.push('soft curves'); else if (sure('line', 0.2) < 0) likes.push('clean straight lines')
  if (sure('ornament', 0.2) > 0) likes.push('detail and mouldings'); else if (sure('ornament', 0.2) < 0) dislikes.push('ornament')
  if (sure('pattern', 0.2) > 0) likes.push('layered pattern'); else if (sure('pattern', 0.2) < 0) dislikes.push('busy pattern')
  const mats = topMaterials(p).map((m) => m.toLowerCase())
  if (mats.length) likes.push(mats.slice(0, 2).join(' and '))
  for (const [dim, weights] of [['neutral', p.sets.neutral], ['metal', p.sets.metal]] as const) {
    for (const [v, w] of Object.entries(weights ?? {})) if (w < -0.6) dislikes.push(dim === 'metal' ? (v === 'brass' ? 'gold' : v) : v)
  }
  for (const v of p.vetoes) dislikes.push((VETOES[v]?.label ?? v).toLowerCase())
  const lines: string[] = []
  if (likes.length) lines.push(`You like ${list(likes)}.`)
  if (dislikes.length) lines.push(`You avoid ${list([...new Set(dislikes)])}.`)
  return lines
}

const list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`)

/** Merge near-identical colours so the palette reads as a few swatches. */
function cluster(entries: [string, number][]): { hex: string; w: number }[] {
  const out: { hex: string; w: number }[] = []
  for (const [hex, w] of [...entries].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))) {
    const near = out.find((o) => dist(o.hex, hex) < 28)
    if (near) near.w += w
    else out.push({ hex, w })
  }
  return out.sort((a, b) => b.w - a.w || a.hex.localeCompare(b.hex))
}
const rgb = (hex: string) => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255] }
const dist = (a: string, b: string) => { const x = rgb(a); const y = rgb(b); return Math.hypot(x[0]! - y[0]!, x[1]! - y[1]!, x[2]! - y[2]!) }

/** A plain name for a swatch ("Soft cream", "Deep walnut"). */
function colourName(hex: string): string {
  const f = colourFamily(hex)
  const { L } = lab(hex)
  const shade = L > 85 ? 'Soft ' : L < 35 ? 'Deep ' : ''
  const names: Record<string, string> = {
    white: 'white', cream: 'cream', beige: 'sand', greige: 'greige', grey: 'grey', green: 'sage', blue: 'navy',
    terracotta: 'clay', mustard: 'ochre', brown: 'walnut', black: 'charcoal', red: 'rust', purple: 'plum',
  }
  // Honey-tan "mustard" is almost always oak or rattan, not an ochre accent.
  const n = f.v === 'mustard' && lab(hex).C < 45 ? 'oak' : names[f.v] ?? f.v
  return (shade + n).replace(/^./, (c) => c.toUpperCase())
}

/** Tags of one option (for "Why this?" UIs that want the raw dimensions). */
export const optionTags = tagsOf
