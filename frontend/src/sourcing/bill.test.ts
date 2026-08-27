import { describe, it, expect, beforeEach } from 'vitest'
import { parsePrice, fmtCompact, priceLine, linesTotal } from './finishes'
import { finishLines } from './quantities'
import { priceItem } from './bill'
import { _setCatalogForTest } from '../scene/asset-catalog'
import type { ItemNode, Scene } from '../scene/types'

const item = (over: Partial<ItemNode>): ItemNode => ({
  id: 'i', type: 'item', assetKey: 'sofa.generic', position: [0, 0], rotation: 0,
  dimensions: { width: 1, depth: 1, height: 1 }, ...over,
})

describe('priceItem — exact, no fuzzy guessing (pillar B)', () => {
  beforeEach(() => {
    _setCatalogForTest([
      { key: 'sofa.priced', name: 'Priced sofa', category: 'sofa', profile_tags: [], glb_url: '', dimensions: { width: 2, depth: 1, height: 1 }, description: '', price_egp: 5000, retailer: 'X', product_url: 'http://x/1' },
      { key: 'sofa.generic', name: 'Generic sofa', category: 'sofa', profile_tags: [], glb_url: '', dimensions: { width: 2, depth: 1, height: 1 }, description: '' },
    ])
  })

  it('prices a bound product exactly, and it wins over the asset', () => {
    const line = priceItem(item({ assetKey: 'sofa.priced', product: { title: 'Real sofa', price_egp: 7000, url: 'http://r/9', retailer: 'Retailer' } }))
    expect(line.price).toBe(7000)
    expect(line.unpriced).toBe(false)
    expect(line.name).toBe('Real sofa')
    expect(line.productUrl).toBe('http://r/9')
    expect(line.retailer).toBe('Retailer')
  })

  it('falls back to the asset price when the asset itself is a real product', () => {
    const line = priceItem(item({ assetKey: 'sofa.priced' }))
    expect(line.price).toBe(5000)
    expect(line.unpriced).toBe(false)
    expect(line.productUrl).toBe('http://x/1')
  })

  it('is honestly unpriced (never guessed) when nothing buyable is bound', () => {
    const line = priceItem(item({ assetKey: 'sofa.generic' }))
    expect(line.price).toBeNull()
    expect(line.unpriced).toBe(true)
    expect(line.name).toBe('Generic sofa')
  })

  it('treats a bound product with a null price as unpriced', () => {
    const line = priceItem(item({ assetKey: 'sofa.generic', product: { title: 'On-request sofa', price_egp: null, url: 'http://r/0', retailer: 'R' } }))
    expect(line.price).toBeNull()
    expect(line.unpriced).toBe(true)
    // but the commerce facts still bind (link/name shown)
    expect(line.productUrl).toBe('http://r/0')
  })
})

describe('finishes total — a bound tile flows an exact price end-to-end (B.3)', () => {
  // A scene with one bound floor and no finishes catalog loaded: only the bound line prices,
  // and it prices EXACTLY (area × per-m² price), so the finishes total is that exact figure —
  // proving scene → finishLines → priceLine → linesTotal carries the binding through.
  const scene = (): Scene => ({
    id: 's', name: 'T', lighting: 'soft_diffuse',
    walls: [{ id: 'w1', type: 'wall', start: [0, 0], end: [5, 0], height: 2.7, exterior: false, material: { name: 'white plaster', color: '#eee' } }],
    zones: [{
      id: 'z1', type: 'zone', name: 'Living', category: 'living',
      polygon: [[0, 0], [5, 0], [5, 4], [0, 4]], // 20 m²
      floorMaterial: { name: 'porcelain tile', color: '#999', product: { title: 'Pisa Grey', price_egp: 399, url: 'x', retailer: 'cleopatra_store', unit: 'm²' } },
    }],
    openings: [], items: [], annotations: [],
  } as unknown as Scene)

  it('finishes total equals the bound floor line, exact and not an estimate', () => {
    const lines = finishLines(scene())
    const floor = lines.find((l) => l.surfaces === 'floors')!
    const priced = lines.map((l) => priceLine(l, 'standard'))
    const floorPriced = priced.find((l) => l.surfaces === 'floors')!
    expect(floorPriced.bound).toBe(true)
    expect(floorPriced.cost).toBe(floor.qty * 399) // qty includes the 10% flooring waste
    // The unbound plaster wall stays unpriced without a catalog, so the total is just the tile.
    expect(linesTotal(priced)).toBe(floor.qty * 399)
  })
})

describe('parsePrice', () => {
  it('parses plain EGP price strings', () => {
    expect(parsePrice('EGP 12,500')).toBe(12500)
    expect(parsePrice('12,500 EGP')).toBe(12500)
    expect(parsePrice('LE 4900')).toBe(4900)
  })

  it('parses estimate-marked prices (~ prefix)', () => {
    expect(parsePrice('~EGP 64,900')).toBe(64900)
    expect(parsePrice('~ EGP 3,500')).toBe(3500)
  })

  it('parses bare numbers', () => {
    expect(parsePrice('7500')).toBe(7500)
    expect(parsePrice('7,500.50')).toBe(7500.5)
  })

  it('rejects foreign currencies — they must not pollute an EGP total', () => {
    expect(parsePrice('$1,299')).toBeNull()
    expect(parsePrice('USD 40')).toBeNull()
    expect(parsePrice('€899')).toBeNull()
    expect(parsePrice('£120')).toBeNull()
  })

  it('rejects empty/absent/garbage values', () => {
    expect(parsePrice(null)).toBeNull()
    expect(parsePrice(undefined)).toBeNull()
    expect(parsePrice('')).toBeNull()
    expect(parsePrice('Price on site')).toBeNull()
    expect(parsePrice('EGP')).toBeNull()
    expect(parsePrice('0')).toBeNull()
  })
})

describe('fmtCompact', () => {
  it('renders thousands as k', () => {
    expect(fmtCompact(512_400)).toBe('EGP 512k')
    expect(fmtCompact(1_000)).toBe('EGP 1k')
  })

  it('renders millions with one decimal below 10M', () => {
    expect(fmtCompact(1_240_000)).toBe('EGP 1.2M')
    expect(fmtCompact(12_400_000)).toBe('EGP 12M')
  })

  it('renders small amounts in full', () => {
    expect(fmtCompact(950)).toBe('EGP 950')
  })
})
