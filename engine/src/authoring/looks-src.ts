/**
 * Look authoring source — the four launch looks from docs/archive/LOOKS.md as typed data.
 *
 * This file is the human-editable source of taste. `scripts/build-data.ts` expands it (plus real
 * SKUs bound from the price snapshots) into data/looks.json + data/catalog.json, which is what
 * the engine and app load. Edit here, run `npm run data`, commit both.
 *
 * Finish prices are SUPPLY prices per unit (EGP, 2026 estimates); labour is estimated
 * separately per trade in the bill. Where a finish is bound to a real SKU, the SKU's price wins.
 */
import type { Grade, MaterialSpec, Slot, Surface, Unit } from '../types'
import type { RecipeId } from '../recipes'
import type { Tags } from '../taste/vocabulary'

export interface FinishSpec {
  name: string
  description: string
  unit: Unit
  price: number
  material: MaterialSpec
  /** Bind to a real tile SKU from the Ceramica Cleopatra snapshot by title keywords. */
  bindTile?: string[]
  /** Authored taste tags that override what the build parses from the name and material. */
  tags?: Tags
}

export interface FurnitureStyle {
  /** Name stem used when no real SKU is bound, e.g. "Linen low sofa". */
  name: string
  recipe: RecipeId
  params: Record<string, number>
  /** Recipe slot → palette role or literal hex. */
  colors: Record<string, string>
  /** Title keywords that make an Ariika SKU a good match for this look. */
  keywords: string[]
}

export interface LookSrc {
  id: string
  name: string
  subtitle: string
  story: string
  audience: string
  palette: { role: string; name: string; hex: string }[]
  finishes: Record<Surface, Record<Grade, FinishSpec[]>>
  furniture: Record<Slot, FurnitureStyle[]>
  rules: string[]
  render_style: string
}

const mat = (color: string, texture: string | undefined, roughness: number, tile?: number, metalness = 0): MaterialSpec =>
  ({ color, ...(texture ? { texture } : {}), roughness, metalness, ...(tile ? { tile } : {}) })

const f = (name: string, description: string, unit: Unit, price: number, material: MaterialSpec, bindTile?: string[]): FinishSpec =>
  ({ name, description, unit, price, material, ...(bindTile ? { bindTile } : {}) })

// ─── Shared furniture archetypes (per-look colours and params layer on top) ─

type Styles = Record<Slot, FurnitureStyle[]>

function furniture(o: {
  sofa: [string, Record<string, number>][]
  keywords: string[]
  upholstery: string
  cushions: string
  wood: string
  metal: string
  stone: string
  accent: string
  textile: string
}): Styles {
  const k = o.keywords
  const legs = o.wood
  return {
    sofa: o.sofa.map(([name, params]) => ({ name, recipe: 'sofa', params: { width: 2.6, depth: 1.0, seats: 3, ...params }, colors: { upholstery: o.upholstery, cushions: o.cushions, legs }, keywords: k })),
    lounge_chair: [
      { name: 'Lounge chair', recipe: 'sofa', params: { width: 0.82, depth: 0.85, height: 0.74, seats: 1, arm: 0.12, round: 0.06 }, colors: { upholstery: o.accent, cushions: o.accent, legs }, keywords: k },
      { name: 'Low lounge chair', recipe: 'sofa', params: { width: 0.78, depth: 0.82, height: 0.68, seat: 0.38, seats: 1, arm: 0.1, round: 0.08 }, colors: { upholstery: o.textile, cushions: o.textile, legs }, keywords: k },
    ],
    armchair: [
      { name: 'Armchair', recipe: 'sofa', params: { width: 0.85, depth: 0.88, height: 0.8, seats: 1, arm: 0.14 }, colors: { upholstery: o.cushions, cushions: o.cushions, legs }, keywords: k },
      { name: 'Reading armchair', recipe: 'sofa', params: { width: 0.8, depth: 0.85, height: 0.95, seats: 1, arm: 0.12 }, colors: { upholstery: o.accent, cushions: o.accent, legs }, keywords: k },
    ],
    coffee_table: [
      { name: 'Round coffee table', recipe: 'round_table', params: { width: 1.0, depth: 1.0, height: 0.38, top: 0.06, column: 0.55 }, colors: { top: o.stone, base: o.stone }, keywords: k },
      { name: 'Coffee table', recipe: 'table', params: { width: 1.2, depth: 0.7, height: 0.4, top: 0.05, leg: 0.06 }, colors: { top: o.wood, base: o.wood }, keywords: k },
    ],
    side_table: [
      { name: 'Side table', recipe: 'round_table', params: { width: 0.5, depth: 0.5, height: 0.52, top: 0.03, column: 0.12 }, colors: { top: o.stone, base: o.metal }, keywords: k },
      { name: 'Block side table', recipe: 'table', params: { width: 0.45, depth: 0.45, height: 0.5, top: 0.04, leg: 0.04, inset: 0.03 }, colors: { top: o.wood, base: o.wood }, keywords: k },
    ],
    rug: [
      { name: 'Wool rug', recipe: 'rug', params: { width: 3.0, depth: 2.2, border: 0.08 }, colors: { border: o.cushions, field: o.textile }, keywords: k },
      { name: 'Bordered rug', recipe: 'rug', params: { width: 2.8, depth: 2.0, border: 0.18 }, colors: { border: o.accent, field: o.textile }, keywords: k },
    ],
    dining_table: [
      { name: 'Dining table for 8', recipe: 'table', params: { width: 2.4, depth: 1.05, height: 0.75, top: 0.05, leg: 0.08, inset: 0.12 }, colors: { top: o.wood, base: o.wood }, keywords: k },
      { name: 'Stone-top dining table', recipe: 'table', params: { width: 2.4, depth: 1.1, height: 0.75, top: 0.04, leg: 0.1, inset: 0.3 }, colors: { top: o.stone, base: o.metal }, keywords: k },
    ],
    dining_chair: [
      { name: 'Upholstered dining chair', recipe: 'chair', params: { width: 0.5, depth: 0.56, height: 0.9 }, colors: { upholstery: o.cushions, frame: o.wood }, keywords: k },
      { name: 'Dining chair', recipe: 'chair', params: { width: 0.48, depth: 0.54, height: 0.82 }, colors: { upholstery: o.accent, frame: o.wood }, keywords: k },
    ],
    sideboard: [
      { name: 'Sideboard', recipe: 'cabinet', params: { width: 2.0, depth: 0.45, height: 0.78, doors: 4 }, colors: { body: o.wood, fronts: o.wood, top: o.stone, plinth: o.metal }, keywords: k },
      { name: 'Low sideboard', recipe: 'cabinet', params: { width: 1.8, depth: 0.45, height: 0.7, doors: 3 }, colors: { body: o.wood, fronts: o.cushions, top: o.wood, plinth: o.wood }, keywords: k },
    ],
    pendant: [
      { name: 'Pendant', recipe: 'pendant', params: { width: 0.6, depth: 0.6, height: 0.9, shade: 0.28 }, colors: { shade: o.textile, cord: o.metal }, keywords: k },
      { name: 'Wide pendant', recipe: 'pendant', params: { width: 0.9, depth: 0.9, height: 0.8, shade: 0.18 }, colors: { shade: o.metal, cord: o.metal }, keywords: k },
    ],
    wall_art: [
      { name: 'Framed mirror', recipe: 'wall_panel', params: { width: 1.1, height: 1.5, frame: 0.03 }, colors: { frame: o.metal, panel: '#cfd6d8' }, keywords: k },
      { name: 'Large canvas', recipe: 'wall_panel', params: { width: 1.6, height: 1.1, frame: 0.02 }, colors: { frame: o.wood, panel: o.textile }, keywords: k },
    ],
    media_unit: [
      { name: 'Media unit', recipe: 'cabinet', params: { width: 2.2, depth: 0.42, height: 0.5, doors: 4, plinth: 0.1 }, colors: { body: o.wood, fronts: o.wood, top: o.wood, plinth: o.metal }, keywords: k },
      { name: 'Low media unit', recipe: 'cabinet', params: { width: 2.0, depth: 0.4, height: 0.45, doors: 3, plinth: 0.06 }, colors: { body: o.wood, fronts: o.cushions, top: o.wood, plinth: o.wood }, keywords: k },
    ],
    floor_lamp: [
      { name: 'Floor lamp', recipe: 'floor_lamp', params: { width: 0.45, depth: 0.45, height: 1.6 }, colors: { shade: o.textile, metal: o.metal }, keywords: k },
      { name: 'Arc floor lamp', recipe: 'floor_lamp', params: { width: 0.5, depth: 0.5, height: 1.75, shade: 0.25 }, colors: { shade: o.cushions, metal: o.metal }, keywords: k },
    ],
    bed: [
      { name: 'Upholstered bed', recipe: 'bed', params: { width: 1.9, depth: 2.2, height: 1.2 }, colors: { frame: o.cushions, headboard: o.cushions, linen: '#f1ece3', pillows: o.textile }, keywords: k },
      { name: 'Timber bed', recipe: 'bed', params: { width: 1.9, depth: 2.2, height: 1.0 }, colors: { frame: o.wood, headboard: o.wood, linen: '#f1ece3', pillows: o.accent }, keywords: k },
    ],
    nightstand: [
      { name: 'Nightstand', recipe: 'cabinet', params: { width: 0.5, depth: 0.4, height: 0.52, doors: 1, plinth: 0.1 }, colors: { body: o.wood, fronts: o.wood, top: o.wood, plinth: o.metal }, keywords: k },
      { name: 'Drawer nightstand', recipe: 'cabinet', params: { width: 0.55, depth: 0.42, height: 0.55, doors: 1, plinth: 0.05 }, colors: { body: o.wood, fronts: o.cushions, top: o.stone, plinth: o.wood }, keywords: k },
    ],
    wardrobe: [
      { name: 'Built-in wardrobe', recipe: 'cabinet', params: { width: 2.4, depth: 0.62, height: 2.5, doors: 4, plinth: 0.06, top: 0.02 }, colors: { body: o.cushions, fronts: o.cushions, top: o.cushions, plinth: o.cushions }, keywords: k },
      { name: 'Timber wardrobe', recipe: 'cabinet', params: { width: 2.4, depth: 0.62, height: 2.4, doors: 4, plinth: 0.06, top: 0.02 }, colors: { body: o.wood, fronts: o.wood, top: o.wood, plinth: o.wood }, keywords: k },
    ],
    dresser: [
      { name: 'Dresser', recipe: 'cabinet', params: { width: 1.4, depth: 0.48, height: 0.82, doors: 3 }, colors: { body: o.wood, fronts: o.wood, top: o.stone, plinth: o.metal }, keywords: k },
      { name: 'Low dresser', recipe: 'cabinet', params: { width: 1.2, depth: 0.45, height: 0.75, doors: 2 }, colors: { body: o.wood, fronts: o.cushions, top: o.wood, plinth: o.wood }, keywords: k },
    ],
    desk: [
      { name: 'Desk', recipe: 'table', params: { width: 1.2, depth: 0.6, height: 0.75, top: 0.035, leg: 0.04, inset: 0.04 }, colors: { top: o.wood, base: o.metal }, keywords: k },
      { name: 'Writing desk', recipe: 'table', params: { width: 1.1, depth: 0.55, height: 0.75, top: 0.03, leg: 0.035, inset: 0.05 }, colors: { top: o.wood, base: o.wood }, keywords: k },
    ],
    vanity: [
      { name: 'Wall-hung vanity', recipe: 'cabinet', params: { width: 0.9, depth: 0.48, height: 0.85, doors: 2, plinth: 0.3 }, colors: { body: o.wood, fronts: o.wood, top: o.stone, plinth: '#f1ece3' }, keywords: k },
      { name: 'Stone-top vanity', recipe: 'cabinet', params: { width: 1.0, depth: 0.5, height: 0.85, doors: 2, plinth: 0.28 }, colors: { body: o.cushions, fronts: o.cushions, top: o.stone, plinth: '#f1ece3' }, keywords: k },
    ],
    bath_mirror: [
      { name: 'Bathroom mirror', recipe: 'wall_panel', params: { width: 0.8, height: 0.9, frame: 0.02 }, colors: { frame: o.metal, panel: '#cfd6d8' }, keywords: k },
      { name: 'Arched mirror', recipe: 'wall_panel', params: { width: 0.7, height: 1.0, frame: 0.015 }, colors: { frame: o.wood, panel: '#cfd6d8' }, keywords: k },
    ],
    console: [
      { name: 'Entrance console', recipe: 'table', params: { width: 1.3, depth: 0.38, height: 0.82, top: 0.04, leg: 0.04, inset: 0.03 }, colors: { top: o.stone, base: o.metal }, keywords: k },
      { name: 'Timber console', recipe: 'table', params: { width: 1.2, depth: 0.36, height: 0.8, top: 0.035, leg: 0.045, inset: 0.04 }, colors: { top: o.wood, base: o.wood }, keywords: k },
    ],
  }
}

