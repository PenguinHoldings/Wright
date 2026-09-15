import { describe, expect, it } from 'vitest'
import { emptyLedger, recordAttempt, settleAttempt, ledgerTotals, withinQuota } from './provider-ledger'

const NOW = '2026-09-02T12:00:00.000Z'

describe('provider ledger', () => {
  it('records a paid attempt as pending', () => {
    const { ledger, entry, duplicate } = recordAttempt(emptyLedger(), { id: 'e1', provider: 'fal', idempotencyKey: 'k1', estCostEgp: 30, now: NOW })
    expect(duplicate).toBe(false)
    expect(entry.status).toBe('pending')
    expect(ledger.entries).toHaveLength(1)
  })

  it('never creates a duplicate charge for the same idempotency key', () => {
    const first = recordAttempt(emptyLedger(), { id: 'e1', provider: 'fal', idempotencyKey: 'k1', estCostEgp: 30, now: NOW })
    const second = recordAttempt(first.ledger, { id: 'e2', provider: 'fal', idempotencyKey: 'k1', estCostEgp: 30, now: NOW })
    expect(second.duplicate).toBe(true)
    expect(second.entry.id).toBe('e1')
    expect(second.ledger.entries).toHaveLength(1) // unchanged
  })

  it('counts committed cost only after a successful settle', () => {
    let l = recordAttempt(emptyLedger(), { id: 'e1', provider: 'fal', idempotencyKey: 'k1', estCostEgp: 30, now: NOW }).ledger
    expect(ledgerTotals(l).committedEgp).toBe(0)
    expect(ledgerTotals(l).pendingEgp).toBe(30)
    l = settleAttempt(l, 'e1', 'succeeded', 28, NOW)
    expect(ledgerTotals(l).committedEgp).toBe(28)
    expect(ledgerTotals(l).pendingEgp).toBe(0)
    expect(ledgerTotals(l).byProvider.fal).toBe(28)
  })

  it('charges nothing for a failed or cancelled call', () => {
    let l = recordAttempt(emptyLedger(), { id: 'e1', provider: 'fal', idempotencyKey: 'k1', estCostEgp: 30, now: NOW }).ledger
    l = settleAttempt(l, 'e1', 'failed', null, NOW)
    expect(ledgerTotals(l).committedEgp).toBe(0)
    expect(l.entries[0]!.actualCostEgp).toBe(0)
  })

  it('does not re-settle an already terminal entry', () => {
    let l = recordAttempt(emptyLedger(), { id: 'e1', provider: 'fal', idempotencyKey: 'k1', estCostEgp: 30, now: NOW }).ledger
    l = settleAttempt(l, 'e1', 'succeeded', 28, NOW)
    l = settleAttempt(l, 'e1', 'failed', null, NOW) // ignored
    expect(l.entries[0]!.status).toBe('succeeded')
    expect(ledgerTotals(l).committedEgp).toBe(28)
  })

  it('enforces a quota against exposure in flight', () => {
    const l = recordAttempt(emptyLedger(), { id: 'e1', provider: 'fal', idempotencyKey: 'k1', estCostEgp: 80, now: NOW }).ledger
    expect(withinQuota(l, 100, 15)).toBe(true) // 80 pending + 15 = 95 <= 100
    expect(withinQuota(l, 100, 30)).toBe(false) // 80 + 30 = 110 > 100
  })
})
