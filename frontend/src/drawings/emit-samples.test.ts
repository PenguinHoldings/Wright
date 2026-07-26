/**
 * Sample-sheet emitter. Not a test — a rendering harness, so run it deliberately:
 *
 *   EMIT=1 npx vitest run src/drawings/emit-samples.test.ts
 *
 * Writes the full set to frontend/drawing-samples/ as SVG so real drawings can be reviewed
 * during development. The scene is the demo flat mid-session: one wall out, power and
 * lighting through the flat, wet points in kitchen and bathroom, and both living areas and
 * the master bedroom furnished with real catalogue products.
 */
import { describe, it, expect } from 'vitest'
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { DEMO_SCENE } from '../scene/demo-template'
import type { AnnotationNode, ItemNode, Scene } from '../scene/types'
import { renderSet, type ProductInfo } from './sheets'

const OUT = resolve('drawing-samples')

/** Real catalogue rows, read straight off backend/data/assets.json so the schedule prints
 *  the same products and prices the Bill charges for. */
function catalogLookup(): (key: string) => ProductInfo | undefined {
  const raw = JSON.parse(readFileSync(resolve('../backend/data/assets.json'), 'utf8'))
  const rows: Record<string, unknown>[] = Array.isArray(raw) ? raw : raw.assets ?? Object.values(raw)
  const byKey = new Map(rows.map((r) => [String(r.key), r]))
  return (key) => {
    const r = byKey.get(key)
    if (!r) return undefined
    return { name: r.name as string, retailer: r.retailer as string, price_egp: r.price_egp as number }
  }
}

const ann = (
  id: string, kind: AnnotationNode['kind'], position: [number, number], wallId?: string, height?: number,
): AnnotationNode => ({ id, type: 'annotation', kind, position, wallId, height })

const item = (
  id: string, assetKey: string, position: [number, number], rotation: number,
  width: number, depth: number, height: number,
): ItemNode => ({
  id, type: 'item', assetKey, position, rotation,
  dimensions: { width, depth, height }, placedBy: 'wright_ai',
})

function demoScene(): Scene {
  return {
    ...structuredClone(DEMO_SCENE),
    annotations: [
      // Open the closed kitchen to the living space — the move a real buyer here asks for.
      ann('a1', 'remove_wall', [7.2, 6.2], 'w_living_kitchen'),
      // Power.
      ann('a2', 'add_outlet', [1.9, 8], 'w_north', 0.3),
      ann('a3', 'add_outlet', [4.8, 8], 'w_north', 0.3),
      ann('a4', 'add_outlet', [0, 6.2], 'w_west', 0.3),
      ann('a5', 'add_outlet', [2.2, 0], 'w_south', 0.3),
      ann('a6', 'add_outlet', [9.2, 0], 'w_south', 0.3),
      ann('a7', 'add_switch', [5.7, 4.4], 'w_hall_living', 1.1),
      ann('a8', 'add_switch', [4.4, 3.6], 'w_master_core', 1.1),
      ann('a9', 'add_switch', [7, 3.6], 'w_bed2_core', 1.1),
      ann('a10', 'ac_unit', [3.4, 8], 'w_north', 2.2),
      ann('a11', 'ac_unit', [2.2, 0], 'w_south', 2.2),
      ann('a12', 'ac_unit', [9.2, 0], 'w_south', 2.2),
      // Lighting.
      ann('a13', 'light_point', [3.6, 6.2]),
      ann('a14', 'light_point', [9.1, 6.2]),
      ann('a15', 'light_point', [2.2, 2.2]),
      ann('a16', 'light_point', [9, 2.2]),
      ann('a17', 'light_point', [5.7, 1.1]),
      // Wet points.
      ann('a18', 'plumbing_point', [11, 6.6], 'w_east', 0.5),
      ann('a19', 'drainage_point', [10.4, 6.6]),
      ann('a20', 'plumbing_point', [4.4, 1.2], 'w_master_core', 0.5),
      ann('a21', 'drainage_point', [5.0, 1.2]),
      ann('a22', 'drainage_point', [6.4, 0.6]),
    ],
    items: [
      // Living / dining.
      item('i1', 'rug.stoense_rug_low_pile_130_cm', [3.0, 6.1], 0, 2.9, 2.0, 0.02),
      item('i2', 'sofa.klippan_2_seat_sofa', [3.0, 7.1], 180, 2.18, 0.88, 0.88),
      item('i3', 'table.kragsta_coffee_table_90_cm', [3.0, 5.9], 0, 0.9, 0.9, 0.4),
      item('i4', 'chair.ulriksberg_armchair', [1.2, 5.6], 55, 0.78, 0.8, 0.9),
      item('i5', 'floor_lamps.lersta_floor_reading_lamp', [0.6, 7.4], 0, 0.36, 0.36, 1.31),
      item('i6', 'dining_table.pinntorp_table_125x75_cm', [5.9, 6.4], 0, 1.6, 0.9, 0.74),
      item('i7', 'dining_chair.manhult_chair', [5.4, 7.1], 180, 0.45, 0.5, 0.9),
      item('i8', 'dining_chair.skalsta_chair', [6.4, 7.1], 180, 0.45, 0.5, 0.9),
      item('i9', 'dining_chair.nasinge_chair', [5.4, 5.7], 0, 0.45, 0.5, 0.9),
      item('i10', 'dining_chair.manhult_chair', [6.4, 5.7], 0, 0.45, 0.5, 0.9),
      item('i11', 'plant.ph_potted_plant_01', [6.8, 7.5], 0, 0.6, 0.6, 1.1),
      // Master bedroom.
      item('i12', 'bed.radmanso_bed_frame_160x200_cm', [2.2, 3.2], 180, 1.6, 2.0, 0.9),
      item('i13', 'nightstand.eska_nightstand_simple', [1.1, 4.0], 180, 0.46, 0.35, 0.6),
      item('i14', 'nightstand.flapper_nightstand', [3.3, 4.0], 180, 0.46, 0.35, 0.6),
      item('i15', 'wardrobe.pax_forsand_wardrobe_100x60x201_cm', [0.35, 1.4], 90, 1.17, 0.55, 1.76),
      // Bedroom 2.
      item('i16', 'bed.vihals_bed_frame_with_2_storage_boxes_160x200_cm', [9.0, 3.2], 180, 1.6, 2.0, 0.9),
      item('i17', 'wardrobe.pax_forsand_corner_wardrobe_111_88x201_cm', [10.6, 1.2], 270, 1.11, 0.6, 2.01),
    ],
  }
}

describe.skipIf(!process.env.EMIT)('drawing set samples', () => {
  it('renders every sheet', () => {
    const scene = demoScene()
    const set = renderSet(scene, catalogLookup())

    mkdirSync(OUT, { recursive: true })
    for (const { meta, svg } of set) {
      writeFileSync(resolve(OUT, `${meta.number}-${meta.kind}.svg`), svg, 'utf8')
    }
    // Also dump the scene in the shape zustand persists, so a browser session can be seeded
    // with exactly the flat these sheets describe.
    writeFileSync(resolve(OUT, 'scene.json'), JSON.stringify({ state: { scene }, version: 0 }), 'utf8')

    console.log(`\nWrote ${set.length} sheets to ${OUT}:`)
    for (const { meta } of set) console.log(`  ${meta.number}  ${meta.title}`)

    expect(set.length).toBe(6)
    for (const { svg } of set) {
      expect(svg.startsWith('<svg')).toBe(true)
      expect(svg).not.toMatch(/NaN|undefined/)
    }
  })
})
