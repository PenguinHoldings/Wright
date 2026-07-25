/**
 * Plan symbols — furniture glyphs and MEP device symbols.
 *
 * Two rules borrowed from how real sets are drawn:
 *
 *  1. Furniture is drawn to scale as a recognisable glyph, never as a labelled box. A sofa
 *     reads as a sofa because of its back and arms, a bed because of its pillows. Item
 *     names do NOT go on the plan — they go in a schedule, and the plan carries a short tag
 *     (F-01). That is what stops a furniture plan turning into a wall of jumbled text.
 *
 *  2. MEP devices are drawn at a fixed size regardless of plan scale, because they are
 *     conventional glyphs standing for a device, not scaled objects.
 */
import type { AnnotationKind } from '../scene/types'
import { ANNOTATION_META } from '../scene/construction'

const INK = '#1B1A17'
const LINE = '#5A564F'
const MUTE = '#8A867E'

const n = (v: number): string => v.toFixed(1)

/** Broad furniture families, derived from the catalog's `category.variant` key form. */
export type PlanGlyph =
  | 'sofa' | 'armchair' | 'bed' | 'table' | 'dining_table' | 'dining_chair'
  | 'wardrobe' | 'nightstand' | 'shelf' | 'rug' | 'plant' | 'lamp' | 'box'

/** Map a catalog key ("sofa.ektorp_3_seat") to the glyph that should represent it. */
export function glyphFor(assetKey: string): PlanGlyph {
  const cat = assetKey.split('.')[0] ?? ''
  switch (cat) {
    case 'sofa': return 'sofa'
    case 'chair': case 'armchair': case 'stool': return 'armchair'
    case 'bed': return 'bed'
    case 'dining_table': return 'dining_table'
    case 'dining_chair': return 'dining_chair'
    case 'wardrobe': return 'wardrobe'
    case 'nightstand': return 'nightstand'
    case 'shelf': case 'console': case 'desk': return 'shelf'
    case 'rug': return 'rug'
    case 'plant': return 'plant'
    case 'lamp': case 'floor_lamps': return 'lamp'
    case 'table': return 'table'
    default: return 'box'
  }
}

/**
 * Draw a furniture glyph centred on the origin, sized w x d in SVG units.
 * The caller applies translate/rotate, so everything here is axis-aligned with the item's
 * front facing -Y (up the sheet), matching rotation 0 = facing north in the IR.
 */
