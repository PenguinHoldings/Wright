/**
 * Finishes pricing — the graded price list behind the Bill. The backend ships a small
 * catalog (`/api/catalog/finishes`) of material classes with economy/standard/premium
 * tiers; a scene's FinishLines (quantities.ts) price against the chosen grade. Prices
 * flagged `estimate` render with a ~ prefix until scraped/distributor numbers land.
 */
import type { FinishLine } from './quantities'
import { apiUrl } from '../api-base'

export type Grade = 'economy' | 'standard' | 'premium'
export const GRADES: Grade[] = ['economy', 'standard', 'premium']

export interface FinishTier {
  price: number
  product: string
  retailer: string
}

export interface FinishEntry {
  match: string
  kind: string
  unit: 'L' | 'm²'
  coverage_m2_per_l?: number
  currency: string
  estimate?: boolean
  tiers: Record<Grade, FinishTier>
}

let CACHE: FinishEntry[] = []
let loadedPromise: Promise<void> | null = null

export function loadFinishes(): Promise<void> {
  loadedPromise ??= fetch(apiUrl('/api/catalog/finishes'))
    .then((r) => (r.ok ? r.json() : []))
    .then((data) => { if (Array.isArray(data)) CACHE = data })
    .catch(() => { /* backend down — finishes rows show unpriced, never throw */ })
  return loadedPromise
}

export const finishesReady = (): boolean => CACHE.length > 0

/** First entry whose `match` appears in the material name — same includes-rule as the
 *  texture sets, so a material that renders also prices. */
export const findFinish = (materialName: string): FinishEntry | undefined =>
  CACHE.find((e) => materialName.toLowerCase().includes(e.match))

export interface PricedLine extends FinishLine {
  entry?: FinishEntry
  tier?: FinishTier
  /** The grade this line was priced at — the uniform switch, or the per-line grade the budget
   *  allocator chose. Irrelevant when a real product is bound (its price is fixed). */
  grade: Grade
  /** Total for this line at the chosen grade, in the entry's currency. Undefined = unpriced. */
  cost?: number
  estimate: boolean
  currency: string
  /** True when `cost` came from a bound real product (B.3) rather than the graded estimate. */
  bound?: boolean
}

/** Price one measured line at a grade. A bound real product wins — its price is exact by
 *  construction (area × the product's per-unit price), so the finishes half of the Bill stops
 *  being a grade estimate. Otherwise fall back to the graded market list; paint lines buy
 *  litres, covering lines buy m². */
export function priceLine(line: FinishLine, grade: Grade): PricedLine {
  if (line.product && line.product.price_egp != null) {
    const cost = Math.round(line.qty * line.product.price_egp)
    return { ...line, grade, cost, estimate: false, currency: 'EGP', bound: true }
  }
  const entry = findFinish(line.material)
  if (!entry) return { ...line, grade, estimate: false, currency: 'EGP' }
  const tier = entry.tiers[grade]
  const cost = Math.round(line.qty * tier.price)
  return { ...line, entry, tier, grade, cost, estimate: entry.estimate ?? false, currency: entry.currency }
}

/** Sum of priced lines (unpriced lines excluded — the drawer says how many were skipped). */
export const linesTotal = (lines: PricedLine[]): number =>
  lines.reduce((sum, l) => sum + (l.cost ?? 0), 0)

export const fmtMoney = (n: number, currency = 'EGP'): string =>
  `${currency} ${n.toLocaleString('en-EG')}`

/** Parse a retailer price string ("EGP 12,500", "~EGP 6,900", "12500 LE") into a number.
 *  Foreign currencies return null — they'd corrupt an EGP total. A leading ~ (our marker
 *  for estimated market prices) parses fine but flags the total as approximate. */
export function parsePrice(price: string | null | undefined): number | null {
  if (!price) return null
  const s = price.trim().replace(/^~\s*/, '')
  // Any letters must be an EGP denomination (EGP / LE / L.E. — dots strip out); "$1,299" or "USD 40" are not ours.
  const letters = s.replace(/[^a-z]/gi, '').toLowerCase()
  if (letters && letters !== 'egp' && letters !== 'le') return null
  if (/[$€£]/.test(s)) return null
  const m = s.replace(/,/g, '').match(/\d+(\.\d+)?/)
  if (!m) return null
  const n = parseFloat(m[0])
  return Number.isFinite(n) && n > 0 ? n : null
}

/** Compact money for ambient chrome: "EGP 512k", "EGP 1.2M". Full form below ~1k. */
export function fmtCompact(n: number, currency = 'EGP'): string {
  if (n >= 1_000_000) {
    const m = n / 1_000_000
    return `${currency} ${m >= 10 ? Math.round(m) : Math.round(m * 10) / 10}M`
  }
  if (n >= 1_000) return `${currency} ${Math.round(n / 1_000)}k`
  return `${currency} ${n.toLocaleString('en-EG')}`
}
