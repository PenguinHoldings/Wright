import { describe, it, expect } from 'vitest'
import { priceLine } from './finishes'
import type { FinishLine } from './quantities'

const floorLine = (over: Partial<FinishLine> = {}): FinishLine => ({
  material: 'porcelain tile', surfaces: 'floors', where: 'Living Room',
  areaM2: 20, qty: 22, unit: 'm²', ...over,
})

describe('priceLine — bound real product (B.3)', () => {
  it('prices a bound tile exactly: qty × per-m² price, not an estimate', () => {
    const line = floorLine({
      product: { title: 'Pisa Grey', price_egp: 399, url: 'https://x', retailer: 'cleopatra_store', unit: 'm²' },
    })
    const priced = priceLine(line, 'standard')
    expect(priced.cost).toBe(22 * 399)
    expect(priced.bound).toBe(true)
    expect(priced.estimate).toBe(false)
  })

  it('a bound product wins over the graded estimate regardless of grade', () => {
    const line = floorLine({
      product: { title: 'Pisa Grey', price_egp: 399, url: 'https://x', retailer: 'cleopatra_store', unit: 'm²' },
    })
    // Same fixed cost across grades — a bound line does not flex with the grade switch.
    expect(priceLine(line, 'economy').cost).toBe(priceLine(line, 'premium').cost)
  })

  it('a bound product with a null price does not claim a cost (stays unpriced)', () => {
    const line = floorLine({
      product: { title: 'No-price tile', price_egp: null, url: 'https://x', retailer: 'cleopatra_store', unit: 'm²' },
    })
    const priced = priceLine(line, 'standard')
    // Falls through to the graded list (empty in tests) → unpriced, not bound.
    expect(priced.bound).toBeUndefined()
    expect(priced.cost).toBeUndefined()
  })

  it('an unbound line still returns (unpriced without a finishes catalog)', () => {
    const priced = priceLine(floorLine(), 'standard')
    expect(priced.bound).toBeUndefined()
    expect(priced.cost).toBeUndefined()
  })
})