export function furnitureGlyph(glyph: PlanGlyph, w: number, d: number): string {
  const hw = w / 2
  const hd = d / 2
  const body = (extra = '') =>
    `<rect x="${n(-hw)}" y="${n(-hd)}" width="${n(w)}" height="${n(d)}" fill="#FFFFFF" stroke="${INK}" stroke-width="0.9"/>${extra}`

  switch (glyph) {
    case 'sofa': {
      // Back along the rear edge, arms down each side, seat cushions divided.
      const t = Math.min(d * 0.22, 7)
      const arm = Math.min(w * 0.1, 7)
      return `${body()}
        <rect x="${n(-hw)}" y="${n(-hd)}" width="${n(w)}" height="${n(t)}" fill="#EFEDE8" stroke="${INK}" stroke-width="0.9"/>
        <rect x="${n(-hw)}" y="${n(-hd)}" width="${n(arm)}" height="${n(d)}" fill="#EFEDE8" stroke="${INK}" stroke-width="0.9"/>
        <rect x="${n(hw - arm)}" y="${n(-hd)}" width="${n(arm)}" height="${n(d)}" fill="#EFEDE8" stroke="${INK}" stroke-width="0.9"/>
        <line x1="0" y1="${n(-hd + t)}" x2="0" y2="${n(hd)}" stroke="${LINE}" stroke-width="0.6"/>`
    }
    case 'armchair': {
      const t = Math.min(d * 0.24, 6)
      const arm = Math.min(w * 0.16, 5)
      return `${body()}
        <rect x="${n(-hw)}" y="${n(-hd)}" width="${n(w)}" height="${n(t)}" fill="#EFEDE8" stroke="${INK}" stroke-width="0.9"/>
        <rect x="${n(-hw)}" y="${n(-hd)}" width="${n(arm)}" height="${n(d)}" fill="#EFEDE8" stroke="${INK}" stroke-width="0.9"/>
        <rect x="${n(hw - arm)}" y="${n(-hd)}" width="${n(arm)}" height="${n(d)}" fill="#EFEDE8" stroke="${INK}" stroke-width="0.9"/>`
    }
    case 'bed': {
      // Pillows at the head (rear), turn-down line across the foot.
      const pillowD = Math.min(d * 0.17, 11)
      const gap = Math.min(w * 0.04, 3)
      const pw = (w - gap * 3) / 2
      return `${body()}
        <rect x="${n(-hw + gap)}" y="${n(-hd + gap)}" width="${n(pw)}" height="${n(pillowD)}" rx="2" fill="#EFEDE8" stroke="${LINE}" stroke-width="0.7"/>
        <rect x="${n(gap / 2)}" y="${n(-hd + gap)}" width="${n(pw)}" height="${n(pillowD)}" rx="2" fill="#EFEDE8" stroke="${LINE}" stroke-width="0.7"/>
        <line x1="${n(-hw)}" y1="${n(-hd + pillowD + gap * 2.4)}" x2="${n(hw)}" y2="${n(-hd + pillowD + gap * 2.4)}" stroke="${LINE}" stroke-width="0.7"/>`
    }
    case 'wardrobe': {
      // Carcass plus dashed leaf swings — the convention for a hinged unit in plan.
      const leaf = Math.min(w / 2, d * 1.5)
      return `${body()}
        <line x1="${n(-hw)}" y1="${n(hd)}" x2="${n(-hw)}" y2="${n(hd + leaf)}" stroke="${LINE}" stroke-width="0.6" stroke-dasharray="3 2"/>
        <path d="M ${n(-hw)} ${n(hd + leaf)} A ${n(leaf)} ${n(leaf)} 0 0 0 ${n(-hw + leaf)} ${n(hd)}" fill="none" stroke="${LINE}" stroke-width="0.5" stroke-dasharray="3 2"/>
        <line x1="${n(hw)}" y1="${n(hd)}" x2="${n(hw)}" y2="${n(hd + leaf)}" stroke="${LINE}" stroke-width="0.6" stroke-dasharray="3 2"/>
        <path d="M ${n(hw)} ${n(hd + leaf)} A ${n(leaf)} ${n(leaf)} 0 0 1 ${n(hw - leaf)} ${n(hd)}" fill="none" stroke="${LINE}" stroke-width="0.5" stroke-dasharray="3 2"/>`
    }
    case 'dining_table':
      return `${body()}<line x1="${n(-hw + 3)}" y1="0" x2="${n(hw - 3)}" y2="0" stroke="${LINE}" stroke-width="0.6"/>`
    case 'dining_chair':
      return `${body()}<rect x="${n(-hw)}" y="${n(-hd)}" width="${n(w)}" height="${n(Math.min(d * 0.24, 4))}" fill="#EFEDE8" stroke="${INK}" stroke-width="0.8"/>`
    case 'nightstand':
      return `${body()}<line x1="${n(-hw + 2)}" y1="${n(hd - 3)}" x2="${n(hw - 2)}" y2="${n(hd - 3)}" stroke="${LINE}" stroke-width="0.6"/>`
    case 'shelf':
      return `${body()}<line x1="${n(-hw)}" y1="${n(-hd + Math.min(d * 0.35, 4))}" x2="${n(hw)}" y2="${n(-hd + Math.min(d * 0.35, 4))}" stroke="${LINE}" stroke-width="0.6"/>`
    case 'rug':
      // Dashed, unfilled: a rug is a finish, not an obstruction — it must not read as solid.
      return `<rect x="${n(-hw)}" y="${n(-hd)}" width="${n(w)}" height="${n(d)}" fill="none" stroke="${MUTE}" stroke-width="0.8" stroke-dasharray="5 3"/>`
    case 'plant': {
      const r = Math.min(hw, hd)
      return `<circle r="${n(r)}" fill="#FFFFFF" stroke="${INK}" stroke-width="0.9"/>
        <circle r="${n(r * 0.42)}" fill="none" stroke="${LINE}" stroke-width="0.6"/>
        ${[0, 60, 120, 180, 240, 300].map((a) => {
          const rad = (a * Math.PI) / 180
          return `<line x1="${n(Math.cos(rad) * r * 0.42)}" y1="${n(Math.sin(rad) * r * 0.42)}" x2="${n(Math.cos(rad) * r)}" y2="${n(Math.sin(rad) * r)}" stroke="${LINE}" stroke-width="0.5"/>`
        }).join('')}`
    }
    case 'lamp': {
      const r = Math.min(hw, hd)
      return `<circle r="${n(r)}" fill="#FFFFFF" stroke="${INK}" stroke-width="0.9"/>
        <line x1="${n(-r * 0.7)}" y1="${n(-r * 0.7)}" x2="${n(r * 0.7)}" y2="${n(r * 0.7)}" stroke="${LINE}" stroke-width="0.6"/>
        <line x1="${n(r * 0.7)}" y1="${n(-r * 0.7)}" x2="${n(-r * 0.7)}" y2="${n(r * 0.7)}" stroke="${LINE}" stroke-width="0.6"/>`
    }
    case 'table':
    case 'box':
    default:
      return body()
  }
}