// ─── 1 · Sand & Linen ──────────────────────────────────────────────────────

const sandLinen: LookSrc = {
  id: 'sand-linen',
  name: 'Sand & Linen',
  subtitle: 'Warm modern',
  story: 'Calm, warm and effortless. Stone-coloured floors, soft limewash walls, pale oak, linen. The apartment that always looks clean.',
  audience: 'The default recommendation — for buyers who want calm and timeless.',
  palette: [
    { role: 'walls', name: 'Warm chalk', hex: '#EDE6DA' },
    { role: 'secondary', name: 'Sand', hex: '#D9CBB4' },
    { role: 'wood', name: 'Pale oak', hex: '#C9A97E' },
    { role: 'textile', name: 'Undyed linen', hex: '#E4DCCD' },
    { role: 'accent', name: 'Olive', hex: '#7A7A55' },
    { role: 'metal', name: 'Brushed brass', hex: '#B08D57' },
    { role: 'contrast', name: 'Soft charcoal', hex: '#3B3833' },
  ],
  finishes: {
    floor: {
      lux: [
        f('Travertine-look porcelain 60×120', 'Matte large-format porcelain, travertine look.', 'm2', 520, mat('#D9CBB4', 'travertine', 0.7, 1.2), ['beige', 'travertin', 'sand', 'cream']),
        f('Beige stone-look porcelain 60×120', 'Matte porcelain, warm beige limestone look.', 'm2', 480, mat('#D4C4A8', 'marble', 0.72, 1.2), ['beige', 'ivory', 'crema']),
      ],
      super_lux: [
        f('Imported travertine-look porcelain 120×120', 'Spanish/Italian large-format porcelain, honed travertine look.', 'm2', 2600, mat('#DCCDB5', 'travertine', 0.65, 1.2)),
        f('Imported limestone-look porcelain 120×120', 'Imported porcelain, soft limestone look, rectified.', 'm2', 2400, mat('#E2D6C2', 'marble', 0.62, 1.2)),
      ],
      ultra_super_lux: [
        f('Honed travertine', 'Natural honed travertine, filled, large format.', 'm2', 6800, mat('#D8C7AC', 'travertine', 0.6, 1.2)),
        f('Wide-plank engineered oak', 'Engineered oak, 22 cm planks, natural oil finish.', 'm2', 5200, mat('#C9A97E', 'laminate', 0.58, 2)),
      ],
    },
    bedroom_floor: {
      lux: [
        f('Oak-look porcelain plank', 'Porcelain plank, pale oak look.', 'm2', 460, mat('#CDB08A', 'laminate', 0.6, 2), ['oak', 'wood', 'natural']),
        f('Travertine-look porcelain 60×120', 'Same floor as the living areas.', 'm2', 520, mat('#D9CBB4', 'travertine', 0.7, 1.2), ['beige', 'sand']),
      ],
      super_lux: [
        f('Engineered oak, natural', 'Engineered oak, 18 cm planks, matte lacquer.', 'm2', 3200, mat('#C9A97E', 'laminate', 0.58, 2)),
        f('Oak herringbone, engineered', 'Engineered oak herringbone, natural oil.', 'm2', 3800, mat('#C4A27A', 'herringbone', 0.56, 1.1)),
      ],
      ultra_super_lux: [
        f('Wide-plank engineered oak', 'Engineered oak, 22 cm planks, hardwax oil.', 'm2', 5200, mat('#C9A97E', 'laminate', 0.58, 2)),
        f('Solid oak herringbone', 'Solid oak herringbone, hand-finished.', 'm2', 6400, mat('#C2A078', 'herringbone', 0.55, 1.1)),
      ],
    },
    walls: {
      lux: [
        f('Silk emulsion, warm chalk', 'Premium silk emulsion, two coats over putty.', 'm2', 95, mat('#EDE6DA', 'plaster', 0.9)),
        f('Silk emulsion, sand', 'Premium silk emulsion in a soft sand tone.', 'm2', 95, mat('#E4D9C6', 'plaster', 0.9)),
      ],
      super_lux: [
        f('Emulsion + limewash feature wall', 'Silk emulsion throughout, limewash-effect feature wall in reception.', 'm2', 190, mat('#EAE1D2', 'plastered-wall', 0.9, 2.4)),
        f('Limewash-effect paint', 'Limewash-effect decorative paint throughout.', 'm2', 240, mat('#E6DCCB', 'plastered-wall', 0.92, 2.4)),
      ],
      ultra_super_lux: [
        f('Mineral limewash', 'Hand-applied mineral limewash throughout.', 'm2', 420, mat('#E8DECE', 'plastered-wall', 0.93, 2.4)),
        f('Mineral plaster, polished', 'Hand-troweled mineral plaster, soft sheen.', 'm2', 650, mat('#E3D8C5', 'beige-wall', 0.8, 2.4)),
      ],
    },
    ceiling: {
      lux: [
        f('Gypsum, shadow-gap cove', 'Gypsum board ceiling with shadow-gap cove, 3000 K LED.', 'm2', 700, mat('#F3EFE7', 'plaster', 0.95)),
        f('Gypsum, single cove', 'Flat gypsum ceiling with one perimeter cove.', 'm2', 620, mat('#F4F0E8', 'plaster', 0.95)),
      ],
      super_lux: [
        f('Gypsum, linear coves + spots', 'Recessed linear coves and trimless spots, 2700 K.', 'm2', 1050, mat('#F3EFE7', 'plaster', 0.95)),
        f('Gypsum, floating ceiling', 'Floating gypsum panel with perimeter glow.', 'm2', 1150, mat('#F2EDE4', 'plaster', 0.95)),
      ],
      ultra_super_lux: [
        f('Trimless linear light, dimmable scenes', 'Trimless linear lighting with dimmable scenes.', 'm2', 1650, mat('#F3EFE7', 'plaster', 0.95)),
        f('Plaster ceiling, concealed lighting', 'Seamless plaster ceiling, concealed indirect light.', 'm2', 1800, mat('#F1ECE2', 'plaster', 0.95)),
      ],
    },
    bath_walls: {
      lux: [
        f('Stone-look porcelain 60×120', 'Matte stone-look porcelain, full height.', 'm2', 540, mat('#DDD0BC', 'marble', 0.6, 1.2), ['beige', 'stone', 'ivory']),
        f('Sand ceramic 30×90', 'Rectified ceramic wall tile, sand.', 'm2', 420, mat('#E0D3BF', undefined, 0.5, 0.9), ['sand', 'beige']),
      ],
      super_lux: [
        f('Imported large-format porcelain', 'Full-height imported stone-look porcelain.', 'm2', 2400, mat('#DCCDB5', 'marble', 0.55, 1.2)),
        f('Imported travertine-look slabs', 'Imported porcelain slabs, travertine look.', 'm2', 2900, mat('#D8C7AC', 'travertine', 0.55, 1.2)),
      ],
      ultra_super_lux: [
        f('Honed stone, full height', 'Natural honed stone, full height, niche lighting.', 'm2', 7200, mat('#D9C9B0', undefined, 0.5, 1.4)),
        f('Honed travertine, book-matched', 'Book-matched honed travertine.', 'm2', 8200, mat('#D6C4A8', 'travertine', 0.5, 1.4)),
      ],
    },
    bath_floor: {
      lux: [
        f('Stone-look porcelain 60×60', 'Anti-slip matte porcelain.', 'm2', 480, mat('#CFC0A6', 'marble', 0.75, 0.6), ['beige', 'stone']),
        f('Sand porcelain 60×60', 'Anti-slip porcelain, sand.', 'm2', 440, mat('#D2C4AC', 'marble', 0.75, 0.6), ['sand', 'beige']),
      ],
      super_lux: [
        f('Imported stone-look porcelain', 'Imported anti-slip porcelain, stone look.', 'm2', 2200, mat('#CFC0A6', 'marble', 0.72, 0.6)),
        f('Imported travertine-look porcelain', 'Imported anti-slip porcelain, travertine look.', 'm2', 2300, mat('#D6C6AC', 'travertine', 0.72, 1.2)),
      ],
      ultra_super_lux: [
        f('Honed stone floor', 'Natural honed stone, anti-slip finish.', 'm2', 6800, mat('#CDBDA2', undefined, 0.6, 1.4)),
        f('Honed travertine floor', 'Filled honed travertine.', 'm2', 6600, mat('#D2C1A5', 'travertine', 0.6, 1.2)),
      ],
    },
    bath_fittings: {
      lux: [
        f('Local sanitaryware set, brushed nickel', 'Wall-hung WC, basin mixer, shower set — quality local brand.', 'set', 22000, mat('#B9B6B0', undefined, 0.35, undefined, 0.8)),
        f('Local sanitaryware set, matte white', 'Wall-hung WC, basin mixer, shower set in matte finish.', 'set', 24000, mat('#E8E6E1', undefined, 0.5)),
      ],
      super_lux: [
        f('Grohe fittings set, brushed', 'Grohe mixers and shower system, wall-hung WC.', 'set', 52000, mat('#B9B6B0', undefined, 0.3, undefined, 0.85)),
        f('Hansgrohe fittings set', 'Hansgrohe mixers and rain shower, wall-hung WC.', 'set', 56000, mat('#C8C8C4', undefined, 0.3, undefined, 0.85)),
      ],
      ultra_super_lux: [
        f('Designer fittings set, brushed brass', 'Designer-range brushed brass fittings, concealed cisterns.', 'set', 125000, mat('#B08D57', undefined, 0.3, undefined, 0.9)),
        f('Designer fittings set, brushed nickel', 'Designer-range brushed nickel fittings.', 'set', 115000, mat('#B9B6B0', undefined, 0.3, undefined, 0.9)),
      ],
    },
    kitchen_fronts: {
      lux: [
        f('Oak-look + white lacquer fronts', 'Oak-look laminate lowers, white lacquer uppers.', 'lm', 11000, mat('#CDB08A', 'laminate', 0.55, 2)),
        f('Warm white lacquer fronts', 'Matte lacquer, handle-less.', 'lm', 11500, mat('#EFE9DF', undefined, 0.5)),
      ],
      super_lux: [
        f('Matte lacquer + oak veneer', 'Matte lacquer with oak veneer tall units.', 'lm', 18000, mat('#E6DCCB', undefined, 0.5)),
        f('Oak veneer fronts', 'Natural oak veneer, integrated pulls.', 'lm', 19500, mat('#C9A97E', 'laminate', 0.55, 2)),
      ],
      ultra_super_lux: [
        f('Italian kitchen system, oak + lacquer', 'Italian kitchen system, oak and matte lacquer.', 'lm', 38000, mat('#C9A97E', 'laminate', 0.5, 2)),
        f('Italian kitchen system, sand lacquer', 'Italian kitchen system, sand matte lacquer.', 'lm', 36000, mat('#D9CBB4', undefined, 0.5)),
      ],
    },
    kitchen_counter: {
      lux: [
        f('Quartz counter, warm white', 'Quartz worktop, 2 cm.', 'lm', 7000, mat('#EEE8DE', undefined, 0.35, 1.4)),
        f('Quartz counter, sand', 'Quartz worktop, sand tone.', 'lm', 7000, mat('#DDD2C0', 'granite', 0.35, 1.2)),
      ],
      super_lux: [
        f('Quartz counter, soft vein', 'Premium quartz with a soft vein, mitred edge.', 'lm', 10500, mat('#EDE8E0', undefined, 0.35, 1.4)),
        f('Sintered stone counter', 'Sintered stone, travertine look.', 'lm', 12500, mat('#DCCDB5', undefined, 0.35, 1.4)),
      ],
      ultra_super_lux: [
        f('Sintered stone, full-height splash', 'Sintered stone worktop and full-height splash.', 'lm', 19000, mat('#E6DDCE', undefined, 0.35, 1.4)),
        f('Honed travertine counter', 'Natural honed travertine, sealed.', 'lm', 21000, mat('#D8C7AC', 'travertine', 0.4, 1.4)),
      ],
    },
    kitchen_backsplash: {
      lux: [
        f('Matte ceramic splash', 'Matte ceramic, stacked.', 'm2', 520, mat('#E7DDCD', undefined, 0.5, 0.6), ['white', 'ivory']),
        f('Sand ceramic splash', 'Glazed ceramic, sand.', 'm2', 560, mat('#DCCFBA', undefined, 0.45, 0.6), ['sand', 'beige']),
      ],
      super_lux: [
        f('Handmade-look glazed tile', 'Imported glazed tile, handmade look.', 'm2', 1900, mat('#E3D8C6', undefined, 0.35, 0.6)),
        f('Matching counter splash', 'Upstand in the counter material.', 'm2', 2400, mat('#EDE8E0', undefined, 0.35, 1.4)),
      ],
      ultra_super_lux: [
        f('Full-height sintered splash', 'Full-height sintered stone.', 'm2', 4800, mat('#E6DDCE', undefined, 0.35, 1.4)),
        f('Honed stone splash', 'Natural honed stone.', 'm2', 5200, mat('#D8C7AC', undefined, 0.4, 1.4)),
      ],
    },
    doors: {
      lux: [
        f('Oak-veneer flush door', 'Oak veneer flush door, minimal handle.', 'door', 11000, mat('#C9A97E', 'laminate', 0.55, 2)),
        f('Painted flush door', 'Lacquered flush door in wall colour.', 'door', 10000, mat('#EDE6DA', undefined, 0.6)),
      ],
      super_lux: [
        f('Floor-to-ceiling flush door', 'Full-height oak veneer door.', 'door', 18000, mat('#C9A97E', 'laminate', 0.55, 2)),
        f('Full-height lacquered door', 'Full-height matte lacquer door.', 'door', 17000, mat('#E8DFD1', undefined, 0.6)),
      ],
      ultra_super_lux: [
        f('Concealed-frame flush door', 'Concealed-frame, flush-to-wall door, oak.', 'door', 34000, mat('#C9A97E', 'laminate', 0.55, 2)),
        f('Concealed-frame painted door', 'Concealed-frame door painted into the wall.', 'door', 31000, mat('#EDE6DA', undefined, 0.6)),
      ],
    },
  },
  furniture: furniture({
    sofa: [['Low linen sofa', { height: 0.72, seat: 0.4, arm: 0.2, round: 0.07 }], ['Deep modular sofa', { width: 2.8, depth: 1.05, height: 0.74, arm: 0.14, round: 0.09 }]],
    keywords: ['linen', 'oak', 'natural', 'cream', 'sand', 'beige', 'soft', 'cloud', 'wave', 'cotton', 'nest', 'haven'],
    upholstery: '#E4DCCD', cushions: '#D9CBB4', wood: '#C9A97E', metal: '#B08D57', stone: '#D8C9B1', accent: '#7A7A55', textile: '#EAE3D6',
  }),
  rules: ['One accent colour per room (olive or charcoal).', 'No chrome, no high gloss.', 'Lighting at or below 3000 K.'],
  render_style: 'Soft late-morning daylight through sheer curtains, warm neutral grade, editorial calm, uncluttered.',
}

