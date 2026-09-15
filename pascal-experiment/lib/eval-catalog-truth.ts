// Catalog-truth scorer (plan §4 evaluation: a model/provider change "must outperform the
// current route on the fixed suite without increasing hallucinated commerce facts"; §5:
// "Wright does not silently imply ... facts"). Given the product references a resolver claims
// to have used and the real catalog, this flags any reference that does not exist (a
// hallucinated product) or that misstates a real product's price. It is the gate that keeps
// invented commerce facts out of a proposal. Pure — it scores, it changes nothing.

export interface ClaimedProductRef {
  /** What the resolver said it used. At least one of sku/title should be present. */
  sku?: string
  title?: string
  priceEgp?: number | null
}

export interface KnownProduct {
  sku: string
  title: string
  priceEgp: number | null
}

export type CatalogTruthFinding =
  | { ref: ClaimedProductRef; kind: 'grounded'; matchedSku: string }
  | { ref: ClaimedProductRef; kind: 'hallucinated'; reason: string }
  | { ref: ClaimedProductRef; kind: 'price-mismatch'; matchedSku: string; claimedEgp: number; actualEgp: number | null }

export interface CatalogTruthResult {
  findings: CatalogTruthFinding[]
  total: number
  groundedCount: number
  hallucinatedCount: number
  priceMismatchCount: number
  /** Fraction of claims that map to a real product (mismatched-price still counts as grounded). */
  groundedScore: number
  /** True only when every claim is grounded AND no price is misstated. */
  clean: boolean
}

function normalize(text: string): string {
  return text.toLowerCase().replace(/\s+/g, ' ').trim()
}

export interface CatalogTruthOptions {
  /** Absolute EGP tolerance before a price counts as misstated. Default 0 (exact). */
  priceToleranceEgp?: number
}

export function scoreCatalogTruth(
  claimed: ClaimedProductRef[],
  known: KnownProduct[],
  options: CatalogTruthOptions = {},
): CatalogTruthResult {
  const tolerance = options.priceToleranceEgp ?? 0
  const bySku = new Map(known.map((product) => [product.sku.toLowerCase(), product]))
  const byTitle = new Map(known.map((product) => [normalize(product.title), product]))

  const findings: CatalogTruthFinding[] = claimed.map((ref) => {
    const match =
      (ref.sku ? bySku.get(ref.sku.toLowerCase()) : undefined) ??
      (ref.title ? byTitle.get(normalize(ref.title)) : undefined)
    if (!match) {
      return { ref, kind: 'hallucinated', reason: 'No catalog product matches this SKU or title.' }
    }
    if (ref.priceEgp != null && match.priceEgp != null && Math.abs(ref.priceEgp - match.priceEgp) > tolerance) {
      return { ref, kind: 'price-mismatch', matchedSku: match.sku, claimedEgp: ref.priceEgp, actualEgp: match.priceEgp }
    }
    return { ref, kind: 'grounded', matchedSku: match.sku }
  })

  const groundedCount = findings.filter((f) => f.kind === 'grounded').length
  const priceMismatchCount = findings.filter((f) => f.kind === 'price-mismatch').length
  const hallucinatedCount = findings.filter((f) => f.kind === 'hallucinated').length
  const total = claimed.length
  return {
    findings,
    total,
    groundedCount,
    hallucinatedCount,
    priceMismatchCount,
    // A price-mismatch still maps to a real product, so it is "grounded" for coverage but not "clean".
    groundedScore: total === 0 ? 1 : (groundedCount + priceMismatchCount) / total,
    clean: hallucinatedCount === 0 && priceMismatchCount === 0,
  }
}
