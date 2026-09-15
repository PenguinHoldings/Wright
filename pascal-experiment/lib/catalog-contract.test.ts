import { describe, expect, it } from 'vitest'
import {
  checkSubstitution,
  DEFAULT_OFFER_FRESHNESS,
  evaluateOfferFreshness,
  evaluatePlaceability,
  isPlaceable,
  type CatalogManufacturer,
  type CatalogOffer,
  type CatalogProductFamily,
  type CatalogVariant,
} from './catalog-contract'

const createdAt = '2026-09-02T10:00:00.000Z'

const manufacturer: CatalogManufacturer = { id: 'mfr-1', name: 'Cairo Woodworks', createdAt }

const family: CatalogProductFamily = {
  id: 'family-sofa', manufacturerId: 'mfr-1', name: 'Nile 3-seat sofa', category: 'seating',
  roomRoles: ['sofa'], directionAttributes: ['warm-minimal'], createdAt,
}

function variant(overrides: Partial<CatalogVariant> = {}): CatalogVariant {
  return {
    id: 'variant-1', familyId: 'family-sofa', variantCode: 'NILE-3S-LINEN', label: 'Nile 3-seat, linen',
    dimensions: { widthMm: 2100, depthMm: 950, heightMm: 850 },
    clearances: { frontMm: 700, backMm: 50, leftMm: 100, rightMm: 100, topMm: 0 },
    geometry: { assetKey: 'nile-3s', glbUrl: 'https://cdn.test/nile-3s.glb', source: 'vendor', dimensionsVerified: true },
    materialRefs: ['library:wright-light-oak'], thumbnails: [{ url: 'https://cdn.test/nile.jpg', kind: 'hero' }],
    provenance: { source: 'Cairo Woodworks catalog', license: 'vendor-supplied', rightsCleared: true },
    reviewStatus: 'approved', roomRoles: ['sofa'], budgetBand: { id: 'band-2', rank: 2 },
    directionAttributes: ['warm-minimal'], maintenance: { level: 'low' }, approvedAlternativeIds: [],
    createdAt, updatedAt: createdAt, ...overrides,
  }
}

function offer(overrides: Partial<CatalogOffer> = {}): CatalogOffer {
  return {
    id: 'offer-1', variantId: 'variant-1', retailerId: 'retailer-1', region: 'EG-C', currency: 'EGP',
    price: 42_000, stock: 'in-stock', leadTimeDays: 14,
    delivery: { available: true, fee: 500, estimateDays: 5 },
    assembly: { required: true, providedByRetailer: true, fee: 0 },
    installation: { required: false, providedByRetailer: false, fee: null },
    sourceUrl: 'https://retailer.test/nile', asOf: createdAt, ...overrides,
  }
}

describe('placeability gate', () => {
  it('marks a fully-passing variant placeable and procurement-eligible', () => {
    const assessment = evaluatePlaceability({ variant: variant(), family, manufacturer, offer: offer() })
    expect(assessment.state).toBe('placeable')
    expect(assessment.procurementEligible).toBe(true)
    expect(assessment.canPreview).toBe(true)
    expect(assessment.failures).toEqual([])
    expect(isPlaceable({ variant: variant(), family, manufacturer, offer: offer() })).toBe(true)
  })

  it('treats a geometry-less row as a discovery record, not preview or placeable', () => {
    const assessment = evaluatePlaceability({ variant: variant({ geometry: null }), family, manufacturer, offer: offer() })
    expect(assessment.state).toBe('discovery')
    expect(assessment.canPreview).toBe(false)
    expect(assessment.procurementEligible).toBe(false)
    expect(assessment.failures.map((entry) => entry.gate)).toContain('geometry')
  })

  it('lets generated geometry preview but never enter procurement', () => {
    const generated = variant({
      geometry: { assetKey: 'gen', glbUrl: 'https://cdn.test/gen.glb', source: 'generated', dimensionsVerified: false },
    })
    const assessment = evaluatePlaceability({ variant: generated, family, manufacturer, offer: offer() })
    expect(assessment.state).toBe('preview')
    expect(assessment.canPreview).toBe(true)
    expect(assessment.procurementEligible).toBe(false)
    expect(assessment.failures.map((entry) => entry.gate)).toEqual(['geometry'])
  })

  it('holds unreviewed and rights-unclear variants at preview', () => {
    const assessment = evaluatePlaceability({
      variant: variant({ reviewStatus: 'in-review', provenance: { source: '', rightsCleared: false } }),
      family, manufacturer, offer: offer(),
    })
    expect(assessment.state).toBe('preview')
    expect(assessment.failures.map((entry) => entry.gate)).toEqual(['visual-qa', 'provenance'])
  })

  it('fails identity when the retailer offer is absent', () => {
    const assessment = evaluatePlaceability({ variant: variant(), family, manufacturer, offer: null })
    expect(assessment.state).toBe('preview')
    expect(assessment.failures.map((entry) => entry.gate)).toContain('identity')
  })
})