// ─── 2 · Quiet Luxury ──────────────────────────────────────────────────────

const quietLuxury: LookSrc = {
  id: 'quiet-luxury',
  name: 'Quiet Luxury',
  subtitle: 'Modern luxe',
  story: 'Understated wealth. Dramatic-veined stone, dark walnut, bouclé, bronze, and one deep colour drenching a room. Nothing shouts; everything is expensive.',
  audience: 'For buyers who find neo-classic too ornate and warm modern too plain.',
  palette: [
    { role: 'walls', name: 'Warm greige', hex: '#D8CFC3' },
    { role: 'deep', name: 'Chocolate', hex: '#4A3428' },
    { role: 'stone', name: 'Veined marble', hex: '#E7E2DA' },
    { role: 'wood', name: 'Dark walnut', hex: '#4E3829' },
    { role: 'textile', name: 'Bouclé ivory', hex: '#EEE8DD' },
    { role: 'metal', name: 'Bronze', hex: '#8A6A45' },
    { role: 'accent', name: 'Forest', hex: '#2F3D33' },
  ],
  finishes: {
    floor: {
      lux: [
        f('Veined marble-look porcelain 60×120', 'Polished porcelain, dramatic vein.', 'm2', 560, mat('#E7E2DA', undefined, 0.3, 1.4), ['onix', 'marble', 'calacatta', 'statuario', 'carrara']),
        f('Warm grey stone-look porcelain 60×120', 'Honed porcelain, warm grey stone.', 'm2', 520, mat('#CFC6BA', 'marble', 0.55, 1.2), ['grey', 'greige', 'stone']),
      ],
      super_lux: [
        f('Imported honed stone-look porcelain', 'Imported honed porcelain, grey-brown stone.', 'm2', 2800, mat('#CFC4B6', 'marble', 0.5, 1.2)),
        f('Book-matched porcelain slabs 120×240', 'Imported porcelain slabs, book-matched veining.', 'm2', 3400, mat('#E9E4DC', undefined, 0.28, 1.4)),
        f('Engineered oak herringbone', 'Engineered oak herringbone parquet, matt lacquer.', 'm2', 3900, mat('#B99A70', 'herringbone', 0.55, 1.2), ['oak', 'herringbone', 'parquet', 'wood']),
      ],
      ultra_super_lux: [
        f('Natural marble, reception', 'Natural veined marble, polished, in reception.', 'm2', 8500, mat('#E8E3DB', undefined, 0.25, 1.4)),
        f('Natural travertine, dark', 'Natural walnut-tone travertine, honed.', 'm2', 7400, mat('#B8A58D', 'travertine', 0.5, 1.2)),
        f('Solid oak herringbone', 'Solid oak herringbone parquet, hand-oiled.', 'm2', 7200, mat('#B08F66', 'herringbone', 0.55, 1.2), ['oak', 'herringbone', 'parquet', 'wood']),
      ],
    },
    bedroom_floor: {
      lux: [
        f('Walnut-look porcelain plank', 'Porcelain plank, dark walnut look.', 'm2', 480, mat('#6B5140', 'dark-wood', 0.55, 2), ['walnut', 'wood', 'dark']),
        f('Warm grey stone-look porcelain', 'Honed porcelain, warm grey.', 'm2', 520, mat('#CFC6BA', 'marble', 0.55, 1.2), ['grey']),
      ],
      super_lux: [
        f('Engineered walnut', 'Engineered walnut, matte oil.', 'm2', 4200, mat('#5A4133', 'dark-wood', 0.5, 2)),
        f('Smoked oak herringbone', 'Engineered smoked oak herringbone.', 'm2', 4400, mat('#6E5644', 'herringbone', 0.5, 1.1)),
      ],
      ultra_super_lux: [
        f('Solid walnut, wide plank', 'Solid American walnut, wide planks.', 'm2', 7800, mat('#4E3829', 'dark-wood', 0.48, 2)),
        f('Walnut chevron', 'Engineered walnut chevron, hand-finished.', 'm2', 8200, mat('#553D2E', 'herringbone', 0.48, 1.1)),
      ],
    },
    walls: {
      lux: [
        f('Matte emulsion, warm greige', 'Premium matte emulsion, greige.', 'm2', 100, mat('#D8CFC3', 'plaster', 0.92)),
        f('Matte emulsion + deep-tone den', 'Greige throughout, one room drenched in chocolate.', 'm2', 115, mat('#CFC4B6', 'plaster', 0.92)),
      ],
      super_lux: [
        f('Fluted walnut feature wall + greige', 'Greige matte walls with a fluted walnut feature wall.', 'm2', 520, mat('#D3C9BC', 'plaster', 0.92)),
        f('Venetian-effect plaster', 'Soft-sheen Venetian-effect plaster.', 'm2', 480, mat('#D6CCBF', 'beige-wall', 0.7, 2.4)),
      ],
      ultra_super_lux: [
        f('Stone-clad feature wall + plaster', 'Veined stone feature wall, polished plaster elsewhere.', 'm2', 1400, mat('#D8CFC3', 'beige-wall', 0.7, 2.4)),
        f('Colour-drenched lacquer + panelling', 'Deep-tone lacquered panelling in the den, plaster elsewhere.', 'm2', 1250, mat('#CDC2B3', 'beige-wall', 0.75, 2.4)),
      ],
    },
    ceiling: {
      lux: [
        f('Gypsum cove, 2700 K', 'Gypsum ceiling with warm cove light.', 'm2', 720, mat('#EFEAE2', 'plaster', 0.95)),
        f('Gypsum, recessed track', 'Gypsum with recessed bronze track.', 'm2', 780, mat('#EDE8E0', 'plaster', 0.95)),
      ],
      super_lux: [
        f('Stepped gypsum, linear light', 'Stepped gypsum ceiling with linear light.', 'm2', 1100, mat('#EDE7DE', 'plaster', 0.95)),
        f('Gypsum with walnut slat band', 'Gypsum ceiling with a walnut slat band over dining.', 'm2', 1350, mat('#EAE4DA', 'plaster', 0.95)),
      ],
      ultra_super_lux: [
        f('Layered lighting scenes, smart control', 'Layered coves, spots and scenes on smart control.', 'm2', 1900, mat('#EDE7DE', 'plaster', 0.95)),
        f('Plaster ceiling, walnut coffers', 'Shallow walnut-lined coffers over reception.', 'm2', 2200, mat('#E9E2D7', 'plaster', 0.95)),
      ],
    },
    bath_walls: {
      lux: [
        f('Veined porcelain 60×120', 'Polished veined porcelain.', 'm2', 560, mat('#E7E2DA', undefined, 0.3, 1.4), ['onix', 'marble', 'calacatta']),
        f('Dark stone-look porcelain', 'Honed porcelain, dark stone.', 'm2', 540, mat('#6F665C', 'granite', 0.5, 1.2), ['dark', 'grey', 'anthracite', 'antracite']),
      ],
      super_lux: [
        f('Book-matched porcelain slabs', 'Imported book-matched porcelain slabs.', 'm2', 3400, mat('#E9E4DC', undefined, 0.28, 1.4)),
        f('Imported dark veined porcelain', 'Imported porcelain, dark stone with vein.', 'm2', 3100, mat('#5E554C', 'granite', 0.4, 1.2)),
      ],
      ultra_super_lux: [
        f('Natural marble, book-matched', 'Natural veined marble, book-matched.', 'm2', 9500, mat('#E8E3DB', undefined, 0.25, 1.4)),
        f('Natural dark marble', 'Natural dark marble with bronze vein.', 'm2', 9800, mat('#4F4640', undefined, 0.25, 1.4)),
      ],
    },
    bath_floor: {
      lux: [
        f('Dark stone-look porcelain 60×60', 'Anti-slip porcelain, dark stone.', 'm2', 520, mat('#6F665C', 'granite', 0.7, 1.2), ['dark', 'anthracite', 'antracite', 'grey']),
        f('Veined porcelain 60×60', 'Anti-slip veined porcelain.', 'm2', 520, mat('#E2DCD2', undefined, 0.6, 1.4), ['marble', 'onix']),
      ],
      super_lux: [
        f('Imported dark porcelain', 'Imported anti-slip porcelain, dark stone.', 'm2', 2600, mat('#5E554C', 'granite', 0.65, 1.2)),
        f('Imported veined porcelain', 'Imported anti-slip veined porcelain.', 'm2', 2700, mat('#E4DED4', undefined, 0.6, 1.4)),
      ],
      ultra_super_lux: [
        f('Natural dark marble floor', 'Honed natural dark marble.', 'm2', 8800, mat('#4F4640', undefined, 0.5, 1.4)),
        f('Natural veined marble floor', 'Honed natural veined marble.', 'm2', 8600, mat('#E4DED4', undefined, 0.5, 1.4)),
      ],
    },
    bath_fittings: {
      lux: [
        f('Local sanitaryware, bronze finish', 'Wall-hung WC and bronze-finish mixers.', 'set', 26000, mat('#8A6A45', undefined, 0.35, undefined, 0.85)),
        f('Local sanitaryware, gunmetal', 'Wall-hung WC and gunmetal mixers.', 'set', 25000, mat('#5A5A58', undefined, 0.35, undefined, 0.85)),
      ],
      super_lux: [
        f('Grohe set, warm sunset', 'Grohe mixers in warm bronze tone, rain shower.', 'set', 62000, mat('#8A6A45', undefined, 0.3, undefined, 0.9)),
        f('Hansgrohe set, brushed black chrome', 'Hansgrohe mixers, brushed black chrome.', 'set', 60000, mat('#3A3A38', undefined, 0.3, undefined, 0.9)),
      ],
      ultra_super_lux: [
        f('Designer set, brushed bronze', 'Designer-range brushed bronze, stone vanity.', 'set', 140000, mat('#8A6A45', undefined, 0.3, undefined, 0.9)),
        f('Designer set, dark bronze', 'Designer-range dark bronze fittings.', 'set', 135000, mat('#5B4630', undefined, 0.3, undefined, 0.9)),
      ],
    },
    kitchen_fronts: {
      lux: [
        f('Dark wood-look + greige lacquer', 'Walnut-look laminate with greige lacquer uppers.', 'lm', 12000, mat('#5A4133', 'dark-wood', 0.5, 2)),
        f('Greige lacquer fronts', 'Matte greige lacquer, handle-less.', 'lm', 12000, mat('#CFC4B6', undefined, 0.5)),
      ],
      super_lux: [
        f('Walnut veneer fronts', 'Walnut veneer, integrated bronze pulls.', 'lm', 21000, mat('#5A4133', 'dark-wood', 0.5, 2)),
        f('Fluted walnut + lacquer', 'Fluted walnut island fronts, lacquer run.', 'lm', 23000, mat('#4E3829', 'dark-wood', 0.5, 2)),
      ],
      ultra_super_lux: [
        f('Italian system, walnut + stone', 'Italian kitchen system, walnut and stone.', 'lm', 42000, mat('#4E3829', 'dark-wood', 0.5, 2)),
        f('Italian system, deep lacquer', 'Italian kitchen system, deep chocolate lacquer.', 'lm', 40000, mat('#4A3428', undefined, 0.45)),
      ],
    },
    kitchen_counter: {
      lux: [
        f('Marble-look quartz', 'Quartz worktop, marble look.', 'lm', 7500, mat('#ECE7DF', undefined, 0.3, 1.4)),
        f('Dark quartz', 'Quartz worktop, dark stone.', 'lm', 7500, mat('#4F4640', 'granite', 0.3, 1.2)),
      ],
      super_lux: [
        f('Marble-look sintered stone', 'Sintered stone, dramatic vein.', 'lm', 13000, mat('#E9E4DC', undefined, 0.28, 1.4)),
        f('Dark sintered stone', 'Sintered stone, dark with bronze vein.', 'lm', 13500, mat('#4F4640', undefined, 0.3, 1.4)),
      ],
      ultra_super_lux: [
        f('Natural stone island', 'Natural veined marble, waterfall island.', 'lm', 26000, mat('#E8E3DB', undefined, 0.25, 1.4)),
        f('Natural dark marble', 'Natural dark marble, leathered.', 'lm', 25000, mat('#4F4640', undefined, 0.35, 1.4)),
      ],
    },
    kitchen_backsplash: {
      lux: [
        f('Veined porcelain splash', 'Polished veined porcelain.', 'm2', 600, mat('#E7E2DA', undefined, 0.3, 1.4), ['marble', 'onix']),
        f('Dark porcelain splash', 'Honed dark porcelain.', 'm2', 580, mat('#5E554C', 'granite', 0.5, 1.2), ['dark', 'anthracite', 'antracite']),
      ],
      super_lux: [
        f('Book-matched sintered splash', 'Sintered stone splash, book-matched.', 'm2', 3200, mat('#E9E4DC', undefined, 0.28, 1.4)),
        f('Bronze-mirror splash', 'Bronze-tinted mirror splash.', 'm2', 2600, mat('#8A6A45', undefined, 0.15, undefined, 0.7)),
      ],
      ultra_super_lux: [
        f('Natural marble slab splash', 'Full-height natural marble.', 'm2', 9000, mat('#E8E3DB', undefined, 0.25, 1.4)),
        f('Natural dark marble splash', 'Full-height natural dark marble.', 'm2', 9200, mat('#4F4640', undefined, 0.25, 1.4)),
      ],
    },
    doors: {
      lux: [
        f('Walnut-veneer flush door', 'Walnut veneer flush door.', 'door', 12500, mat('#5A4133', 'dark-wood', 0.5, 2)),
        f('Greige lacquer door', 'Lacquered flush door, greige.', 'door', 11000, mat('#CFC4B6', undefined, 0.6)),
      ],
      super_lux: [
        f('Full-height walnut door, bronze pull', 'Full-height walnut veneer, bronze pulls.', 'door', 21000, mat('#4E3829', 'dark-wood', 0.5, 2)),
        f('Full-height lacquer door', 'Full-height greige lacquer.', 'door', 18500, mat('#CFC4B6', undefined, 0.6)),
      ],
      ultra_super_lux: [
        f('Walnut pivot door to reception', 'Walnut pivot door to reception, concealed frames elsewhere.', 'door', 42000, mat('#4E3829', 'dark-wood', 0.5, 2)),
        f('Concealed-frame walnut doors', 'Flush concealed-frame walnut doors.', 'door', 36000, mat('#4E3829', 'dark-wood', 0.5, 2)),
      ],
    },
  },
  furniture: furniture({
    sofa: [['Curved bouclé sofa', { width: 2.7, depth: 1.05, height: 0.72, arm: 0.26, round: 0.12, seats: 2 }], ['Low leather sofa', { width: 2.6, height: 0.7, seat: 0.4, arm: 0.2, round: 0.05 }]],
    keywords: ['marble', 'walnut', 'boucle', 'bouclé', 'curve', 'curva', 'fluted', 'leather', 'travertine', 'stone', 'bronze', 'sculpt', 'velvet', 'nox', 'otto'],
    upholstery: '#EEE8DD', cushions: '#E4DCD0', wood: '#4E3829', metal: '#8A6A45', stone: '#E7E2DA', accent: '#4A3428', textile: '#D8CFC3',
  }),
  rules: ['At most one deep-tone drenched room.', 'Bronze only — no gold, no chrome.', 'Stone is the hero: one statement stone per room.'],
  render_style: 'Early evening, layered warm interior light, stone reflections, boutique-hotel mood.',
}

