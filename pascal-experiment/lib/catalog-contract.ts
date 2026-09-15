// Canonical catalog and commerce spine (design-to-delivery plan §5).
//
// This module is the data/logic contract that sits *upstream* of the project
// domain document. A catalog row only earns a place in the procurement bill once
// it clears the placeability gate below; until then it is a discovery record or a
// preview-only concept. The project domain (`project-document.ts`) binds a
// placeable variant into a `ProjectSpecificationBinding`; nothing here touches the
// graph, the network, or React — it is pure entities plus pure predicates.

/** Millimetre bounding box for a variant. Kept distinct from the metric graph
 *  `dimensions` on Pascal item nodes so exact catalog measurements never round. */
export interface CatalogDimensions {
  widthMm: number
  depthMm: number
  heightMm: number
}

/** Clearance a variant needs around its bounding box to be installed/used. */
export interface InstallationClearances {
  frontMm: number
  backMm: number
  leftMm: number
  rightMm: number
  topMm: number
}

/** Where a variant's geometry came from. Only vendor/scanned/measured geometry can
 *  become procurement-eligible; `generated` geometry may preview an unavailable item
 *  but must never silently enter the bill. */
export type GeometrySource = 'vendor' | 'scanned' | 'measured' | 'generated'

export interface GeometryAsset {
  assetKey: string
  glbUrl: string
  source: GeometrySource
  /** True only when the mesh has been checked against the exact catalog dimensions. */
  dimensionsVerified: boolean
}

export interface ThumbnailAsset {
  url: string
  kind: 'hero' | 'detail' | 'in-situ'
}

/** Rights/provenance for a catalog record. `rightsCleared` gates procurement use. */
export interface RightsProvenance {
  source: string
  license?: string
  attribution?: string
  rightsCleared: boolean
  reviewedByActorId?: string
}

/** Visual-QA review status for a variant's geometry and imagery. */
export type ReviewStatus = 'unreviewed' | 'in-review' | 'approved' | 'rejected'

/** A homeowner-facing role a variant can fill (sofa, dining-table, wardrobe, …).
 *  Roles are package-defined and open-ended, so this stays a string alias rather
 *  than a closed union — required-role coverage is a catalog-package concern. */
export type RoomRole = string

/** Opaque budget band. Bands are intentionally unnamed and ranked by ordinal only;
 *  artificial economy/premium labels must not stand in for missing quote evidence. */
export interface BudgetBandRef {
  id: string
  rank: number
  label?: string
}

export interface MaintenanceProfile {
  level: 'low' | 'moderate' | 'high'
  notes?: string
}

export interface CatalogManufacturer {
  id: string
  name: string
  country?: string
  createdAt: string
}

export interface CatalogRetailer {
  id: string
  name: string
  region: string
  url?: string
  createdAt: string
}

export interface CatalogProductFamily {
  id: string
  manufacturerId: string
  name: string
  category: string
  roomRoles: RoomRole[]
  directionAttributes: string[]
  createdAt: string
}

export interface CatalogVariant {
  id: string
  familyId: string
  variantCode: string
  label: string
  dimensions: CatalogDimensions
  clearances: InstallationClearances
  geometry: GeometryAsset | null
  /** Library material refs (`library:<id>` from `wright-material-library`). */
  materialRefs: string[]
  thumbnails: ThumbnailAsset[]
  provenance: RightsProvenance
  reviewStatus: ReviewStatus
  roomRoles: RoomRole[]
  budgetBand: BudgetBandRef | null
  directionAttributes: string[]
  maintenance: MaintenanceProfile | null
  /** Curated substitutes vetted for this variant; still re-checked at bind time. */
  approvedAlternativeIds: string[]
  createdAt: string
  updatedAt: string
}

export type OfferStock = 'in-stock' | 'low-stock' | 'out-of-stock' | 'made-to-order' | 'unknown'

/** A retailer's regional offer for a variant. Mirrors the shape of
 *  `ProjectSpecificationBinding.offer` so a bound offer can hydrate a binding. */
export interface CatalogOffer {
  id: string
  variantId: string
  retailerId: string
  region: string
  currency: string
  price: number | null
  stock: OfferStock
  leadTimeDays: number | null
  delivery: { available: boolean; fee: number | null; estimateDays: number | null }
  assembly: { required: boolean; providedByRetailer: boolean; fee: number | null }
  installation: { required: boolean; providedByRetailer: boolean; fee: number | null }
  sourceUrl?: string
  asOf: string
}

// ---------------------------------------------------------------------------
// Placeability gate
// ---------------------------------------------------------------------------

/** The six gates a variant must clear to become procurement-eligible. */
export type PlaceabilityGate = 'identity' | 'variant' | 'dimensions' | 'geometry' | 'visual-qa' | 'provenance'

