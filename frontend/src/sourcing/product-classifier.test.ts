import { describe, it, expect, beforeEach } from 'vitest'
import { classifyProduct, proxyAssetFor, proxyForProduct } from './product-classifier'
import { _setCatalogForTest } from '../scene/asset-catalog'
import { KITCHEN_ASSETS } from '../scene/kitchen-assets'

describe('classifyProduct — title → archetype', () => {
  const cases: [string, string][] = [
    ['Nido Motion 3 Seater Sofa', 'sofa'],
    ['Nido Motion Corner Sofa', 'sofa'],
    ['Leather Recliner Armchair', 'armchair'],
    ['Set of 2 Dining Chairs', 'dining_chair'],
    ['Ergonomic Office Chair', 'office_chair'],
    ['Velvet Bar Stool', 'stool'],
    ['Accent Chair', 'armchair'],
    ['Wooden Dining Chair Oak', 'dining_chair'],
    ['Simple Wooden Chair', 'chair'],
    ['King Bed Frame with Headboard', 'bed'],
    ['3-Door Wardrobe', 'wardrobe'],
    ['Bedside Nightstand', 'nightstand'],
    ['Round Coffee Table', 'coffee_table'],
    ['6-Seater Dining Table', 'dining_table'],
    ['Nesting Side Table Set', 'side_table'],
    ['Study Desk', 'desk'],
    ['Console Table Sideboard', 'console'],
    ['TV Unit Media Stand', 'tv_unit'],
    ['Oak Bookcase', 'bookshelf'],
    ['Wall Shelf', 'shelf'],
    ['Handwoven Area Rug 160x230', 'rug'],
    ['Brass Floor Lamp', 'floor_lamp'],
    ['Ceramic Table Lamp', 'lamp'],
    ['Round Wall Mirror', 'mirror'],
    ['Framed Canvas Wall Art', 'art'],
    ['Faux Plant in Pot', 'plant'],
    ['Kitchen Island with Storage', 'island'],
    ['Wall Cabinet 60cm', 'wall_cabinet'],
    ['Tall Larder Unit', 'tall_cabinet'],
    ['Base Cabinet Cupboard', 'cabinet'],
    ['Bosch Refrigerator No-Frost', 'fridge'],
    ['Freestanding Cooker 4 Burner', 'cooker'],
    ['Built-in Dishwasher', 'dishwasher'],
  ]
  for (const [title, arch] of cases) {
    it(`"${title}" → ${arch}`, () => expect(classifyProduct(title)).toBe(arch))
  }

  it('returns unknown for non-furniture noise (bedding, bundles)', () => {
    expect(classifyProduct('Pinstripe Percale Duvet Cover Set')).toBe('unknown')
    expect(classifyProduct('King Bamboo Essential Set')).toBe('unknown')
    expect(classifyProduct('Premium Comfort Bundle')).toBe('unknown')
  })

  it('orders specific before general (island before cabinet, sofa before chair)', () => {
    expect(classifyProduct('Kitchen Island Cabinet')).toBe('island')
    expect(classifyProduct('Sofa Chair Combo')).toBe('sofa')
    expect(classifyProduct('Wall Cabinet Cupboard')).toBe('wall_cabinet')
  })
})

describe('proxyAssetFor — archetype → placeable asset', () => {
  beforeEach(() => {
    _setCatalogForTest([
      ...KITCHEN_ASSETS,
      { key: 'sofa.hero', name: 'Hero sofa', category: 'sofa', profile_tags: [], glb_url: 'sofa.glb', dimensions: { width: 2, depth: 0.9, height: 0.8 }, description: '' },
      { key: 'lamp.a', name: 'Lamp', category: 'lamp', profile_tags: [], glb_url: 'lamp.glb', dimensions: { width: 0.3, depth: 0.3, height: 0.5 }, description: '' },
    ])
  })

  it('resolves kitchen archetypes to the parametric units (always available)', () => {
    expect(proxyAssetFor('cabinet')?.key).toBe('cabinet.base')
    expect(proxyAssetFor('island')?.key).toBe('cabinet.island')
    expect(proxyAssetFor('fridge')?.key).toBe('appliance.fridge')
  })

  it('resolves a furniture archetype to a category GLB', () => {
    expect(proxyAssetFor('sofa')?.key).toBe('sofa.hero')
    expect(proxyForProduct('Grey 3 Seater Sofa')?.key).toBe('sofa.hero')
  })

  it('is null for unknown, and for a category with no asset', () => {
    expect(proxyAssetFor('unknown')).toBeNull()
    expect(proxyAssetFor('mirror')).toBeNull() // none seeded
  })

  it('prefers a curated proxy over a SAM-generated one (best-by-look)', () => {
    _setCatalogForTest([
      { key: 'bed.sam', name: 'SAM bed', category: 'bed', profile_tags: [], glb_url: 'a.glb', dimensions: { width: 1.6, depth: 2, height: 0.5 }, description: '', generated: true },
      { key: 'bed.curated', name: 'Curated bed', category: 'bed', profile_tags: [], glb_url: 'b.glb', dimensions: { width: 1.6, depth: 2, height: 0.5 }, description: '' },
    ])
    expect(proxyAssetFor('bed')?.key).toBe('bed.curated')
  })

  it('falls back to a SAM asset when no curated proxy exists for the category', () => {
    _setCatalogForTest([
      { key: 'desk.sam', name: 'SAM desk', category: 'desk', profile_tags: [], glb_url: 'd.glb', dimensions: { width: 1.2, depth: 0.6, height: 0.75 }, description: '', generated: true },
    ])
    expect(proxyAssetFor('desk')?.key).toBe('desk.sam')
  })

  it('pins lighting + bookcase archetypes to the clean curated web pulls', () => {
    // floor_lamps had no curated proxy (all SAM), the curated lamp pool was the wrong TYPE
    // for table lamps, and the only bookcase proxy was a featureless box — so these three
    // route to fixed keys regardless of catalog order (audit 2026-08-27).
    _setCatalogForTest([
      { key: 'floor_lamps.web_modern', name: 'Floor lamp', category: 'floor_lamps', profile_tags: [], glb_url: 'fl.glb', dimensions: { width: 0.4, depth: 0.4, height: 1.6 }, description: '' },
      { key: 'lamp.web_table', name: 'Table lamp', category: 'lamp', profile_tags: [], glb_url: 'tl.glb', dimensions: { width: 0.3, depth: 0.31, height: 0.46 }, description: '' },
      { key: 'shelf.web_bookcase', name: 'Bookcase', category: 'shelf', profile_tags: [], glb_url: 'bc.glb', dimensions: { width: 1.1, depth: 0.4, height: 2 }, description: '' },
      // decoys that must NOT win despite matching category
      { key: 'floor_lamps.sam', name: 'SAM floor lamp', category: 'floor_lamps', profile_tags: [], glb_url: 'x.glb', dimensions: { width: 0.4, depth: 0.4, height: 1.5 }, description: '', generated: true },
      { key: 'shelf.open', name: 'Open shelf', category: 'shelf', profile_tags: [], glb_url: 'y.glb', dimensions: { width: 0.9, depth: 0.4, height: 1.8 }, description: '' },
    ])
    expect(proxyForProduct('Brass Floor Lamp')?.key).toBe('floor_lamps.web_modern')
    expect(proxyForProduct('Ceramic Table Lamp')?.key).toBe('lamp.web_table')
    expect(proxyForProduct('Oak Bookcase')?.key).toBe('shelf.web_bookcase')
  })
})
