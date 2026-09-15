// Adapter from the catalog & commerce spine (catalog-contract) into the canonical
// project domain (project-document). This is the seam the catalog contract was shaped
// for: a placeable variant plus its regional offer hydrates a ProjectSpecificationBinding.
// It is deliberately additive — it imports both contracts and changes neither.
//
// Two gates decide the binding's status honestly:
//   1. Placeability — only a `placeable` variant may back an exact/allowance line;
//      a non-placeable variant with a price becomes an `allowance`, otherwise `unresolved`.
//   2. Freshness — only a `current` EGP offer backs an `exact` line; anything older is
//      `stale` and is kept out of exact/current totals until re-priced.

import type { ProjectSpecificationBinding } from './project-document'
import {
  evaluatePlaceability,
  evaluateOfferFreshness,
  type PlaceabilityAssessment,
  type OfferFreshnessResult,
  type OfferFreshnessThresholds,
  type CatalogVariant,
  type CatalogOffer,
  type CatalogProductFamily,
  type CatalogManufacturer,
  type CatalogRetailer,
} from './catalog-contract'

export interface BindingFromCatalogInput {
  /** Stable binding id (caller-owned, e.g. derived from the graph node). */
  id: string
  /** The Pascal graph node this specification is bound to. */
  nodeId: string
  /** The graph revision the binding is valid at (drives stale invalidation upstream). */
  graphRevision: number
  variant: CatalogVariant
  family?: CatalogProductFamily | null
  manufacturer?: CatalogManufacturer | null
  retailer?: CatalogRetailer | null
  offer?: CatalogOffer | null
  quantity?: number
  unit?: string
  /** Reference time for freshness and timestamps; defaults to now. */
  now?: string | number | Date
  freshnessThresholds?: OfferFreshnessThresholds
  reviewedByActorId?: string
}

export interface CatalogBindingResult {
  binding: ProjectSpecificationBinding
  placeability: PlaceabilityAssessment
  freshness: OfferFreshnessResult | null
}

function mapStock(stock: CatalogOffer['stock']): NonNullable<NonNullable<ProjectSpecificationBinding['offer']>['stock']> {
  switch (stock) {
    case 'in-stock':
    case 'low-stock':
      return 'in-stock'
    case 'out-of-stock':
      return 'out-of-stock'
    default:
      return 'unknown'
  }
}

/**
 * Build a canonical ProjectSpecificationBinding from a catalog variant + offer.
 * The returned `placeability` and `freshness` are surfaced so callers can explain
 * the resulting status ("stale because the offer is 9 days old", etc.).
 */
export function bindingFromCatalog(input: BindingFromCatalogInput): CatalogBindingResult {
  const { id, nodeId, graphRevision, variant, family, manufacturer, retailer, offer } = input
  const now = input.now ?? new Date()
  const nowIso = new Date(now).toISOString()

  const placeability = evaluatePlaceability({ variant, family, manufacturer, offer })
  const freshness = offer ? evaluateOfferFreshness(offer, now, input.freshnessThresholds) : null

  // Only EGP-denominated prices can populate the EGP-typed binding offer.
  const hasEgpPrice = offer != null && offer.currency === 'EGP' && offer.price != null

  let status: ProjectSpecificationBinding['status']
  if (!placeability.procurementEligible) {
    status = hasEgpPrice ? 'allowance' : 'unresolved'
  } else if (!hasEgpPrice) {
    status = 'unresolved'
  } else {
    status = freshness!.freshness === 'current' ? 'exact' : 'stale'
  }

  const binding: ProjectSpecificationBinding = {
    id,
    nodeId,
    kind: 'product',
    status,
    graphRevision,
    label: variant.label,
    quantity: input.quantity ?? 1,
    unit: input.unit ?? 'each',
    identity: {
      manufacturer: manufacturer?.name,
      family: family?.name,
      variant: variant.label,
      sku: variant.variantCode,
      retailer: retailer?.name,
    },
    offer: offer
      ? {
          priceEgp: hasEgpPrice ? offer.price : null,
          stock: mapStock(offer.stock),
          leadTimeDays: offer.leadTimeDays ?? undefined,
          deliveryEgp: offer.delivery.fee,
          installationEgp: offer.installation.fee,
          asOf: offer.asOf,
          sourceUrl: offer.sourceUrl,
        }
      : undefined,
    provenance: {
      source: variant.provenance.source,
      reviewedByActorId: input.reviewedByActorId,
    },
    createdAt: nowIso,
    updatedAt: nowIso,
  }

  return { binding, placeability, freshness }
}
