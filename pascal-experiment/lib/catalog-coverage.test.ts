import { describe, expect, it } from 'vitest'
import { assessRoleCoverage, type CoverageCandidate } from './catalog-coverage'
import type { CatalogVariant, CatalogOffer, CatalogProductFamily, CatalogManufacturer, GeometrySource, RoomRole } from './catalog-contract'

const NOW = '2026-09-02T12:00:00.000Z'
const manufacturer: CatalogManufacturer = { id: 'mfr', name: 'IKEA', createdAt: NOW }

function family(id: string, roles: RoomRole[]): CatalogProductFamily {
  return { id, manufacturerId: 'mfr', name: id, category: 'furniture', roomRoles: roles, directionAttributes: [], createdAt: NOW }
}

function variant(id: string, roles: RoomRole[], source: GeometrySource = 'vendor'): CatalogVariant {
  return {
    id, familyId: `fam_${id}`, variantCode: `${id}-01`, label: id,
    dimensions: { widthMm: 1000, depthMm: 800, heightMm: 800 },
    clearances: { frontMm: 500, backMm: 0, leftMm: 0, rightMm: 0, topMm: 0 },
    geometry: { assetKey: id, glbUrl: '/g.glb', source, dimensionsVerified: source !== 'generated' },
    materialRefs: [], thumbnails: [], provenance: { source: 'ikea.com', rightsCleared: true },
    reviewStatus: 'approved', roomRoles: roles, budgetBand: { id: 'b1', rank: 1 },
    directionAttributes: [], maintenance: null, approvedAlternativeIds: [], createdAt: NOW, updatedAt: NOW,
  }
}

function offer(variantId: string): CatalogOffer {
  return {
    id: `off_${variantId}`, variantId, retailerId: 'ret', region: 'EG', currency: 'EGP', price: 1000,
    stock: 'in-stock', leadTimeDays: 7,
    delivery: { available: true, fee: 100, estimateDays: 5 },
    assembly: { required: false, providedByRetailer: false, fee: null },
    installation: { required: false, providedByRetailer: false, fee: null },
    asOf: NOW,
  }
}

function candidate(id: string, roles: RoomRole[], source: GeometrySource = 'vendor'): CoverageCandidate {
  const v = variant(id, roles, source)
  return { variant: v, family: family(v.familyId, roles), manufacturer, offer: offer(id) }
}

describe('assessRoleCoverage', () => {
  it('counts a role covered only when a placeable option fills it', () => {
    const report = assessRoleCoverage(['sofa', 'armchair', 'rug'], [
      candidate('sofa1', ['sofa']),
      candidate('armchair1', ['armchair'], 'generated'), // preview-only, not placeable
    ])
    expect(report.totalRoles).toBe(3)
    expect(report.coveredRoles).toBe(1)
    expect(report.gaps.sort()).toEqual(['armchair', 'rug'])
    expect(report.previewOnly).toEqual(['armchair']) // renders but not procurement-eligible
    expect(report.complete).toBe(false)
    const sofa = report.roles.find((r) => r.role === 'sofa')!
    expect(sofa.covered).toBe(true)
    expect(sofa.placeableCount).toBe(1)
    const armchair = report.roles.find((r) => r.role === 'armchair')!
    expect(armchair.covered).toBe(false)
    expect(armchair.previewCount).toBe(1)
  })

  it('is complete when every required role has a placeable option', () => {
    const report = assessRoleCoverage(['sofa', 'rug'], [candidate('sofa1', ['sofa']), candidate('rug1', ['rug'])])
    expect(report.complete).toBe(true)
    expect(report.gaps).toEqual([])
  })

  it('matches a role supplied through the product family', () => {
    const cand = candidate('multi', ['seating'])
    cand.variant.roomRoles = [] // role only present on the family
    const report = assessRoleCoverage(['seating'], [cand])
    expect(report.complete).toBe(true)
  })

  it('deduplicates repeated required roles', () => {
    const report = assessRoleCoverage(['sofa', 'sofa'], [candidate('sofa1', ['sofa'])])
    expect(report.totalRoles).toBe(1)
  })
})
