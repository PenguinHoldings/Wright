// Paid-provider cost ledger + idempotency (plan §6: "Idempotency, cost ledger, quotas,
// consent, cancellation, and retry policy for every paid provider"; R1 state matrix: on a
// provider failure after submission, "never submit a duplicate paid job"). Every paid call
// (render, generation, extraction) records an attempt keyed by an idempotency key; recording
// the same key twice returns the existing entry instead of charging again. Totals and a quota
// check let the caller refuse a call that would breach the budget. Pure reducer over an
// immutable ledger — callers hold the state; this never performs a side effect.

export type LedgerStatus = 'pending' | 'succeeded' | 'failed' | 'cancelled'

export interface LedgerEntry {
  id: string
  provider: string
  idempotencyKey: string
  /** Estimated cost at submission; replaced by actual on settle. */
  estCostEgp: number
  actualCostEgp: number | null
  status: LedgerStatus
  createdAt: string
  settledAt: string | null
}

export interface Ledger {
  entries: LedgerEntry[]
}

export const emptyLedger = (): Ledger => ({ entries: [] })

export interface RecordAttemptInput {
  id: string
  provider: string
  idempotencyKey: string
  estCostEgp: number
  now?: string
}

export interface RecordAttemptResult {
  ledger: Ledger
  entry: LedgerEntry
  /** True when this idempotency key was already recorded — no new charge was created. */
  duplicate: boolean
}

/** Record a paid attempt. If the idempotency key already exists, returns the existing entry
 *  and leaves the ledger unchanged — the guard against a duplicate paid job. */
export function recordAttempt(ledger: Ledger, input: RecordAttemptInput): RecordAttemptResult {
  const existing = ledger.entries.find((entry) => entry.idempotencyKey === input.idempotencyKey)
  if (existing) return { ledger, entry: existing, duplicate: true }
  const entry: LedgerEntry = {
    id: input.id,
    provider: input.provider,
    idempotencyKey: input.idempotencyKey,
    estCostEgp: input.estCostEgp,
    actualCostEgp: null,
    status: 'pending',
    createdAt: input.now ?? new Date().toISOString(),
    settledAt: null,
  }
  return { ledger: { entries: [...ledger.entries, entry] }, entry, duplicate: false }
}

/** Move a pending entry to a terminal state. A settled entry cannot change again. */
export function settleAttempt(
  ledger: Ledger,
  entryId: string,
  status: Exclude<LedgerStatus, 'pending'>,
  actualCostEgp: number | null,
  now?: string,
): Ledger {
  return {
    entries: ledger.entries.map((entry) => {
      if (entry.id !== entryId || entry.status !== 'pending') return entry
      return {
        ...entry,
        status,
        // A failed or cancelled call incurs no cost; a success uses actual, else the estimate.
        actualCostEgp: status === 'succeeded' ? (actualCostEgp ?? entry.estCostEgp) : 0,
        settledAt: now ?? new Date().toISOString(),
      }
    }),
  }
}

export interface LedgerTotals {
  /** Cost of settled successes. */
  committedEgp: number
  /** Estimated cost of still-pending attempts (worst case in flight). */
  pendingEgp: number
  /** committed + pending — the exposure to check against a quota. */
  exposureEgp: number
  byProvider: Record<string, number>
}

export function ledgerTotals(ledger: Ledger): LedgerTotals {
  let committedEgp = 0
  let pendingEgp = 0
  const byProvider: Record<string, number> = {}
  for (const entry of ledger.entries) {
    if (entry.status === 'succeeded') {
      const cost = entry.actualCostEgp ?? entry.estCostEgp
      committedEgp += cost
      byProvider[entry.provider] = (byProvider[entry.provider] ?? 0) + cost
    } else if (entry.status === 'pending') {
      pendingEgp += entry.estCostEgp
    }
  }
  return { committedEgp, pendingEgp, exposureEgp: committedEgp + pendingEgp, byProvider }
}

/** True when one more call of `nextCostEgp` stays within the quota, counting exposure in flight. */
export function withinQuota(ledger: Ledger, quotaEgp: number, nextCostEgp = 0): boolean {
  return ledgerTotals(ledger).exposureEgp + nextCostEgp <= quotaEgp
}
