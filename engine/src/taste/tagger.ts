/**
 * Deterministic taggers: colour (from a hex), words (from names and descriptions), materials
 * (from a finish's material values) and IKEA colourways (from the product URL). Pure and free —
 * the offline build (`npm run data`) uses them to tag the whole pool.
 */
import type { MaterialSpec, Surface } from '../types'
import { clamp1, type Dim, type SetDim, type Tag, type TagSource, type Tags } from './vocabulary'

// ─── Colour ────────────────────────────────────────────────────────────────

export interface Lab { L: number; a: number; b: number; C: number; h: number }

/** sRGB hex → CIE Lab (D65), plus chroma and hue angle in degrees. */
export function lab(hex: string): Lab {
  const n = parseInt(hex.slice(1), 16)
  const lin = (c: number) => { const s = c / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 }
  const [r, g, b] = [lin((n >> 16) & 255), lin((n >> 8) & 255), lin(n & 255)]
  const x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b
  const z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116)
  const L = 116 * f(y) - 16
  const A = 500 * (f(x) - f(y))
  const B = 200 * (f(y) - f(z))
  return { L, a: A, b: B, C: Math.hypot(A, B), h: ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360 }
}

/** A colour's family: a neutral (walls, big upholstery) or an accent. */
export function colourFamily(hex: string): { dim: 'neutral' | 'accent'; v: string } {
  const { L, b, C, h } = lab(hex)
  if (L < 22 && C < 10) return { dim: 'accent', v: 'black' }
  // Warm neutrals carry a lot of yellow; greens and blues read as colour much sooner.
  const cool = h >= 100 && h < 300
  const tan = h >= 55 && h < 90 && C < 35 && L >= 45
  if (C < (cool ? 6 : 14) || tan) {
    if (L >= 92 && b < 6) return { dim: 'neutral', v: 'white' }
    if (b < 4 || L < 40) return { dim: 'neutral', v: 'grey' }
    if (L >= 86 && b >= 6) return { dim: 'neutral', v: 'cream' }
    return { dim: 'neutral', v: b < 9 ? 'greige' : 'beige' }
  }
  if (C >= 45 && (h >= 340 || h < 42)) return { dim: 'accent', v: 'red' }
  if (h >= 100 && h < 200) return { dim: 'accent', v: 'green' }
  if (h >= 200 && h < 290) return { dim: 'accent', v: 'blue' }
  if (h >= 290 && h < 340) return { dim: 'accent', v: 'purple' }
  if (h >= 340 || h < 20) return { dim: 'accent', v: 'red' }
  if (h < 55) return { dim: 'accent', v: L < 45 ? 'brown' : 'terracotta' }
  return { dim: 'accent', v: L < 45 ? 'brown' : 'mustard' }
}

/** Palette tags of one colour: lightness, temperature, saturation and its family. */
export function colourTags(hex: string, src: TagSource): Tags {
  const { L, a, b, C } = lab(hex)
  const fam = colourFamily(hex)
  const r2 = (n: number) => Math.round(n * 100) / 100
  return {
    lightness: { v: r2(clamp1((L / 100) * 2 - 1)), src },
    temperature: { v: r2(clamp1((b + 0.3 * a) / 35)), src },
    saturation: { v: r2(clamp1((C / 40) * 2 - 1)), src },
    [fam.dim]: { v: fam.v, src },
  }
}

/** The recipe slot that carries a procedural piece's main colour (a rug's field, not its border). */
export const MAIN_SLOT: Record<string, string> = {
  sofa: 'upholstery', chair: 'upholstery', table: 'top', round_table: 'top', cabinet: 'fronts',
  bed: 'headboard', rug: 'field', pendant: 'shade', floor_lamp: 'shade', wall_panel: 'frame',
}

/** The colour a procedural piece mostly shows. */
export function mainColour(model: { recipe: string; colors: Record<string, string> }): string | undefined {
  return model.colors[MAIN_SLOT[model.recipe] ?? ''] ?? Object.values(model.colors)[0]
}

