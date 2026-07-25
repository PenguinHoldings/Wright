/**
 * Sample-sheet emitter. Not a test — a rendering harness, so run it deliberately:
 *
 *   EMIT=1 npx vitest run src/drawings/emit-samples.test.ts
 *
 * Writes the full set to frontend/drawing-samples/ as SVG so a real drawing can be looked
 * at during development. The scene is the Hyde Park template plus a plausible set of
 * construction annotations and furniture, i.e. what the demo flat looks like mid-session.
 */
import { describe, it, expect } from 'vitest'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { TEMPLATE_SCENE } from '../scene/template'
import type { AnnotationNode, ItemNode, Scene } from '../scene/types'
import { renderSet } from './sheets'

const OUT = resolve('drawing-samples')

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

/** The template flat as it stands mid-demo: wall out between living and kitchen, power and
 *  lighting through the flat, wet points in kitchen and bathroom, living room furnished. */
function demoScene(): Scene {
  return {
    ...structuredClone(TEMPLATE_SCENE),
    annotations: [
      ann('a1', 'remove_wall', [8, 6.5], 'wall_lv_kt'),
      ann('a2', 'add_outlet', [2, 9], 'wall_top_lv', 0.3),
      ann('a3', 'add_outlet', [6, 9], 'wall_top_lv', 0.3),
      ann('a4', 'add_outlet', [0, 6], 'wall_left', 0.3),
      ann('a5', 'add_switch', [6.6, 4], 'wall_mid_lh', 1.1),
      ann('a6', 'add_switch', [0, 4.6], 'wall_left', 1.1),
      ann('a7', 'ac_unit', [3, 0], 'wall_bot_mb', 2.2),
      ann('a8', 'ac_unit', [4, 9], 'wall_top_lv', 2.2),
      ann('a9', 'light_point', [4, 6.5]),
      ann('a10', 'light_point', [10, 6.5]),
      ann('a11', 'light_point', [3, 2]),
      ann('a12', 'light_point', [9, 3]),
      ann('a13', 'drainage_point', [10.4, 7.6]),
      ann('a14', 'drainage_point', [9, 3.2]),
      ann('a15', 'plumbing_point', [12, 7.6], 'wall_right', 0.5),
      ann('a16', 'plumbing_point', [8.6, 4], 'wall_mid_kb', 0.5),
    ],
    items: [
      item('i1', 'sofa.ektorp_3_seat', [3.6, 7.4], 180, 2.18, 0.88, 0.88),
      item('i2', 'table.kragsta_coffee', [3.6, 6.0], 0, 0.9, 0.9, 0.4),
      item('i3', 'rug.stoense', [3.6, 6.4], 0, 2.4, 1.7, 0.02),
      item('i4', 'chair.ulriksberg_armchair', [1.6, 5.6], 45, 0.78, 0.8, 0.9),
      item('i5', 'lamp.lersta_floor', [1.0, 8.2], 0, 0.36, 0.36, 1.31),
      item('i6', 'bed.malm_160x200', [3.0, 1.1], 0, 1.6, 2.0, 0.9),
      item('i7', 'nightstand.hemnes', [1.9, 0.6], 0, 0.46, 0.35, 0.6),
      item('i8', 'nightstand.hemnes_b', [4.1, 0.6], 0, 0.46, 0.35, 0.6),
      item('i9', 'wardrobe.kleppstad', [0.5, 2.6], 90, 1.17, 0.55, 1.76),
    ],
  }
}

describe.skipIf(!process.env.EMIT)('drawing set samples', () => {
  it('renders every sheet', () => {
    const scene = demoScene()
    const set = renderSet(scene)

    mkdirSync(OUT, { recursive: true })
    for (const { meta, svg } of set) {
      writeFileSync(resolve(OUT, `${meta.number}-${meta.kind}.svg`), svg, 'utf8')
    }

    console.log(`\nWrote ${set.length} sheets to ${OUT}:`)
    for (const { meta } of set) console.log(`  ${meta.number}  ${meta.title}`)

    expect(set.length).toBeGreaterThanOrEqual(5)
    for (const { svg } of set) {
      expect(svg.startsWith('<svg')).toBe(true)
      expect(svg).not.toMatch(/NaN|undefined/)
    }
  })
})
