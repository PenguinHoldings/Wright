/**
 * Recipe colours come from the profile (docs/taste-design.md §2). A procedural piece — shown as
 * a recipe because no real product model fits — was authored in one look's palette. In a taste
 * design it takes the profile's palette instead, role for role: the look's walls/textile tones
 * become the profile's base, its wood the profile's wood, its accent the profile's accent.
 * Real products (IKEA models) keep their real colours.
 */
import { LOOKS } from '../data'
import { generatedAsset } from '../library'
import type { CatalogEntry, ModelSpec } from '../types'
import { tagsOf } from './pool'
import type { Profile } from './profile'
import { colourTags, lab, mainColour } from './tagger'
import type { Tags } from './vocabulary'

export type Role = 'base' | 'secondary' | 'wood' | 'accent' | 'metal' | 'stone'

const NEUTRAL: Record<string, string> = { white: '#F2EFE9', cream: '#ECE3D2', beige: '#D9CBB4', greige: '#D3CBC0', grey: '#BDBCB8' }
const WOOD: Record<string, string> = { pale: '#C9A97E', mid: '#A67C52', dark: '#4E3829', none: '#E4DCCD' }
const ACCENT: Record<string, [muted: string, rich: string]> = {
  green: ['#8F9A7E', '#5F6E45'], blue: ['#6F7F93', '#243247'], terracotta: ['#B98468', '#B8653F'], mustard: ['#C2A566', '#C9A23A'],
  brown: ['#7A6352', '#4A3428'], black: ['#3B3833', '#1F1E1C'], red: ['#9A6A62', '#8E3B2F'], purple: ['#7E7088', '#5E4A6B'],
}
const METAL: Record<string, string> = { brass: '#B08D57', bronze: '#8A6A45', black: '#2B2A28', chrome: '#B9B6B0' }
const STONE: Record<string, string> = { marble: '#E7E2DA', travertine: '#D8C9B1', terrazzo: '#DDD5C8', dark: '#3A3733', none: '#D8C9B1' }

const best = (w: Record<string, number> | undefined, skip: string[] = []) =>
  Object.entries(w ?? {}).filter(([k]) => !skip.includes(k)).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))

/** Shift a colour's lightness (−1…1) — for deep, moody profiles. */
function shade(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16)
  const f = (c: number) => Math.round(Math.max(0, Math.min(255, amount < 0 ? c * (1 + amount) : c + (255 - c) * amount)))
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => f(c).toString(16).padStart(2, '0')).join('')}`
}

/** The profile's palette by role. */
export function profilePalette(p: Profile): Record<Role, string> {
  const neutrals = best(p.sets.neutral)
  const light = p.scales.lightness?.[0] ?? 0.4
  const rich = (p.scales.saturation?.[0] ?? -0.3) > 0.1 ? 1 : 0
  const accent = best(p.sets.accent, ['none'])[0]
  const dark = light < -0.2 ? Math.max(-0.45, light * 0.5) : 0
  return {
    base: shade(NEUTRAL[neutrals[0]?.[0] ?? 'cream']!, dark),
    secondary: shade(NEUTRAL[neutrals[1]?.[0] ?? neutrals[0]?.[0] ?? 'beige']!, dark * 0.6),
    wood: WOOD[best(p.sets.wood_tone, ['none'])[0]?.[0] ?? 'pale']!,
    accent: accent && accent[1] > 0 ? ACCENT[accent[0]]![rich] : shade(NEUTRAL[neutrals[1]?.[0] ?? 'beige']!, -0.25),
    metal: METAL[best(p.sets.metal)[0]?.[0] ?? 'brass']!,
    stone: STONE[best(p.sets.stone, ['none'])[0]?.[0] ?? 'none']!,
  }
}

/** Which role a look palette colour plays. */
function roleOf(paletteRole: string): Role {
  if (paletteRole === 'wood' || paletteRole === 'fibre') return 'wood'
  if (paletteRole === 'metal') return 'metal'
  if (paletteRole === 'stone') return 'stone'
  if (paletteRole === 'walls') return 'base'
  if (paletteRole === 'secondary' || paletteRole === 'textile') return 'secondary'
  return 'accent'
}

const dist = (a: string, b: string) => { const x = lab(a); const y = lab(b); return Math.hypot(x.L - y.L, x.a - y.a, x.b - y.b) }

/**
 * Only procedural pieces are recoloured; real products keep their real colours — IKEA's own models,
 * and products with a model generated from their photograph (the catalogue describes those as they are).
 */
export const recolourable = (e: CatalogEntry) => !e.asset && !!e.model && !generatedAsset(e)

/** A procedural piece's model in the profile's palette (fixed literal colours like linen stay). */
export function recolour(e: CatalogEntry, model: ModelSpec, p: Profile): ModelSpec {
  if (!recolourable(e)) return model
  const look = LOOKS.find((l) => e.id.startsWith(`${l.id}.`))
  if (!look) return model
  const pal = profilePalette(p)
  const colors = Object.fromEntries(Object.entries(model.colors).map(([slot, hex]) => {
    if (slot === 'linen' || slot === 'panel') return [slot, hex]
    const near = [...look.palette].sort((a, b) => dist(hex, a.hex) - dist(hex, b.hex))[0]!
    // Colours far from every palette colour are authored literals (bedding, glass): keep them.
    return [slot, dist(hex, near.hex) < 14 ? pal[roleOf(near.role)] : hex]
  }))
  return { ...model, colors }
}

const tagCache = new Map<string, Tags>()

/** Tags of an option as it will be shown under a profile (recoloured pieces re-read their colour). */
export function shownTags(e: CatalogEntry, p: Profile): Tags {
  const t = tagsOf(e.id)
  if (!recolourable(e)) return t
  const key = `${e.id}|${JSON.stringify(profilePalette(p))}`
  const hit = tagCache.get(key)
  if (hit) return hit
  const hex = mainColour(recolour(e, e.model!, p))
  // An adapted colour matches any profile by construction — weak evidence of fit, so it counts as derived.
  const out: Tags = { ...t, ...(hex ? colourTags(hex, 'parsed') : {}) }
  // Its wood and metal are the profile's now too.
  const wood = best(p.sets.wood_tone, ['none'])[0]?.[0]
  if (wood && t.wood_tone && t.wood_tone.v !== 'none') out.wood_tone = { v: wood, src: 'parsed' }
  const metal = best(p.sets.metal)[0]?.[0]
  if (metal && t.metal) out.metal = { v: metal, src: 'parsed' }
  // A recoloured piece has one colour family — drop the one it was authored in if it changed.
  if (out.neutral && out.accent) {
    const fresh = hex ? colourTags(hex, 'parsed') : {}
    if (fresh.neutral) delete out.accent
    else delete out.neutral
  }
  tagCache.set(key, out)
  return out
}