describe('offer freshness', () => {
  it('classifies a just-captured offer as current', () => {
    const result = evaluateOfferFreshness(offer({ asOf: '2026-09-02T09:00:00.000Z' }), '2026-09-02T10:00:00.000Z')
    expect(result.freshness).toBe('current')
    expect(result.ageHours).toBeCloseTo(1)
  })

  it('classifies a several-day-old offer as aging and a week-old one as stale', () => {
    expect(evaluateOfferFreshness(offer({ asOf: '2026-08-30T10:00:00.000Z' }), '2026-09-02T10:00:00.000Z').freshness).toBe('aging')
    expect(evaluateOfferFreshness(offer({ asOf: '2026-08-24T10:00:00.000Z' }), '2026-09-02T10:00:00.000Z').freshness).toBe('stale')
  })

  it('treats an unparseable timestamp as stale with no age', () => {
    const result = evaluateOfferFreshness(offer({ asOf: 'not-a-date' }))
    expect(result).toEqual({ freshness: 'stale', ageHours: null })
  })

  it('exposes tunable thresholds', () => {
    expect(DEFAULT_OFFER_FRESHNESS.staleAfterHours).toBe(168)
    const tight = evaluateOfferFreshness(offer({ asOf: '2026-09-02T08:00:00.000Z' }), '2026-09-02T10:00:00.000Z', {
      currentWithinHours: 1, staleAfterHours: 2,
    })
    expect(tight.freshness).toBe('stale')
  })
})

describe('substitution constraint check', () => {
  const bound = variant()

  it('accepts a same-role, in-envelope, in-band, on-direction candidate', () => {
    const candidate = variant({
      id: 'variant-2', variantCode: 'NILE-3S-BOUCLE',
      dimensions: { widthMm: 2050, depthMm: 950, heightMm: 840 },
    })
    expect(checkSubstitution(bound, candidate)).toEqual({ ok: true, failures: [] })
  })

  it('names every violated constraint', () => {
    const candidate = variant({
      id: 'variant-3', variantCode: 'ARM-CHAIR',
      roomRoles: ['occasional-seating'],
      dimensions: { widthMm: 2400, depthMm: 1050, heightMm: 900 },
      clearances: { frontMm: 900, backMm: 50, leftMm: 100, rightMm: 100, topMm: 0 },
      budgetBand: { id: 'band-4', rank: 4 },
      directionAttributes: ['high-gloss'],
    })
    const result = checkSubstitution(bound, candidate)
    expect(result.ok).toBe(false)
    expect(result.failures.map((entry) => entry.constraint)).toEqual([
      'role', 'envelope', 'clearance', 'budget-band', 'direction',
    ])
  })

  it('honours explicit option overrides', () => {
    const candidate = variant({
      id: 'variant-4', variantCode: 'NILE-3S-WIDE',
      dimensions: { widthMm: 2200, depthMm: 950, heightMm: 850 },
      budgetBand: { id: 'band-3', rank: 3 },
      directionAttributes: ['warm-minimal', 'high-gloss'],
    })
    // Wider envelope tolerance and higher band admit the candidate...
    expect(checkSubstitution(bound, candidate, { dimensionToleranceMm: 150, maxBudgetRank: 3 }).ok).toBe(true)
    // ...but an excluded attribute still refuses it.
    const refused = checkSubstitution(bound, candidate, {
      dimensionToleranceMm: 150, maxBudgetRank: 3, excludedDirectionAttributes: ['high-gloss'],
    })
    expect(refused.ok).toBe(false)
    expect(refused.failures.map((entry) => entry.constraint)).toEqual(['direction'])
  })

  it('flags a candidate with no budget band when a rank constraint applies', () => {
    const candidate = variant({ id: 'variant-5', variantCode: 'NO-BAND', budgetBand: null })
    const result = checkSubstitution(bound, candidate)
    expect(result.failures.map((entry) => entry.constraint)).toContain('budget-band')
  })
})