/** A tag bubble (F-01) with a leader-free centred set, drawn above the glyph. */
export function itemTag(tag: string, x: number, y: number): string {
  return `<g transform="translate(${n(x)} ${n(y)})">
    <circle r="7.5" fill="#FFFFFF" stroke="${INK}" stroke-width="0.8"/>
    <text y="2.8" text-anchor="middle" font-family="IBM Plex Mono, monospace" font-size="7" font-weight="600" fill="${INK}">${tag}</text>
  </g>`
}

/** Numbered keynote bubble — hexagonal, the convention that distinguishes a keynote from a
 *  detail or revision marker. */
export function keynote(num: number, x: number, y: number, color = INK): string {
  const r = 9
  const pts = Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 3) * i - Math.PI / 2
    return `${n(Math.cos(a) * r)},${n(Math.sin(a) * r)}`
  }).join(' ')
  return `<g transform="translate(${n(x)} ${n(y)})">
    <polygon points="${pts}" fill="#FFFFFF" stroke="${color}" stroke-width="1.1"/>
    <text y="3" text-anchor="middle" font-family="IBM Plex Mono, monospace" font-size="8.5" font-weight="600" fill="${color}">${num}</text>
  </g>`
}

/** MEP device symbols, drawn at fixed sheet size. `tag` prints beside the glyph when given
 *  (circuit designation, fixture type, pipe size). */
export function deviceSymbol(kind: AnnotationKind, x: number, y: number, tag?: string): string {
  const c = ANNOTATION_META[kind].color
  const label = tag
    ? `<text x="11" y="-7" font-family="IBM Plex Mono, monospace" font-size="7" font-weight="500" fill="${c}">${tag}</text>`
    : ''
  const g = (inner: string) => `<g transform="translate(${n(x)} ${n(y)})">${inner}${label}</g>`

  switch (kind) {
    case 'add_outlet':
      return g(`<path d="M -7 0 A 7 7 0 0 1 7 0 Z" fill="#fff" stroke="${c}" stroke-width="1.4"/>
        <line x1="-2.6" y1="0" x2="-2.6" y2="-4.4" stroke="${c}" stroke-width="1.4"/>
        <line x1="2.6" y1="0" x2="2.6" y2="-4.4" stroke="${c}" stroke-width="1.4"/>
        <line x1="-7" y1="0" x2="7" y2="0" stroke="${c}" stroke-width="1.4"/>`)
    case 'add_switch':
      return g(`<circle r="3" fill="#fff" stroke="${c}" stroke-width="1.4"/>
        <line x1="2" y1="-2" x2="7.5" y2="-6.5" stroke="${c}" stroke-width="1.4"/>`)
    case 'light_point':
      return g(`<circle r="6.5" fill="#fff" stroke="${c}" stroke-width="1.4"/>
        <line x1="-4.6" y1="-4.6" x2="4.6" y2="4.6" stroke="${c}" stroke-width="1.2"/>
        <line x1="4.6" y1="-4.6" x2="-4.6" y2="4.6" stroke="${c}" stroke-width="1.2"/>`)
    case 'ac_unit':
      return g(`<rect x="-12" y="-5" width="24" height="10" rx="1.5" fill="#fff" stroke="${c}" stroke-width="1.4"/>
        <line x1="-7" y1="-1.6" x2="7" y2="-1.6" stroke="${c}" stroke-width="1"/>
        <line x1="-7" y1="1.6" x2="7" y2="1.6" stroke="${c}" stroke-width="1"/>`)
    case 'plumbing_point':
      return g(`<circle r="6" fill="#fff" stroke="${c}" stroke-width="1.4"/>
        <text y="3.2" text-anchor="middle" font-family="IBM Plex Mono, monospace" font-size="8.5" font-weight="600" fill="${c}">W</text>`)
    case 'drainage_point':
      return g(`<circle r="6.5" fill="#fff" stroke="${c}" stroke-width="1.4"/>
        <circle r="2.6" fill="none" stroke="${c}" stroke-width="1.2"/>
        <line x1="-6.5" y1="0" x2="6.5" y2="0" stroke="${c}" stroke-width="0.7"/>
        <line x1="0" y1="-6.5" x2="0" y2="6.5" stroke="${c}" stroke-width="0.7"/>`)
    case 'remove_wall':
      return ''
  }
}
