/**
 * The model library (scripts/library.mjs): CC0 Poly Haven scans used where no retailer model
 * exists. Two uses:
 * - Styling: real plants, vases, a bowl and books instead of built-up primitives.
 * - Stand-ins: per look, an illustrative model for furniture we price but have no real model of.
 *   The bill, spec and price stay the catalog entry's; only the picture changes, and only where
 *   the scan suits the look (a leather lounge chair is not a Sand & Linen chair).
 */
import generated from '../../data/generated.json'
import data from './library-data.json'
import { affirmed, mainColour } from './taste/tagger'
import type { AssetRef, CatalogEntry } from './types'

/** `stretch`: modelled to be built to any size (scripts/hero.mjs), so it scales per axis to the order. */
export interface LibraryModel { name: string; dims: { w: number; d: number; h: number }; author: string; license: string; source: string; stretch?: boolean }

export const LIBRARY = data as Record<string, LibraryModel>

export const libraryAsset = (id: string): AssetRef => ({ kind: 'library', id })

/**
 * Generated models (scripts/mesh/generate.py): a real product's shape, made from its photograph on
 * our own GPU, where the retailer has no 3D model. One untextured mesh per product, at its real size;
 * the piece's colour and kind of material ride in the asset id, and the server tints it
 * (backend/routes/models.py). data/generated.json lists the products that have one.
 */
export interface GeneratedModel { dims: { w: number; d: number; h: number }; slot: string; source: string; /** Its colours, measured from its texture, largest share first. */ colours?: string[]; shares?: number[] }
export const GENERATED = generated as Record<string, GeneratedModel>

/** A product's key among the generated models: its retailer and SKU. */
export const generatedKey = (e: Pick<CatalogEntry, 'source'>): string | null =>
  e.source ? `gen_${e.source.retailer.toLowerCase().replace(/[^a-z0-9]/g, '')}_${e.source.sku.toLowerCase().replace(/[^a-z0-9]/g, '')}`.slice(0, 52) : null

/** f fabric · w wood · m metal · s stone, ceramic, glass · l leather — how the tinted mesh takes light. */
const SEATS = ['sofa', 'armchair', 'lounge_chair', 'bed', 'dining_chair']
function surfaceOf(e: Pick<CatalogEntry, 'name' | 'description' | 'category'>): 'f' | 'w' | 'm' | 's' | 'l' {
  const words = affirmed(`${e.name} ${e.description}`.toLowerCase())
  if (/leather/.test(words)) return 'l'
  if (/velvet|linen|fabric|boucl|upholster|wool|cotton|chenille/.test(words) || SEATS.includes(e.category)) return 'f'
  if (/marble|stone|travertine|concrete|ceramic|glass|terrazzo/.test(words)) return 's'
  if (/metal|steel|brass|iron|chrome|alumin|bronze/.test(words)) return 'm'
  if (e.category === 'floor_lamp' || e.category === 'pendant') return 'f'
  return 'w'
}

/**
 * The generated model for a catalog entry, if its product has one: in the product's own colours (from
 * its photograph) — it is the real thing, and what the buyer gets. Only a piece that isn't a real
 * product (made to measure, an estimate) takes the design's colour: its main part does, the rest stays.
 */
