import { describe, it, expect, beforeEach } from 'vitest'
import { parsePrice, fmtCompact } from './finishes'
import { priceItem } from './bill'
import { _setCatalogForTest } from '../scene/asset-catalog'
import type { ItemNode } from '../scene/types'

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