/** Explicit lifecycle state — never a scatter of booleans.
 *  - `discovery`: no usable geometry; cannot even render.
 *  - `preview`: renders (real or generated geometry) but not procurement-eligible.
 *  - `placeable`: verified geometry and every gate passes; safe for the bill. */
export type PlaceabilityState = 'discovery' | 'preview' | 'placeable'

export interface PlaceabilityCheck {
  gate: PlaceabilityGate
  passed: boolean
  reason?: string
}

export interface PlaceabilityAssessment {
  state: PlaceabilityState
  procurementEligible: boolean
  canPreview: boolean
  checks: PlaceabilityCheck[]
  failures: PlaceabilityCheck[]
}

export interface PlaceabilityInput {
  variant: CatalogVariant
  family?: CatalogProductFamily | null
  manufacturer?: CatalogManufacturer | null
  offer?: CatalogOffer | null
}

function check(gate: PlaceabilityGate, passed: boolean, reason?: string): PlaceabilityCheck {
  return passed ? { gate, passed } : { gate, passed, reason }
}

function positiveDimensions(dimensions: CatalogDimensions): boolean {
  return [dimensions.widthMm, dimensions.depthMm, dimensions.heightMm]
    .every((value) => Number.isFinite(value) && value > 0)
}

/**
 * Assess whether a variant may be placed and procured. A variant becomes
 * `placeable` only when identity, variant record, dimensions, geometry, visual QA,
 * and provenance all pass; verified non-generated geometry is required. Anything
 * with renderable geometry but a failing gate stays `preview`; anything without
 * geometry is a `discovery` record.
 */
export function evaluatePlaceability(input: PlaceabilityInput): PlaceabilityAssessment {
  const { variant, family, manufacturer, offer } = input
  const familyMatches = !family || family.id === variant.familyId
  const geometry = variant.geometry

  const checks: PlaceabilityCheck[] = [
    check(
      'identity',
      Boolean(manufacturer?.id) && Boolean(family?.id) && Boolean(offer?.retailerId) && variant.variantCode.trim().length > 0,
      'Needs a manufacturer, product family, retailer offer, and variant code.',
    ),
    check(
      'variant',
      variant.id.trim().length > 0 && variant.familyId.trim().length > 0 && familyMatches,
      'Variant must reference the family it belongs to.',
    ),
    check('dimensions', positiveDimensions(variant.dimensions), 'Exact positive dimensions are required.'),
    check(
      'geometry',
      geometry !== null && geometry.source !== 'generated' && geometry.dimensionsVerified,
      'Needs verified vendor/scanned/measured geometry (generated geometry is preview-only).',
    ),
    check('visual-qa', variant.reviewStatus === 'approved', 'Visual QA review must be approved.'),
    check(
      'provenance',
      variant.provenance.rightsCleared && variant.provenance.source.trim().length > 0,
      'Rights must be cleared with a recorded source.',
    ),
  ]

  const failures = checks.filter((entry) => !entry.passed)
  const canPreview = geometry !== null
  const state: PlaceabilityState = !canPreview ? 'discovery' : failures.length === 0 ? 'placeable' : 'preview'
  return { state, procurementEligible: state === 'placeable', canPreview, checks, failures }
}

/** Convenience predicate for the procurement gate. */
export function isPlaceable(input: PlaceabilityInput): boolean {
  return evaluatePlaceability(input).procurementEligible
}

// ---------------------------------------------------------------------------
// Offer freshness
// ---------------------------------------------------------------------------

/** Freshness parallels the domain's exact/estimated/stale distinction:
 *  `current` ≈ exact, `aging` ≈ estimated, `stale` ≈ must be re-priced. */
export type OfferFreshness = 'current' | 'aging' | 'stale'

export interface OfferFreshnessThresholds {
  currentWithinHours: number
  staleAfterHours: number
}

export const DEFAULT_OFFER_FRESHNESS: OfferFreshnessThresholds = {
  currentWithinHours: 24,
  staleAfterHours: 24 * 7,
}

export interface OfferFreshnessResult {
  freshness: OfferFreshness
  ageHours: number | null
}

/**
 * Classify how current an offer's price/stock snapshot is. An unparseable or
 * missing timestamp is treated as `stale` (a re-price is required), mirroring how
 * the domain contract rejects invalid offer timestamps.
 */