// ─── IKEA colourways ───────────────────────────────────────────────────────

/**
 * Colour words IKEA puts at the end of a product URL ("…-vissle-dark-grey-…"), with the hex
 * each reads as in 3D. Two-word colours are matched before single words.
 */
export const COLOUR_HEX: Record<string, string> = {
  'dark-grey': '#4f5052', 'light-grey': '#c9c9c6', 'grey-beige': '#b7ab9a', 'dark-blue': '#27344d',
  'light-blue': '#a9bfd1', 'dark-brown': '#4a3326', 'light-brown': '#a88462', 'dark-green': '#2f4034',
  'off-white': '#eee9df', white: '#f4f3ef', black: '#1e1e1e', anthracite: '#383a3c', grey: '#8f8f8c',
  beige: '#d6c7ad', brown: '#7a5638', blue: '#3f5f86', green: '#5f7a55', red: '#a8332e', yellow: '#d9b33c',
  pink: '#d8a3a6', orange: '#d0763a', turquoise: '#3f9a98', lilac: '#a99bc0', purple: '#6a4a78',
  multicolour: '#9c7c62', natural: '#cdb690', oak: '#c9a97e', walnut: '#5b3f2c', birch: '#d9c3a0',
  ash: '#cfb999', rattan: '#c49a63', bamboo: '#c9ab74', gold: '#b8934f', brass: '#b08d57', cream: '#ece3cf',
  terracotta: '#b8653f', olive: '#7a7a55', bright: '#c9c2b0', glass: '#d9e1e2',
}
export const COLOUR_WORDS = Object.keys(COLOUR_HEX)

/** Colour words in a product URL's slug, two-word colours first. */
export function colourWords(url: string | null): string[] {
  let slug = (url ?? '').toLowerCase().replace(/\/$/, '').split('/').pop() ?? ''
  const found: string[] = []
  for (const c of COLOUR_WORDS) {
    const re = new RegExp(`(^|-)${c}(?=-|$)`, 'g')
    if (re.test(slug)) { found.push(c); slug = slug.replace(re, '-') }
  }
  return found
}

// ─── Words ─────────────────────────────────────────────────────────────────

type Rule = [RegExp, string]
const first = (text: string, rules: Rule[]) => rules.find(([re]) => re.test(text))?.[1]

const WOOD: Rule[] = [
  [/walnut|wenge|mahogany|dark[- ](oak|wood|brown)|smoked oak|espresso|black-brown/i, 'dark'],
  [/teak|acacia|mango|mid[- ]oak|natural oak|medium brown|brown[- ]stained|beech|rubberwood|light-brown/i, 'mid'],
  [/\boak\b|birch|\bash\b|pine|bamboo|white[- ]stained/i, 'pale'],
]
const STONE: Rule[] = [
  [/nero|basalt|slate|granite|dark[- ]marble|black[- ]marble|dark stone/i, 'dark'],
  [/terrazzo/i, 'terrazzo'],
  [/travertin|limestone/i, 'travertine'],
  [/marble|calacatta|carrara|statuario|onyx|onix/i, 'marble'],
]
const METAL: Rule[] = [
  [/brass|gold/i, 'brass'],
  [/bronze|gunmetal/i, 'bronze'],
  [/black (metal|steel|powder)|matte black|powder-coated black/i, 'black'],
  [/chrome|nickel|stainless|\bsteel\b|alumin|silver/i, 'chrome'],
]
const TEXTILES: Rule[] = [
  [/linen/i, 'linen'],
  [/bouc/i, 'boucle'],
  [/velvet/i, 'velvet'],
  [/leather/i, 'leather'],
  [/rattan|\bcane\b|jute|wicker|seagrass|woven|raffia|rope|bamboo/i, 'rattan'],
]
const CURVED = /curv|\bround|\barch|oval|wave|sculpt|bouc|barrel|tub chair|cloud/i
const STRAIGHT = /\bblock|square|rectang|linear|straight|box/i
const ORNATE = /tufted|carved|mould|fluted|chester|wing|scallop|baroque|classic|panelled|coffer|rolled-arm|turned|ornate/i
const PLAIN = /flush|\bslab\b|handleless|minimal|plain/i
const FORMAL = /tufted|wing|classic|rolled-arm|chester|upright|high-back/i
const RELAXED = /\blow\b|lounge|modular|floor cushion|relaxed|slouch|deep/i
const LEGGY = /leggy|hairpin|slim|slender|legs?\b/i
const HEAVY = /\bblock|plinth|solid|chunky|pedestal|drum/i
// A pattern on a surface: not an art print, and not a lamp of "geometric form".
const PATTERNED = /kilim|pattern|stripe|\bcheck(ed|s)?\b|checker|geometric (pattern|print|motif|weave|rug|tile)|printed|\b(floral|animal|block)[- ]print|floral|zellige|herringbone|chevron/i
// A shiny finish: not a mirror on the wall.
const GLOSS = /polished|gloss|lacquer|mirrored|mirror[- ](finish|polish)/i
const MATTE = /matte|honed|brushed|satin|limewash|oil/i
const WOODY = /\boak\b|walnut|wood|timber|veneer|teak|birch|\bash\b|pine|acacia|mango|bamboo|parquet|plank|herringbone/i

