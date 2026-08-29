import { describe, it, expect } from 'vitest'
import { shape, variance, canDistinguish, type LiveTurn } from './live'
import type { ToolCall } from '../resolver/client'

const turn = (names: string[], ms = 1000): LiveTurn => ({
  calls: names.map((n) => ({ name: n, arguments: {} }) as ToolCall),
  message: '', error: null, ms,
  timing: { ttfb: 100, ttfc: names.length ? 200 : null, ttft: 150, total: ms },
})

describe('shape', () => {
  it('is the ordered tool sequence', () => {
    expect(shape(turn(['a', 'b']).calls)).toBe('a > b')
  })
  it('is empty for a turn that did nothing', () => {
    expect(shape([])).toBe('')
  })
})

describe('variance — repeatability of one config', () => {
  it('reports perfect agreement when every run is identical', () => {
    const v = variance([turn(['place_object']), turn(['place_object']), turn(['place_object'])])
    expect(v.exactShapeAgreement).toBe(1)
    expect(v.toolSetAgreement).toBe(1)
    expect(v.distinctShapes).toHaveLength(1)
  })

  it('reports zero exact agreement when every run differs', () => {
    const v = variance([turn(['a']), turn(['b']), turn(['c'])])
    expect(v.exactShapeAgreement).toBe(0)
    expect(v.toolSetAgreement).toBe(0)
    expect(v.distinctShapes).toHaveLength(3)
  })

  it('separates ORDER noise from TOOL-CHOICE noise', () => {
    // Same two tools, opposite order: the sequence differs, the set does not. A model that
    // is merely reordering is far healthier than one picking different tools.
    const v = variance([turn(['a', 'b']), turn(['b', 'a'])])
    expect(v.exactShapeAgreement).toBe(0)
    expect(v.toolSetAgreement).toBe(1)
  })

  it('scores partial overlap between 0 and 1', () => {
    const v = variance([turn(['a', 'b']), turn(['a', 'c'])])
    expect(v.toolSetAgreement).toBeCloseTo(1 / 3, 5)
  })

  it('averages call count and latency', () => {
    const v = variance([turn(['a'], 1000), turn(['a', 'b'], 2000)])
    expect(v.meanCalls).toBe(1.5)
    expect(v.meanMs).toBe(1500)
  })

  it('treats two empty turns as agreeing', () => {
    expect(variance([turn([]), turn([])]).toolSetAgreement).toBe(1)
  })
})

describe('canDistinguish — the noise floor gate', () => {
  it('refuses to call a winner when both configs behave identically', () => {
    const a = [turn(['x']), turn(['x'])]
    const b = [turn(['x']), turn(['x'])]
    const r = canDistinguish(a, b)
    expect(r.separation).toBeLessThanOrEqual(0.1)
    expect(r.verdict).toContain('NO SIGNAL')
  })

  it('reports separation when the configs genuinely differ and each is stable', () => {
    const a = [turn(['place_object']), turn(['place_object'])]
    const b = [turn(['furnish_room']), turn(['furnish_room'])]
    const r = canDistinguish(a, b)
    expect(r.withinA).toBe(1)
    expect(r.withinB).toBe(1)
    expect(r.between).toBe(0)
    expect(r.separation).toBeCloseTo(1, 5)
    expect(r.verdict).toContain('distinguishable')
  })

  it('refuses a winner when a config is too noisy to be pinned down', () => {
    // Config A is all over the place; the "difference" from B is indistinguishable from
    // A's own internal disagreement. This is precisely the case a naive eval calls a win.
    const a = [turn(['a']), turn(['b']), turn(['c'])]
    const b = [turn(['d']), turn(['e']), turn(['f'])]
    const r = canDistinguish(a, b)
    expect(r.separation).toBeLessThanOrEqual(0.1)
    expect(r.verdict).toContain('NO SIGNAL')
  })
})
