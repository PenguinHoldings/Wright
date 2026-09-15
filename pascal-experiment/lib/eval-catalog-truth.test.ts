import { describe, expect, it } from 'vitest'
import { scoreCatalogTruth } from './eval-catalog-truth'

const known = [
  { sku: 'ROCK-2ST-WHT', title: 'ROCKSJÖN 2-seat sofa, blekinge white', priceEgp: 12995 },
  { sku: 'POANG-ARM', title: 'POÄNG Armchair, walnut', priceEgp: 5495 },
]

describe('scoreCatalogTruth', () => {
  it('grounds claims that match a real SKU or title', () => {
    const result = scoreCatalogTruth([{ sku: 'ROCK-2ST-WHT', priceEgp: 12995 }, { title: 'POÄNG Armchair, walnut' }], known)
    expect(result.clean).toBe(true)
    expect(result.groundedCount).toBe(2)
    expect(result.groundedScore).toBe(1)
  })

  it('flags a hallucinated product that exists in no catalog row', () => {
    const result = scoreCatalogTruth([{ sku: 'MADE-UP-999', title: 'FLÖRPCH sofa', priceEgp: 9999 }], known)
    expect(result.hallucinatedCount).toBe(1)
    expect(result.clean).toBe(false)
    expect(result.groundedScore).toBe(0)
    expect(result.findings[0]!.kind).toBe('hallucinated')
  })

  it('flags a real product quoted at the wrong price', () => {
    const result = scoreCatalogTruth([{ sku: 'ROCK-2ST-WHT', priceEgp: 8000 }], known)
    expect(result.priceMismatchCount).toBe(1)
    expect(result.clean).toBe(false)
    // still maps to a real product, so groundedScore counts it as covered
    expect(result.groundedScore).toBe(1)
    expect(result.findings[0]).toMatchObject({ kind: 'price-mismatch', actualEgp: 12995, claimedEgp: 8000 })
  })

  it('honours a price tolerance', () => {
    const result = scoreCatalogTruth([{ sku: 'ROCK-2ST-WHT', priceEgp: 12990 }], known, { priceToleranceEgp: 10 })
    expect(result.clean).toBe(true)
  })

  it('scores an empty claim set as clean', () => {
    expect(scoreCatalogTruth([], known).clean).toBe(true)
    expect(scoreCatalogTruth([], known).groundedScore).toBe(1)
  })
})
