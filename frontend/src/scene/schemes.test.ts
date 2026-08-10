/**
 * Scheme compiler tests — templates expand into composed groups on the seed flat, through
 * the REAL dispatch path (collision, obstacles, waypoints all live).
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { useScene } from './store'
import { buildWaypoints } from './waypoints'
import { dispatch } from './mutators'
import { furnishRoom, _resetJitter, type GroupSpec } from './schemes'
import { _setCatalogForTest, type Asset } from './asset-catalog'
import { isNonBlocking } from './collision'
import { CURATED } from './curated-layout'

const A = (key: string, category: string, w: number, d: number, h: number): Asset => ({
  key, name: key.split('.')[1]?.replace(/_/g, ' ') ?? key, category,
  profile_tags: [], glb_url: '', dimensions: { width: w, depth: d, height: h }, description: '',
})

const CATALOG: Asset[] = [
  A('sofa.white_linen', 'sofa', 2.2, 0.95, 0.8),
  A('rug.sage_wool', 'rug', 2.6, 1.9, 0.02),
  A('table.coffee_walnut', 'table', 1.1, 0.6, 0.45),
  A('table.side_marble', 'table', 0.45, 0.45, 0.55),
  A('chair.armchair_leather', 'chair', 0.8, 0.85, 0.9),
  A('floor_lamps.brass', 'floor_lamps', 0.35, 0.35, 1.6),
  A('plant.ficus', 'plant', 0.5, 0.5, 1.7),
  A('bed.queen_oak', 'bed', 1.6, 2.1, 0.9),
  A('nightstand.oak', 'nightstand', 0.45, 0.4, 0.55),
  A('wardrobe.two_door', 'wardrobe', 1.2, 0.6, 2.0),
  A('dining_table.oak_6', 'dining_table', 1.8, 0.9, 0.75),
  A('dining_chair.oak', 'dining_chair', 0.45, 0.5, 0.85),
]

const exec = (calls: Parameters<typeof dispatch>[0]) => dispatch(calls)

// The default flat ships art-directed rooms (CURATED holds zone_living, zone_kitchen,
// zone_master, zone_bed2), and furnishRoom places a curated room verbatim rather than
// running the compiler. These tests exercise the RULE-BASED compiler, so they clear the
// curation for the rooms they touch and restore it afterward. Vitest isolates modules per
// test file, so this mutation never reaches curated-layout.test.ts.
const CURATED_BACKUP = { ...CURATED }

beforeEach(() => {
  useScene.getState().resetToTemplate()
  _setCatalogForTest(CATALOG)
  _resetJitter()
  for (const id of Object.keys(CURATED)) delete CURATED[id]
})

afterEach(() => {
  for (const id of Object.keys(CURATED)) delete CURATED[id]
  Object.assign(CURATED, CURATED_BACKUP)
})

const reg = () => buildWaypoints(useScene.getState().scene)
const items = () => useScene.getState().scene.items
const cats = () => items().map((it) => it.assetKey.split('.')[0])

describe('seating_group', () => {
  const groups: GroupSpec[] = [{ template: 'seating_group' }]

  it('composes a full group: sofa, rug, coffee table, chair, side table, lamp, plant', () => {
    const out = furnishRoom(reg(), 'region:living', groups, exec)
    expect(out.ok).toBe(true)
    const c = cats()
    for (const want of ['sofa', 'rug', 'table', 'chair']) expect(c).toContain(want)
    expect(items().length).toBeGreaterThanOrEqual(6)
    // The scheme card names the room it furnished, whatever the starting plan calls it.
    expect(out.detail).toContain(useScene.getState().scene.zones.find((z) => z.category === 'living')!.name)
  })

  it('puts the rug under the seating (overlapping the sofa footprint)', () => {
    furnishRoom(reg(), 'region:living', groups, exec)
    const sofa = items().find((it) => it.assetKey.startsWith('sofa.'))!
    const rug = items().find((it) => it.assetKey.startsWith('rug.'))!
    // rug centre within ~1.6m of the sofa centre = genuinely under the group, not nudged away
    const d = Math.hypot(sofa.position[0] - rug.position[0], sofa.position[1] - rug.position[1])
    expect(d).toBeLessThan(1.7)
  })

  it('angles the armchair toward the sofa, not axis-aligned', () => {
    furnishRoom(reg(), 'region:living', groups, exec)
    const chair = items().find((it) => it.assetKey.startsWith('chair.'))!
    const r = ((chair.rotation % 90) + 90) % 90
    expect(Math.min(r, 90 - r)).toBeGreaterThan(10) // clearly off-axis
  })

  it('is idempotent — a second run reuses, never duplicates', () => {
    furnishRoom(reg(), 'region:living', groups, exec)
    const n = items().length
    const out2 = furnishRoom(reg(), 'region:living', groups, exec)
    expect(items().length).toBe(n)
    expect(out2.groups[0].reused).toContain('sofa')
  })

  it('honors explicit asset picks', () => {
    furnishRoom(reg(), 'region:living', [
      { template: 'seating_group', assets: { sofa: 'sofa.white_linen', rug: 'rug.sage_wool' } },
    ], exec)
    expect(items().some((it) => it.assetKey === 'rug.sage_wool')).toBe(true)
  })
})

describe('bed_wall', () => {
  it('places bed + nightstands + wardrobe in the master bedroom', () => {
    const out = furnishRoom(reg(), 'region:master_bedroom', [{ template: 'bed_wall' }], exec)
    expect(out.ok).toBe(true)
    const c = cats()
    expect(c).toContain('bed')
    expect(c.filter((x) => x === 'nightstand').length).toBeGreaterThanOrEqual(1)
    expect(c).toContain('wardrobe')
    // nightstand actually flanks the bed
    const bed = items().find((it) => it.assetKey.startsWith('bed.'))!
    const ns = items().find((it) => it.assetKey.startsWith('nightstand.'))!
    expect(Math.hypot(bed.position[0] - ns.position[0], bed.position[1] - ns.position[1])).toBeLessThan(1.6)
  })

  it('fits a bed in the re-cut Bedroom 2 (the old 4×2 strip could not)', () => {
    const out = furnishRoom(reg(), 'region:bedroom_2', [{ template: 'bed_wall' }], exec)
    expect(out.groups[0].placed.join()).toContain('queen oak')
    expect(out.ok).toBe(true)
  })
})

describe('dining_set', () => {
  it('places a table with chairs around it, chairs facing the table', () => {
    const out = furnishRoom(reg(), 'region:living', [{ template: 'dining_set', seats: 4 }], exec)
    expect(out.ok).toBe(true)
    const chairs = items().filter((it) => it.assetKey.startsWith('dining_chair.'))
    expect(chairs.length).toBeGreaterThanOrEqual(3)
    const table = items().find((it) => it.assetKey.startsWith('dining_table.'))!
    for (const ch of chairs) {
      expect(Math.hypot(table.position[0] - ch.position[0], table.position[1] - ch.position[1])).toBeLessThan(2.2)
    }
  })
})

describe('design_apartment (via dispatch)', () => {
  it('applies a palette everywhere and furnishes every listed room in one call', () => {
    const res = dispatch([{
      name: 'design_apartment',
      arguments: {
        palette: {
          walls: { name: 'warm cream paint', color: '#EFE6D8' },
          floors: { name: 'light oak planks', color: '#C8A882' },
        },
        rooms: [
          { region: 'region:living', groups: [{ template: 'seating_group' }] },
          { region: 'region:master_bedroom', groups: [{ template: 'bed_wall' }] },
        ],
      },
    }])
    expect(res[0].ok).toBe(true)
    const scene = useScene.getState().scene
    expect(scene.walls.every((w) => w.material.name === 'warm cream paint')).toBe(true)
    expect(scene.zones.every((z) => z.floorMaterial.name === 'light oak planks')).toBe(true)
    expect(cats()).toContain('sofa')
    expect(cats()).toContain('bed')
    expect(res[0].detail).toContain(scene.zones.find((z) => z.category === 'living')!.name)
    expect(res[0].detail).toContain('Master Bedroom')
  })
})

describe('rug non-blocking (collision)', () => {
  it('classifies rugs/art as non-blocking, furniture as solid', () => {
    expect(isNonBlocking('rug.sage_wool')).toBe(true)
    expect(isNonBlocking('art.abstract_1')).toBe(true)
    expect(isNonBlocking('sofa.white_linen')).toBe(false)
  })
})
