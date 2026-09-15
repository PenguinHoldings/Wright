// Required-role coverage for a catalog package (plan §5: "Catalog expansion is ordered
// by required-role coverage for supported apartment packages, not total item count").
// Given the roles a package must fill and the catalog records that could fill them, this
// reports which roles have a procurement-eligible (placeable) option and which are gaps —
// the ordering signal for what to source next. Pure and additive; changes no contract.

import {
  evaluatePlaceability,
  type CatalogVariant,
  type CatalogProductFamily,
  type CatalogManufacturer,
  type CatalogOffer,
  type RoomRole,
} from './catalog-contract'

/** One catalog record considered for coverage: a variant with its placeability context. */
export interface CoverageCandidate {
  variant: CatalogVariant
  family?: CatalogProductFamily | null
  manufacturer?: CatalogManufacturer | null
  offer?: CatalogOffer | null
}

export interface RoleCoverage {
  role: RoomRole
  /** Records that fill this role and are procurement-eligible. */
  placeableCount: number
  /** Records that fill this role and can render but are not yet procurement-eligible. */
  previewCount: number
  /** True when at least one placeable option exists for the role. */
  covered: boolean
}

export interface CoverageReport {
  roles: RoleCoverage[]
  coveredRoles: number
  totalRoles: number
  /** Roles with no placeable option — the ordered work list for catalog sourcing. */
  gaps: RoomRole[]
  /** Roles with only preview (unverified/generated) options and no placeable one. */
  previewOnly: RoomRole[]
  complete: boolean
}

function fillsRole(variant: CatalogVariant, family: CatalogProductFamily | null | undefined, role: RoomRole): boolean {
  return variant.roomRoles.includes(role) || Boolean(family?.roomRoles.includes(role))
}

/**
 * Assess how completely a set of catalog records covers the required roles of a package.
 * A role is only `covered` when a record that fills it is `placeable` — preview-only
 * (generated/unverified) options never count as coverage, so they can preview an idea
 * without letting a package look ready to procure when it is not.
 */
export function assessRoleCoverage(requiredRoles: RoomRole[], candidates: CoverageCandidate[]): CoverageReport {
  const uniqueRoles = [...new Set(requiredRoles)]
  const roles: RoleCoverage[] = uniqueRoles.map((role) => {
    let placeableCount = 0
    let previewCount = 0
    for (const candidate of candidates) {
      if (!fillsRole(candidate.variant, candidate.family, role)) continue
      const assessment = evaluatePlaceability(candidate)
      if (assessment.procurementEligible) placeableCount += 1
      else if (assessment.canPreview) previewCount += 1
    }
    return { role, placeableCount, previewCount, covered: placeableCount > 0 }
  })
  const gaps = roles.filter((entry) => !entry.covered).map((entry) => entry.role)
  const previewOnly = roles.filter((entry) => !entry.covered && entry.previewCount > 0).map((entry) => entry.role)
  const coveredRoles = roles.filter((entry) => entry.covered).length
  return {
    roles,
    coveredRoles,
    totalRoles: uniqueRoles.length,
    gaps,
    previewOnly,
    complete: uniqueRoles.length > 0 && gaps.length === 0,
  }
}
