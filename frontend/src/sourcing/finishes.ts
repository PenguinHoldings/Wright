/**
 * Finishes pricing — the graded price list behind the Bill. The backend ships a small
 * catalog (`/api/catalog/finishes`) of material classes with economy/standard/premium
 * tiers; a scene's FinishLines (quantities.ts) price against the chosen grade. Prices
 * flagged `estimate` render with a ~ prefix until scraped/distributor numbers land.
 */
import type { FinishLine } from './quantities'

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
  loadedPromise ??= fetch('/api/catalog/finishes')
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
  /** Total for this line at the chosen grade, in the entry's currency. Undefined = unpriced. */
  cost?: number
  estimate: boolean
  currency: string
}

/** Price one measured line at a grade. Paint lines buy litres; covering lines buy m². */
export function priceLine(line: FinishLine, grade: Grade): PricedLine {
  const entry = findFinish(line.material)
  if (!entry) return { ...line, estimate: false, currency: 'EGP' }
  const tier = entry.tiers[grade]
  const cost = Math.round(line.qty * tier.price)
  return { ...line, entry, tier, cost, estimate: entry.estimate ?? false, currency: entry.currency }
}

/** Sum of priced lines (unpriced lines excluded — the drawer says how many were skipped). */
export const linesTotal = (lines: PricedLine[]): number =>
  lines.reduce((sum, l) => sum + (l.cost ?? 0), 0)

export const fmtMoney = (n: number, currency = 'EGP'): string =>
  `${currency} ${n.toLocaleString('en-EG')}`