// ─── 3 · Neo-Classic ───────────────────────────────────────────────────────

const neoClassic: LookSrc = {
  id: 'neo-classic',
  name: 'Neo-Classic',
  subtitle: 'Classic, made current',
  story: 'Classic elegance, made current. Tonal wall mouldings, marble, restrained gold or navy accents, symmetry. Grand for guests, livable for family.',
  audience: 'For buyers who want a formal, timeless reception.',
  palette: [
    { role: 'walls', name: 'Warm ivory', hex: '#F1ECE3' },
    { role: 'secondary', name: 'Soft grey-beige', hex: '#CFC6B8' },
    { role: 'stone', name: 'Calacatta-look white', hex: '#EFEDE8' },
    { role: 'accent', name: 'Navy', hex: '#243247' },
    { role: 'metal', name: 'Satin gold', hex: '#B38E4F' },
    { role: 'wood', name: 'Walnut', hex: '#5A4133' },
  ],
  finishes: {
    floor: {
      lux: [
        f('Polished calacatta-look porcelain 60×120', 'Polished porcelain, calacatta look.', 'm2', 580, mat('#EFEDE8', undefined, 0.25, 1.4), ['calacatta', 'statuario', 'carrara', 'marble', 'onix', 'white']),
        f('Polished ivory marble-look porcelain', 'Polished porcelain, ivory marble.', 'm2', 540, mat('#EDE6D8', undefined, 0.25, 1.4), ['ivory', 'crema', 'marfil']),
      ],
      super_lux: [
        f('Book-matched porcelain with border', 'Imported book-matched slabs with a border in reception.', 'm2', 3600, mat('#EFEDE8', undefined, 0.22, 1.4)),
        f('Imported polished calacatta porcelain', 'Imported polished large-format calacatta.', 'm2', 3100, mat('#F0EDE7', undefined, 0.22, 1.4)),
        f('Oak herringbone parquet', 'Engineered oak herringbone with a border, satin finish.', 'm2', 4200, mat('#B8976B', 'herringbone', 0.5, 1.2), ['oak', 'herringbone', 'parquet', 'chevron', 'wood']),
      ],
      ultra_super_lux: [
        f('Natural marble with inlay', 'Natural calacatta marble with inlay in reception.', 'm2', 9800, mat('#EEEBE5', undefined, 0.2, 1.4)),
        f('Natural crema marble', 'Natural crema marble, polished.', 'm2', 8200, mat('#E6DCC8', undefined, 0.22, 1.4)),
        f('Solid oak herringbone with border', 'Solid oak herringbone parquet with a walnut border, hand-finished.', 'm2', 7800, mat('#B08F66', 'herringbone', 0.5, 1.2), ['oak', 'herringbone', 'parquet', 'chevron', 'wood']),
      ],
    },
    bedroom_floor: {
      lux: [
        f('Herringbone-look porcelain', 'Porcelain plank laid herringbone, warm oak.', 'm2', 520, mat('#B58C62', 'herringbone', 0.55, 1.1), ['wood', 'oak', 'parquet']),
        f('Ivory marble-look porcelain', 'Same polished floor as reception.', 'm2', 540, mat('#EDE6D8', undefined, 0.25, 1.4), ['ivory', 'crema']),
      ],
      super_lux: [
        f('Oak herringbone parquet', 'Engineered oak herringbone, satin.', 'm2', 3900, mat('#B58C62', 'herringbone', 0.5, 1.1)),
        f('Walnut herringbone parquet', 'Engineered walnut herringbone.', 'm2', 4400, mat('#6B4A35', 'herringbone', 0.5, 1.1)),
      ],
      ultra_super_lux: [
        f('Solid oak Versailles parquet', 'Solid oak Versailles panels.', 'm2', 9200, mat('#B58C62', 'herringbone', 0.5, 1.1)),
        f('Solid walnut chevron', 'Solid walnut chevron, hand-finished.', 'm2', 8600, mat('#5A4133', 'herringbone', 0.5, 1.1)),
      ],
    },
    walls: {
      lux: [
        f('PU moulding frames + cornice', 'Tonal moulding frames and cornice, painted the wall colour.', 'm2', 220, mat('#F1ECE3', 'plaster', 0.85)),
        f('Silk emulsion + cornice', 'Silk emulsion with a classic cornice.', 'm2', 150, mat('#EFE9DF', 'plaster', 0.85)),
      ],
      super_lux: [
        f('Full moulding scheme, silk finish', 'Full wall-panel moulding scheme, silk finish.', 'm2', 380, mat('#F1ECE3', 'plaster', 0.8)),
        f('Moulding scheme + fabric panels', 'Mouldings with upholstered wall panels in the master.', 'm2', 460, mat('#ECE5D9', 'plaster', 0.85)),
      ],
      ultra_super_lux: [
        f('Panelled walls + stone feature wall', 'Full panelling, deep cornice, veined-stone feature wall.', 'm2', 1100, mat('#F1ECE3', 'beige-wall', 0.75, 2.4)),
        f('Boiserie panelling', 'Hand-finished timber boiserie, painted tonal.', 'm2', 1350, mat('#EEE8DC', 'beige-wall', 0.75, 2.4)),
      ],
    },
    ceiling: {
      lux: [
        f('Classic cornice + cove', 'Gypsum with classic cornice and cove light.', 'm2', 760, mat('#F4F0E8', 'plaster', 0.95)),
        f('Gypsum, stepped cornice', 'Stepped gypsum with profiled cornice.', 'm2', 820, mat('#F4F0E8', 'plaster', 0.95)),
      ],
      super_lux: [
        f('Stepped gypsum, cove + spots', 'Stepped gypsum ceiling with cove and spots.', 'm2', 1150, mat('#F3EFE7', 'plaster', 0.95)),
        f('Ceiling rose + cove', 'Gypsum with ceiling rose over the chandelier.', 'm2', 1200, mat('#F3EFE7', 'plaster', 0.95)),
      ],
      ultra_super_lux: [
        f('Coffered gypsum ceiling', 'Coffered gypsum with cove and statement chandelier point.', 'm2', 2100, mat('#F2EEE5', 'plaster', 0.95)),
        f('Coffered ceiling, gilded detail', 'Coffered ceiling with satin gold detail.', 'm2', 2400, mat('#F1ECE2', 'plaster', 0.95)),
      ],
    },
    bath_walls: {
      lux: [
        f('Marble-look porcelain', 'Polished marble-look porcelain.', 'm2', 560, mat('#EFEDE8', undefined, 0.25, 1.4), ['calacatta', 'marble', 'onix', 'statuario']),
        f('Ivory marble-look ceramic', 'Glazed ceramic, ivory marble.', 'm2', 460, mat('#EDE6D8', undefined, 0.3, 1.4), ['ivory', 'crema']),
      ],
      super_lux: [
        f('Book-matched porcelain', 'Imported book-matched porcelain slabs.', 'm2', 3400, mat('#EFEDE8', undefined, 0.22, 1.4)),
        f('Imported calacatta porcelain', 'Imported polished calacatta porcelain.', 'm2', 3000, mat('#F0EDE7', undefined, 0.22, 1.4)),
      ],
      ultra_super_lux: [
        f('Natural calacatta marble', 'Natural calacatta, book-matched.', 'm2', 10500, mat('#EEEBE5', undefined, 0.2, 1.4)),
        f('Natural crema marble', 'Natural crema marble with gold-tone fittings.', 'm2', 8800, mat('#E6DCC8', undefined, 0.22, 1.4)),
      ],
    },
    bath_floor: {
      lux: [
        f('Marble-look porcelain 60×60', 'Anti-slip marble-look porcelain.', 'm2', 520, mat('#E9E6E0', undefined, 0.55, 1.4), ['marble', 'calacatta', 'white']),
        f('Crema marble-look porcelain', 'Anti-slip crema marble look.', 'm2', 500, mat('#E3D9C6', undefined, 0.55, 1.4), ['crema', 'ivory', 'beige']),
      ],
      super_lux: [
        f('Imported marble-look porcelain', 'Imported anti-slip porcelain.', 'm2', 2600, mat('#E9E6E0', undefined, 0.5, 1.4)),
        f('Imported mosaic floor', 'Imported marble-look mosaic.', 'm2', 3200, mat('#E6E2DB', undefined, 0.5, 0.3)),
      ],
      ultra_super_lux: [
        f('Natural marble with inlay', 'Honed natural marble with inlaid border.', 'm2', 9600, mat('#EAE7E1', undefined, 0.45, 1.4)),
        f('Natural marble mosaic', 'Natural marble mosaic.', 'm2', 9800, mat('#E6E2DB', undefined, 0.45, 0.3)),
      ],
    },
    bath_fittings: {
      lux: [
        f('Local sanitaryware, gold finish', 'Wall-hung WC and gold-finish mixers.', 'set', 27000, mat('#B38E4F', undefined, 0.3, undefined, 0.9)),
        f('Local classic sanitaryware, chrome', 'Classic-profile mixers.', 'set', 24000, mat('#D0D0CC', undefined, 0.25, undefined, 0.9)),
      ],
      super_lux: [
        f('Grohe set, cool sunrise gold', 'Grohe mixers in gold tone, rain shower.', 'set', 64000, mat('#B38E4F', undefined, 0.3, undefined, 0.9)),
        f('Hansgrohe classic set', 'Hansgrohe classic-profile mixers.', 'set', 58000, mat('#C9A86A', undefined, 0.3, undefined, 0.9)),
      ],
      ultra_super_lux: [
        f('Designer set, satin gold', 'Designer-range satin gold fittings.', 'set', 145000, mat('#B38E4F', undefined, 0.3, undefined, 0.9)),
        f('Designer classic set, lever handles', 'Designer-range classic lever fittings.', 'set', 138000, mat('#C2A06A', undefined, 0.3, undefined, 0.9)),
      ],
    },
    kitchen_fronts: {
      lux: [
        f('Shaker lacquer fronts', 'Shaker-profile lacquer, ivory.', 'lm', 12500, mat('#F1ECE3', undefined, 0.5)),
        f('Shaker lacquer, grey-beige', 'Shaker-profile lacquer, grey-beige.', 'lm', 12500, mat('#CFC6B8', undefined, 0.5)),
      ],
      super_lux: [
        f('Painted shaker, gold hardware', 'Painted shaker with satin gold hardware.', 'lm', 20000, mat('#EFE9DF', undefined, 0.5)),
        f('Painted shaker, navy island', 'Ivory runs with a navy island.', 'lm', 21000, mat('#243247', undefined, 0.45)),
      ],
      ultra_super_lux: [
        f('Italian classic kitchen', 'Italian classic kitchen, framed doors.', 'lm', 44000, mat('#F1ECE3', undefined, 0.45)),
        f('Italian classic kitchen, walnut', 'Italian classic kitchen in walnut.', 'lm', 46000, mat('#5A4133', 'dark-wood', 0.45, 2)),
      ],
    },
    kitchen_counter: {
      lux: [
        f('Marble-look quartz', 'Quartz worktop, calacatta look.', 'lm', 7500, mat('#EFEDE8', undefined, 0.3, 1.4)),
        f('Crema quartz', 'Quartz worktop, crema.', 'lm', 7200, mat('#E6DCC8', undefined, 0.3, 1.4)),
      ],
      super_lux: [
        f('Calacatta sintered stone', 'Sintered stone, calacatta, ogee edge.', 'lm', 13500, mat('#EFEDE8', undefined, 0.25, 1.4)),
        f('Crema sintered stone', 'Sintered stone, crema.', 'lm', 12800, mat('#E6DCC8', undefined, 0.25, 1.4)),
      ],
      ultra_super_lux: [
        f('Natural calacatta marble', 'Natural calacatta, ogee edge.', 'lm', 27000, mat('#EEEBE5', undefined, 0.22, 1.4)),
        f('Natural crema marble', 'Natural crema marble.', 'lm', 23000, mat('#E6DCC8', undefined, 0.22, 1.4)),
      ],
    },
    kitchen_backsplash: {
      lux: [
        f('Marble-look porcelain splash', 'Polished marble-look porcelain.', 'm2', 600, mat('#EFEDE8', undefined, 0.25, 1.4), ['calacatta', 'marble', 'white']),
        f('Bevelled ceramic splash', 'Bevelled metro ceramic, ivory.', 'm2', 520, mat('#EFE9DF', undefined, 0.35, 0.3), ['ivory', 'white']),
      ],
      super_lux: [
        f('Calacatta sintered splash', 'Sintered stone splash.', 'm2', 3300, mat('#EFEDE8', undefined, 0.25, 1.4)),
        f('Marble-look herringbone mosaic', 'Imported herringbone mosaic.', 'm2', 2800, mat('#EAE6DF', 'herringbone', 0.35, 0.6)),
      ],
      ultra_super_lux: [
        f('Natural calacatta splash', 'Full-height natural calacatta.', 'm2', 9500, mat('#EEEBE5', undefined, 0.22, 1.4)),
        f('Natural marble herringbone', 'Natural marble herringbone mosaic.', 'm2', 8800, mat('#EAE6DF', 'herringbone', 0.3, 0.6)),
      ],
    },
    doors: {
      lux: [
        f('Lacquered panel door', 'Lacquered panel door, ivory.', 'door', 12500, mat('#F1ECE3', undefined, 0.55)),
        f('Panel door, walnut', 'Walnut veneer panel door.', 'door', 13500, mat('#5A4133', 'dark-wood', 0.5, 2)),
      ],
      super_lux: [
        f('Tall panel door, gold levers', 'Tall lacquered panel door, satin gold levers.', 'door', 21000, mat('#F1ECE3', undefined, 0.55)),
        f('Tall walnut panel door', 'Tall walnut panel door.', 'door', 23000, mat('#5A4133', 'dark-wood', 0.5, 2)),
      ],
      ultra_super_lux: [
        f('Double-leaf panel doors to reception', 'Double-leaf panel doors to reception, tall panel doors elsewhere.', 'door', 45000, mat('#F1ECE3', undefined, 0.5)),
        f('Carved walnut double doors', 'Carved walnut double doors to reception.', 'door', 52000, mat('#5A4133', 'dark-wood', 0.5, 2)),
      ],
    },
  },
  furniture: furniture({
    sofa: [['Tufted sofa', { width: 2.5, depth: 0.95, height: 0.9, arm: 0.2, round: 0.04 }], ['Rolled-arm sofa', { width: 2.4, depth: 0.95, height: 0.86, arm: 0.24, arm_h: 0.7, round: 0.06 }]],
    keywords: ['classic', 'tufted', 'chester', 'velvet', 'gold', 'brass', 'marble', 'carved', 'royal', 'crystal', 'wing', 'grand', 'regal', 'baroque', 'louis', 'marbella', 'valerie'],
    upholstery: '#E6DED1', cushions: '#CFC6B8', wood: '#5A4133', metal: '#B38E4F', stone: '#EFEDE8', accent: '#243247', textile: '#EFE9DF',
  }),
  rules: ['Mouldings are always painted the wall colour.', 'Gold only in satin or brushed finishes.', 'Symmetry in the reception.', 'No baroque carving, no heavy tasselled drapes.'],
  render_style: 'Evening, warm interior light, cove glow, polished-floor reflections, grand but calm.',
}

