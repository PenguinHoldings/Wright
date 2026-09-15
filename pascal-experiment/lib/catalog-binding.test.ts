import { describe, expect, it } from 'vitest'
import { bindingFromCatalog } from './catalog-binding'
import type {
  CatalogVariant,
  CatalogOffer,
  CatalogProductFamily,
  CatalogManufacturer,
  CatalogRetailer,
  GeometrySource,
} from './catalog-contract'

const NOW = '2026-09-02T12:00:00.000Z'

const manufacturer: CatalogManufacturer = { id: 'mfr_ikea', name: 'IKEA', createdAt: NOW }
const retailer: CatalogRetailer = { id: 'ret_cairo', name: 'IKEA Cairo', region: 'EG', createdAt: NOW }
const family: CatalogProductFamily = { id: 'fam_sofa', manufacturerId: 'mfr_ikea', name: 'ROCKSJÖN', category: 'sofa', roomRoles: ['sofa'], directionAttributes: ['warm'], createdAt: NOW }

function variant(overrides: Partial<CatalogVariant> = {}): CatalogVariant {
  return {
    id: 'var_1', familyId: 'fam_sofa', variantCode: 'ROCK-2ST-WHT', label: 'ROCKSJÖN 2-seat, blekinge white',
    dimensions: { widthMm: 1420, depthMm: 770, heightMm: 800 },
    clearances: { frontMm: 600, backMm: 0, leftMm: 0, rightMm: 0, topMm: 0 },
    geometry: { assetKey: 'sofa.rocksjon', glbUrl: '/g.glb', source: 'vendor', dimensionsVerified: true },
    materialRefs: [], thumbnails: [], provenance: { source: 'ikea.com', rightsCleared: true },
    reviewStatus: 'approved', roomRoles: ['sofa'], budgetBand: { id: 'b1', rank: 1 },
    directionAttributes: ['warm'], maintenance: null, approvedAlternativeIds: [],
    createdAt: NOW, updatedAt: NOW, ...overrides,
  }
}

function offer(overrides: Partial<CatalogOffer> = {}): CatalogOffer {
  return {
    id: 'off_1', variantId: 'var_1', retailerId: 'ret_cairo', region: 'EG', currency: 'EGP', price: 12995,
    stock: 'in-stock', leadTimeDays: 7,
    delivery: { available: true, fee: 250, estimateDays: 5 },
    assembly: { required: true, providedByRetailer: false, fee: null },
    installation: { required: false, providedByRetailer: false, fee: null },
    sourceUrl: 'https://ikea.com/eg/rocksjon', asOf: NOW, ...overrides,
  }
}

const base = { id: 'bind_1', nodeId: 'node_9', graphRevision: 12, family, manufacturer, retailer, now: NOW }

describe('bindingFromCatalog', () => {
  it('binds a placeable variant with a current EGP offer as exact', () => {
    const { binding, placeability } = bindingFromCatalog({ ...base, variant: variant(), offer: offer() })
    expect(placeability.procurementEligible).toBe(true)
    expect(binding.status).toBe('exact')
    expect(binding.graphRevision).toBe(12)
    expect(binding.nodeId).toBe('node_9')
    expect(binding.identity).toMatchObject({ manufacturer: 'IKEA', family: 'ROCKSJÖN', sku: 'ROCK-2ST-WHT', retailer: 'IKEA Cairo' })
    expect(binding.offer).toMatchObject({ priceEgp: 12995, stock: 'in-stock', deliveryEgp: 250, asOf: NOW })
  })

  it('marks a placeable variant with a stale offer as stale, keeping it out of exact', () => {
    const { binding } = bindingFromCatalog({ ...base, variant: variant(), offer: offer({ asOf: '2026-08-01T12:00:00.000Z' }) })
    expect(binding.status).toBe('stale')
    expect(binding.offer?.priceEgp).toBe(12995)
  })

  it('downgrades non-placeable (generated geometry) but priced variants to an allowance', () => {
    const generated = variant({ geometry: { assetKey: 'sofa.gen', glbUrl: '/g.glb', source: 'generated' as GeometrySource, dimensionsVerified: false } })
    const { binding, placeability } = bindingFromCatalog({ ...base, variant: generated, offer: offer() })
    expect(placeability.procurementEligible).toBe(false)
    expect(binding.status).toBe('allowance')
  })

  it('treats a non-placeable variant with no offer as unresolved', () => {
    const generated = variant({ geometry: { assetKey: 'sofa.gen', glbUrl: '/g.glb', source: 'generated' as GeometrySource, dimensionsVerified: false } })
    const { binding } = bindingFromCatalog({ ...base, variant: generated, offer: null })
    expect(binding.status).toBe('unresolved')
    expect(binding.offer).toBeUndefined()
  })

  it('does not treat a non-EGP offer as an exact EGP price', () => {
    const { binding } = bindingFromCatalog({ ...base, variant: variant(), offer: offer({ currency: 'USD', price: 420 }) })
    expect(binding.status).toBe('unresolved')
    expect(binding.offer?.priceEgp).toBeNull()
  })
})