/** The words a text affirms: what it rules out ("no pattern", "without gloss", "glass-free") is dropped, so it can't count as present. */
export const affirmed = (text: string) => text.replace(/\b(?:no|not|non|without|never|nothing|zero)[\s-]+(?:(?!no\b)[\w']+[\s-]+)?[\w']+/gi, ' ').replace(/\b[\w']+-free\b/gi, ' ')

/** Material and form tags read from a product's or finish's words. */
export function wordTags(raw: string, src: TagSource = 'parsed'): Tags {
  const text = affirmed(raw)
  const t: Tags = {}
  const put = (dim: Dim, v: Tag['v'] | undefined) => { if (v !== undefined) t[dim] = { v, src } }
  put('wood_tone', first(text, WOOD))
  put('stone', first(text, STONE))
  put('metal', first(text, METAL))
  const textiles = TEXTILES.filter(([re]) => re.test(text)).map(([, v]) => v)
  if (textiles.length) put('textiles', textiles)
  if (CURVED.test(text)) put('line', 0.6)
  else if (STRAIGHT.test(text)) put('line', -0.6)
  if (ORNATE.test(text)) put('ornament', 0.6)
  else if (PLAIN.test(text)) put('ornament', -0.6)
  if (FORMAL.test(text)) put('formality', 0.5)
  else if (RELAXED.test(text)) put('formality', -0.4)
  if (HEAVY.test(text)) put('weight', 0.4)
  else if (LEGGY.test(text)) put('weight', -0.4)
  if (PATTERNED.test(text)) put('pattern', 0.6)
  if (GLOSS.test(text)) put('sheen', 0.7)
  else if (MATTE.test(text)) put('sheen', -0.5)
  if (WOODY.test(text)) put('wood_presence', 0.6)
  return t
}

// ─── Finishes ──────────────────────────────────────────────────────────────

const FLOOR: Rule[] = [
  [/terrazzo/i, 'terrazzo'],
  [/oak|wood|parquet|herringbone|plank|walnut|chevron/i, 'wood'],
  [/marble|calacatta|carrara|statuario|onyx|onix|nero|veined/i, 'marble'],
]
const CEILING: Rule[] = [
  [/coffer|cornice|moulding|rosette|medallion/i, 'coffered'],
  [/beam|slat|timber/i, 'beams'],
  [/stepped|tray|layered|drop/i, 'stepped'],
  [/cove|shadow-gap|floating|glow|linear|concealed|trimless|indirect/i, 'cove'],
]
const WALLS: Rule[] = [
  [/panel|moulding|wainscot|boiserie|fluted|slat/i, 'panelling'],
  [/limewash|tadelakt|microcement|plaster|texture|venetian/i, 'limewash'],
  [/stone|marble|travertin|slab/i, 'stone'],
]
const DOORS: Rule[] = [
  [/arch/i, 'arched'],
  [/panel|shaker|raised|moulded|classic/i, 'panelled'],
]

/** Metal family of a metallic material from its colour. */
export function metalOf(hex: string): string {
  const { L, b } = lab(hex)
  if (L < 32) return 'black'
  if (b > 14) return L > 50 ? 'brass' : 'bronze'
  return b > 8 && L < 55 ? 'bronze' : 'chrome'
}

/** The architecture dimension a finish surface speaks to. */
export const SURFACE_DIM: Partial<Record<Surface, SetDim>> = {
  floor: 'floor', bedroom_floor: 'floor', bath_floor: 'floor', ceiling: 'ceiling', walls: 'walls', doors: 'doors',
}

/**
 * Tags of a finish: colour and sheen from its material (authored values), architecture,
 * stone, wood and pattern from its words. `extra` (authored per finish) wins over parsing.
 */
export function finishTags(surface: Surface, name: string, description: string, material: MaterialSpec, extra: Tags = {}): Tags {
  const text = `${name}. ${description}`
  const words = wordTags(text)
  const t: Tags = { ...colourTags(material.color, 'authored') }
  // Surfaces show their colour, not the product's form: keep only the material words.
  for (const dim of ['wood_tone', 'stone', 'pattern', 'wood_presence', 'textiles'] as const) if (words[dim]) t[dim] = words[dim]
  const metallic = (material.metalness ?? 0) > 0.5
  t.sheen = { v: Math.round(clamp1(1 - 2.4 * material.roughness + (metallic ? 0.3 : 0)) * 100) / 100, src: 'authored' }
  if (words.sheen && Math.sign(words.sheen.v as number) !== Math.sign(t.sheen.v as number)) t.sheen = words.sheen
  if (metallic) t.metal = words.metal ?? { v: metalOf(material.color), src: 'authored' }
  const dim = SURFACE_DIM[surface]
  if (dim === 'floor') t.floor = { v: first(text, FLOOR) ?? 'stone', src: 'parsed' }
  if (dim === 'ceiling') t.ceiling = { v: first(text, CEILING) ?? 'flat', src: 'parsed' }
  if (dim === 'walls') t.walls = { v: first(text, WALLS) ?? 'paint', src: 'parsed' }
  if (dim === 'doors') t.doors = { v: first(text, DOORS) ?? 'flush', src: 'parsed' }
  if (surface === 'kitchen_fronts' || surface === 'doors') {
    if (words.ornament) t.ornament = words.ornament
    if (!t.wood_tone && WOODY.test(text)) t.wood_tone = { v: woodToneOf(material.color), src: 'authored' }
  }
  if (t.floor?.v === 'wood' && !t.wood_tone) t.wood_tone = { v: woodToneOf(material.color), src: 'authored' }
  return { ...t, ...extra }
}

/** Wood tone of a wood-coloured hex. */
export function woodToneOf(hex: string): string {
  const { L } = lab(hex)
  return L >= 64 ? 'pale' : L >= 44 ? 'mid' : 'dark'
}

/** Merge tag sets; for each dimension the stronger source wins (ties: the later set). */
export function mergeTags(...sets: Tags[]): Tags {
  const out: Tags = {}
  const rank = { authored: 4, hand: 3, vision: 2, parsed: 1 } as const
  for (const s of sets) {
    for (const [dim, tag] of Object.entries(s) as [Dim, Tag][]) {
      const cur = out[dim]
      if (!cur || rank[tag.src] >= rank[cur.src]) out[dim] = tag
    }
  }
  return out
}