// ─── 4 · Boho ──────────────────────────────────────────────────────────────

const boho: LookSrc = {
  id: 'boho',
  name: 'Boho',
  subtitle: 'Relaxed and layered',
  story: 'Relaxed, layered and earthy. Rattan, jute, linen, kilim, handmade ceramics, plants. Warm and personal — upscale, not student-flat.',
  audience: 'For younger upscale buyers who want a home that feels lived-in.',
  palette: [
    { role: 'walls', name: 'Warm white', hex: '#F3EEE6' },
    { role: 'secondary', name: 'Clay', hex: '#B8653F' },
    { role: 'fibre', name: 'Rattan', hex: '#C49A63' },
    { role: 'wood', name: 'Mid oak', hex: '#A67C52' },
    { role: 'accent', name: 'Sage', hex: '#9DAE93' },
    { role: 'accent2', name: 'Mustard', hex: '#C9A23A' },
    { role: 'textile', name: 'Natural cotton', hex: '#EDE5D8' },
  ],
  finishes: {
    floor: {
      lux: [
        f('Warm cement-look porcelain 60×120', 'Matte porcelain, warm cement.', 'm2', 480, mat('#CDBFAE', 'plastered-wall', 0.75, 1.5), ['cement', 'beige', 'sand', 'earth']),
        f('Terracotta-look porcelain 60×60', 'Matte porcelain, terracotta.', 'm2', 460, mat('#C08462', 'terracotta', 0.75, 1.1), ['terracotta', 'cotto', 'red', 'brown']),
      ],
      super_lux: [
        f('Imported cement-look porcelain', 'Imported warm cement-look porcelain.', 'm2', 2100, mat('#CDBFAE', 'plastered-wall', 0.72, 1.5)),
        f('Terracotta-look porcelain + patterned inlay', 'Imported terracotta-look porcelain with a patterned-tile inlay at the entrance.', 'm2', 2300, mat('#C08462', 'terracotta', 0.72, 1.1)),
      ],
      ultra_super_lux: [
        f('Handmade terracotta tiles', 'Handmade terracotta, oiled.', 'm2', 5600, mat('#B8754F', 'terracotta', 0.7, 1.1)),
        f('Handmade cement tiles', 'Handmade patterned cement tiles in living and entrance.', 'm2', 5200, mat('#D6C8B5', 'terrazzo', 0.7, 1.2)),
      ],
    },
    bedroom_floor: {
      lux: [
        f('Oak-look porcelain plank', 'Porcelain plank, mid oak.', 'm2', 460, mat('#A67C52', 'laminate', 0.6, 2), ['oak', 'wood', 'natural']),
        f('Warm cement-look porcelain', 'Same floor as the living areas.', 'm2', 480, mat('#CDBFAE', 'plastered-wall', 0.75, 1.5), ['cement', 'beige']),
      ],
      super_lux: [
        f('Engineered oak, natural oil', 'Engineered oak planks, natural oil.', 'm2', 3200, mat('#A67C52', 'laminate', 0.6, 2)),
        f('Engineered oak planks, rustic', 'Rustic-grade engineered oak.', 'm2', 3000, mat('#9C7450', 'laminate', 0.62, 2)),
      ],
      ultra_super_lux: [
        f('Solid oak planks, rustic', 'Solid rustic oak, hand-oiled.', 'm2', 5400, mat('#9C7450', 'laminate', 0.6, 2)),
        f('Reclaimed-look oak', 'Engineered oak, reclaimed look.', 'm2', 5800, mat('#8E6A48', 'laminate', 0.62, 2)),
      ],
    },
    walls: {
      lux: [
        f('Warm white emulsion + clay feature wall', 'Warm white throughout, one clay feature wall.', 'm2', 100, mat('#F3EEE6', 'plaster', 0.9)),
        f('Warm white emulsion', 'Warm white matte emulsion.', 'm2', 90, mat('#F1EBE1', 'plaster', 0.9)),
      ],
      super_lux: [
        f('Plaster-effect paint + arched niches', 'Textured plaster-effect paint with arched niches.', 'm2', 260, mat('#EFE8DC', 'plastered-wall', 0.92, 2.4)),
        f('Clay-effect paint', 'Clay-effect textured paint throughout.', 'm2', 240, mat('#E9DDCC', 'plastered-wall', 0.92, 2.4)),
      ],
      ultra_super_lux: [
        f('Tadelakt-look plaster + arched shelving', 'Tadelakt-look plaster, built-in arched shelving.', 'm2', 780, mat('#EDE4D6', 'plastered-wall', 0.8, 2.4)),
        f('Lime plaster, hand-troweled', 'Hand-troweled lime plaster.', 'm2', 620, mat('#EFE7DA', 'plastered-wall', 0.9, 2.4)),
      ],
    },
    ceiling: {
      lux: [
        f('Flat gypsum, warm cove', 'Flat gypsum with warm 2700 K cove.', 'm2', 640, mat('#F5F1EA', 'plaster', 0.95)),
        f('Gypsum, pendant points', 'Flat gypsum with woven-pendant points.', 'm2', 600, mat('#F5F1EA', 'plaster', 0.95)),
      ],
      super_lux: [
        f('Gypsum with timber-look beams', 'Gypsum ceiling with timber-look beams.', 'm2', 1050, mat('#F3EEE6', 'plaster', 0.95)),
        f('Gypsum with cane panel', 'Gypsum with a cane-panel inset over dining.', 'm2', 1100, mat('#F3EEE6', 'plaster', 0.95)),
      ],
      ultra_super_lux: [
        f('Timber slatted ceiling over dining', 'Real timber slat panel over dining, plaster elsewhere.', 'm2', 1700, mat('#F1EBE1', 'plaster', 0.95)),
        f('Exposed timber beams', 'Solid timber beams with plaster infill.', 'm2', 1900, mat('#EFE8DC', 'plaster', 0.95)),
      ],
    },
    bath_walls: {
      lux: [
        f('White ceramic + patterned band', 'White ceramic with a patterned tile band.', 'm2', 440, mat('#F2EEE8', undefined, 0.4, 0.3), ['white', 'decor', 'pattern']),
        f('Warm white glazed ceramic', 'Glazed ceramic, warm white.', 'm2', 420, mat('#EFE8DC', undefined, 0.35, 0.3), ['ivory', 'cream']),
      ],
      super_lux: [
        f('Zellige-look glazed tile', 'Imported zellige-look glazed tile in the shower.', 'm2', 2400, mat('#DCCFB8', undefined, 0.25, 0.15)),
        f('Sage glazed tile', 'Imported glazed tile, sage.', 'm2', 2300, mat('#9DAE93', undefined, 0.25, 0.15)),
      ],
      ultra_super_lux: [
        f('Handmade zellige', 'Handmade zellige, full height in shower.', 'm2', 6800, mat('#E3D6BF', undefined, 0.2, 0.15)),
        f('Handmade terracotta zellige', 'Handmade terracotta-glaze zellige.', 'm2', 7000, mat('#B8653F', undefined, 0.2, 0.15)),
      ],
    },
    bath_floor: {
      lux: [
        f('Patterned floor tile 20×20', 'Patterned porcelain, earth tones.', 'm2', 560, mat('#D6C8B5', 'terrazzo', 0.7, 0.4), ['decor', 'pattern', 'patch']),
        f('Terracotta-look porcelain', 'Anti-slip terracotta-look porcelain.', 'm2', 460, mat('#C08462', 'terracotta', 0.75, 1.1), ['terracotta', 'cotto']),
      ],
      super_lux: [
        f('Imported patterned porcelain', 'Imported patterned porcelain.', 'm2', 2400, mat('#D6C8B5', 'terrazzo', 0.7, 0.4)),
        f('Imported terracotta porcelain', 'Imported anti-slip terracotta porcelain.', 'm2', 2200, mat('#C08462', 'terracotta', 0.72, 1.1)),
      ],
      ultra_super_lux: [
        f('Handmade cement tiles', 'Handmade patterned cement tiles, sealed.', 'm2', 5600, mat('#D6C8B5', 'terrazzo', 0.7, 0.4)),
        f('Handmade terracotta', 'Handmade terracotta, sealed.', 'm2', 5400, mat('#B8754F', 'terracotta', 0.7, 1.1)),
      ],
    },
    bath_fittings: {
      lux: [
        f('Local sanitaryware, brushed brass', 'Wall-hung WC and brushed brass mixers.', 'set', 25000, mat('#B08D57', undefined, 0.35, undefined, 0.85)),
        f('Local sanitaryware, matte black', 'Wall-hung WC and matte black mixers.', 'set', 24000, mat('#2E2E2C', undefined, 0.5, undefined, 0.6)),
      ],
      super_lux: [
        f('Grohe set, brushed brass', 'Grohe mixers in brushed brass, rain shower.', 'set', 60000, mat('#B08D57', undefined, 0.3, undefined, 0.9)),
        f('Hansgrohe set, matte black', 'Hansgrohe mixers, matte black.', 'set', 56000, mat('#2E2E2C', undefined, 0.5, undefined, 0.6)),
      ],
      ultra_super_lux: [
        f('Designer set, unlacquered brass', 'Designer-range unlacquered brass.', 'set', 130000, mat('#A8864F', undefined, 0.35, undefined, 0.9)),
        f('Designer set, brushed brass', 'Designer-range brushed brass.', 'set', 125000, mat('#B08D57', undefined, 0.3, undefined, 0.9)),
      ],
    },
    kitchen_fronts: {
      lux: [
        f('Oak-look + white, cane detail', 'Oak-look laminate and white lacquer.', 'lm', 11000, mat('#A67C52', 'laminate', 0.55, 2)),
        f('Sage lacquer fronts', 'Matte sage lacquer.', 'lm', 11500, mat('#9DAE93', undefined, 0.5)),
      ],
      super_lux: [
        f('Sage lacquer + oak', 'Sage lacquer lowers, oak open shelving.', 'lm', 18500, mat('#9DAE93', undefined, 0.5)),
        f('Clay lacquer + oak', 'Clay lacquer lowers, oak uppers.', 'lm', 18500, mat('#B8653F', undefined, 0.5)),
      ],
      ultra_super_lux: [
        f('Solid oak + painted fronts', 'Solid oak frames with painted fronts.', 'lm', 36000, mat('#A67C52', 'laminate', 0.5, 2)),
        f('Solid oak, cane inserts', 'Solid oak with cane door inserts.', 'lm', 38000, mat('#A67C52', 'laminate', 0.5, 2)),
      ],
    },
    kitchen_counter: {
      lux: [
        f('Oak-look laminate counter', 'Durable oak-look worktop.', 'lm', 5200, mat('#A67C52', 'laminate', 0.5, 2)),
        f('Warm white quartz', 'Quartz worktop, warm white.', 'lm', 7000, mat('#EFE8DC', undefined, 0.35, 1.4)),
      ],
      super_lux: [
        f('Terrazzo-look quartz', 'Quartz with terrazzo chips.', 'lm', 10500, mat('#E3D9CB', 'terrazzo', 0.35, 1.2)),
        f('Solid oak counter', 'Solid oak worktop, oiled.', 'lm', 11000, mat('#A67C52', 'laminate', 0.5, 2)),
      ],
      ultra_super_lux: [
        f('Natural stone counter', 'Honed natural stone.', 'lm', 19000, mat('#E0D5C4', undefined, 0.4, 1.4)),
        f('Real terrazzo counter', 'Cast terrazzo worktop.', 'lm', 20000, mat('#E3D9CB', 'terrazzo', 0.35, 1.2)),
      ],
    },
    kitchen_backsplash: {
      lux: [
        f('Patterned ceramic splash', 'Patterned ceramic tile.', 'm2', 620, mat('#D6C8B5', 'terrazzo', 0.4, 0.4), ['decor', 'pattern']),
        f('Terracotta ceramic splash', 'Glazed terracotta ceramic.', 'm2', 560, mat('#C08462', 'terracotta', 0.4, 1.1), ['terracotta', 'cotto']),
      ],
      super_lux: [
        f('Zellige-look splash', 'Imported zellige-look glazed tile.', 'm2', 2400, mat('#DCCFB8', undefined, 0.25, 0.15)),
        f('Patterned imported tile', 'Imported patterned porcelain.', 'm2', 2200, mat('#D6C8B5', 'terrazzo', 0.4, 0.4)),
      ],
      ultra_super_lux: [
        f('Handmade zellige splash', 'Handmade zellige.', 'm2', 6800, mat('#E3D6BF', undefined, 0.2, 0.15)),
        f('Handmade terracotta-glaze zellige', 'Handmade terracotta-glaze zellige.', 'm2', 7000, mat('#B8653F', undefined, 0.2, 0.15)),
      ],
    },
    doors: {
      lux: [
        f('Oak-veneer flush door', 'Oak veneer flush door.', 'door', 11000, mat('#A67C52', 'laminate', 0.55, 2)),
        f('Painted flush door', 'Lacquered flush door, warm white.', 'door', 10000, mat('#F3EEE6', undefined, 0.6)),
      ],
      super_lux: [
        f('Arched feature opening + oak doors', 'Arched feature opening to reception, oak doors.', 'door', 19000, mat('#A67C52', 'laminate', 0.55, 2)),
        f('Oak doors, cane panel', 'Oak doors with a cane panel.', 'door', 20000, mat('#A67C52', 'laminate', 0.55, 2)),
      ],
      ultra_super_lux: [
        f('Cane-panel feature doors', 'Solid oak doors with cane panels.', 'door', 34000, mat('#A67C52', 'laminate', 0.55, 2)),
        f('Carved oak feature doors', 'Hand-carved oak doors.', 'door', 38000, mat('#9C7450', 'laminate', 0.55, 2)),
      ],
    },
  },
  furniture: furniture({
    sofa: [['Low linen sofa, kilim cushions', { width: 2.5, depth: 1.0, height: 0.68, seat: 0.38, arm: 0.16, round: 0.08 }], ['Rattan-frame sofa', { width: 2.3, depth: 0.9, height: 0.78, arm: 0.1, legs: 0.16, round: 0.04 }]],
    keywords: ['rattan', 'bamboo', 'cane', 'jute', 'woven', 'wicker', 'macrame', 'seagrass', 'kilim', 'terracotta', 'boho', 'bali', 'rope', 'natural', 'raffia'],
    upholstery: '#EDE5D8', cushions: '#C49A63', wood: '#A67C52', metal: '#B08D57', stone: '#D6C8B5', accent: '#9DAE93', textile: '#E6D9C4',
  }),
  rules: ['At most two pattern sources per room.', 'Plants in every living space.', 'Natural fibres only.', 'Keep walls light so the layers read calm, not cluttered.'],
  render_style: 'Warm afternoon sun, dappled plant shadows, soft film-like grade.',
}

export const LOOKS_SRC: LookSrc[] = [sandLinen, quietLuxury, neoClassic, boho]