export function generatedAsset(e: CatalogEntry, colors?: Record<string, string>): AssetRef | null {
  const key = generatedKey(e)
  if (!key || !GENERATED[key] || e.kind !== 'furniture' || !e.model) return null
  // A real product is shown as it is sold, like IKEA's own models: taste never recolours it.
  if (!colors || !e.unbound || JSON.stringify(colors) === JSON.stringify(e.model.colors)) return libraryAsset(key)
  const hex = mainColour({ recipe: e.model.recipe, colors })
  return libraryAsset(hex && /^#[0-9a-f]{6}$/i.test(hex) ? `${key}_${hex.slice(1).toLowerCase()}${surfaceOf(e)}` : key)
}

/** A library asset's size and whether it's built to order: a scan, a hero model, or a generated one. */
export function libraryModel(id: string): Pick<LibraryModel, 'dims' | 'stretch'> | undefined {
  if (LIBRARY[id]) return LIBRARY[id]
  const g = GENERATED[id.replace(/_[0-9a-f]{6}[fwmsl]$/, '')]
  // A generated model keeps its proportions (scaled to fit), like a scan: stretching would make another product.
  return g ? { dims: g.dims } : undefined
}

/** look → slot → library model: illustrative stand-ins where the scan suits the look. */
const STAND_INS: Record<string, Partial<Record<string, string>>> = {
  'neo-classic': { armchair: 'ArmChair_01', lounge_chair: 'ArmChair_01', console: 'ClassicConsole_01', nightstand: 'ClassicNightstand_01', pendant: 'Chandelier_01' },
  'quiet-luxury': { lounge_chair: 'mid_century_lounge_chair', armchair: 'modern_arm_chair_01', coffee_table: 'coffee_table_round_01', sideboard: 'modern_wooden_cabinet', media_unit: 'modern_wooden_cabinet', pendant: 'modern_ceiling_lamp_01' },
  'sand-linen': { pendant: 'modern_ceiling_lamp_01' },
  boho: { pendant: 'modern_ceiling_lamp_01' },
}

/** The stand-in for a catalog entry with no real model, if its look has a suitable scan. */
export function standIn(e: CatalogEntry): AssetRef | null {
  if (e.asset || e.kind !== 'furniture') return null
  const id = STAND_INS[e.id.split('.')[0] ?? '']?.[e.category]
  return id && LIBRARY[id] ? libraryAsset(id) : null
}

/**
 * Table lamps per look: IKEA's own models (served like the furniture, backend/routes/models.py),
 * as styling on nightstands and side tables. Sizes from IKEA's measurements or the product name.
 */
export interface StylingLamp { id: string; dims: { w: number; d: number; h: number } }
const lamp = (id: string, w: number, h: number): StylingLamp => ({ id, dims: { w, d: w, h } })
export const LAMPS: Record<string, StylingLamp[]> = {
  'sand-linen': [lamp('60514167', 0.3, 0.5), lamp('90520930', 0.19, 0.36)], // Blidväder ceramic, Blåsverk beige
  'quiet-luxury': [lamp('70559971', 0.3, 0.54), lamp('10096375', 0.25, 0.24)], // Flyghöjd nickel, Fado white glass
  'neo-classic': [lamp('00437704', 0.3, 0.47), lamp('00280637', 0.22, 0.55)], // Uppvind, Årstid
  boho: [lamp('10155039', 0.2, 0.4), lamp('90520930', 0.19, 0.36)], // Böja bamboo, Blåsverk beige
}

/** Styling models per look: floor plants, table plants, vases, coffee-table pieces. */
export const STYLING: Record<string, { floorPlants: string[]; vases: string[]; tabletop: string[] }> = {
  'sand-linen': { floorPlants: ['potted_plant_02', 'potted_plant_01'], vases: ['ceramic_vase_01', 'ceramic_vase_04', 'ceramic_vase_02'], tabletop: ['wooden_bowl_01', 'potted_plant_04'] },
  'quiet-luxury': { floorPlants: ['potted_plant_01'], vases: ['ceramic_vase_03', 'ceramic_vase_01'], tabletop: ['potted_plant_04'] },
  'neo-classic': { floorPlants: ['potted_plant_01'], vases: ['antique_ceramic_vase_01', 'brass_vase_01'], tabletop: ['book_encyclopedia_set_01'] },
  boho: { floorPlants: ['potted_plant_02', 'potted_plant_01'], vases: ['ceramic_vase_02', 'ceramic_vase_04'], tabletop: ['wooden_bowl_01', 'potted_plant_04'] },
}