export function evaluateOfferFreshness(
  offer: Pick<CatalogOffer, 'asOf'>,
  now: string | number | Date = new Date(),
  thresholds: OfferFreshnessThresholds = DEFAULT_OFFER_FRESHNESS,
): OfferFreshnessResult {
  const asOf = Date.parse(offer.asOf)
  if (!Number.isFinite(asOf)) return { freshness: 'stale', ageHours: null }
  const nowMs = now instanceof Date ? now.getTime() : typeof now === 'number' ? now : Date.parse(now)
  if (!Number.isFinite(nowMs)) return { freshness: 'stale', ageHours: null }
  const ageHours = (nowMs - asOf) / 3_600_000
  const freshness: OfferFreshness =
    ageHours <= thresholds.currentWithinHours ? 'current' : ageHours >= thresholds.staleAfterHours ? 'stale' : 'aging'
  return { freshness, ageHours }
}

// ---------------------------------------------------------------------------
// Substitution constraint check
// ---------------------------------------------------------------------------

export type SubstitutionConstraintKind = 'role' | 'envelope' | 'clearance' | 'budget-band' | 'direction'

export interface SubstitutionFailure {
  constraint: SubstitutionConstraintKind
  message: string
}

export interface SubstitutionCheck {
  ok: boolean
  failures: SubstitutionFailure[]
}

export interface SubstitutionOptions {
  /** Role(s) the substitute must fill. Defaults to every role of the bound variant. */
  requiredRoles?: RoomRole[]
  /** Millimetres the candidate may exceed the bound envelope on any axis. */
  dimensionToleranceMm?: number
  /** Highest budget-band rank the candidate may occupy. Defaults to the bound band. */
  maxBudgetRank?: number
  /** Direction attributes the candidate must carry. Defaults to the bound attributes. */
  requiredDirectionAttributes?: string[]
  /** Direction attributes the candidate must not carry. */
  excludedDirectionAttributes?: string[]
}

function fail(constraint: SubstitutionConstraintKind, message: string): SubstitutionFailure {
  return { constraint, message }
}

/**
 * Validate a candidate substitute against the bound variant. Mirrors the structured
 * result style of `project-transaction.ts`: every violated constraint is named, so
 * the caller can surface exactly why a substitution was refused. The bound variant
 * supplies defaults for role, envelope, budget band, and direction; `options`
 * overrides them where the specifier has explicit intent.
 */
export function checkSubstitution(
  bound: CatalogVariant,
  candidate: CatalogVariant,
  options: SubstitutionOptions = {},
): SubstitutionCheck {
  const failures: SubstitutionFailure[] = []

  // Role: the substitute must fill every required role.
  const requiredRoles = options.requiredRoles ?? bound.roomRoles
  const missingRoles = requiredRoles.filter((role) => !candidate.roomRoles.includes(role))
  if (missingRoles.length) failures.push(fail('role', `Candidate does not fill role(s): ${missingRoles.join(', ')}.`))

  // Envelope: the substitute must not outgrow the space the bound variant held.
  const tolerance = options.dimensionToleranceMm ?? 0
  const oversized = (['widthMm', 'depthMm', 'heightMm'] as const).filter(
    (axis) => candidate.dimensions[axis] > bound.dimensions[axis] + tolerance,
  )
  if (oversized.length) failures.push(fail('envelope', `Candidate exceeds the bound envelope on: ${oversized.join(', ')}.`))

  // Clearance: the substitute must need no more clearance than was reserved.
  const tightClearances = (['frontMm', 'backMm', 'leftMm', 'rightMm', 'topMm'] as const).filter(
    (side) => candidate.clearances[side] > bound.clearances[side] + tolerance,
  )
  if (tightClearances.length) failures.push(fail('clearance', `Candidate needs more clearance on: ${tightClearances.join(', ')}.`))

  // Budget band: the substitute must not exceed the allowed rank.
  const maxRank = options.maxBudgetRank ?? bound.budgetBand?.rank
  if (maxRank !== undefined) {
    if (!candidate.budgetBand) failures.push(fail('budget-band', 'Candidate has no budget band to compare against.'))
    else if (candidate.budgetBand.rank > maxRank) {
      failures.push(fail('budget-band', `Candidate band rank ${candidate.budgetBand.rank} exceeds allowed ${maxRank}.`))
    }
  }

  // Direction: the substitute must carry required attributes and none of the excluded.
  const requiredAttributes = options.requiredDirectionAttributes ?? bound.directionAttributes
  const missingAttributes = requiredAttributes.filter((attribute) => !candidate.directionAttributes.includes(attribute))
  if (missingAttributes.length) {
    failures.push(fail('direction', `Candidate is missing direction attribute(s): ${missingAttributes.join(', ')}.`))
  }
  const excludedAttributes = (options.excludedDirectionAttributes ?? []).filter((attribute) =>
    candidate.directionAttributes.includes(attribute),
  )
  if (excludedAttributes.length) {
    failures.push(fail('direction', `Candidate carries excluded direction attribute(s): ${excludedAttributes.join(', ')}.`))
  }

  return { ok: failures.length === 0, failures }
}
