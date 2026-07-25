import { describe, it, expect } from 'vitest'
import { allocateBudget, type Pricer } from './allocator'
import type { FinishLine } from './quantities'

const line = (material: string, areaM2: number): FinishLine => ({
  material, surfaces: 'floors', where: material, areaM2, qty: areaM2, unit: 'm²',
})

// economy 100, standard 200, premium 400 per m² — simple linear tiers for testing.
const pricer: Pricer = (l, grade) => {
  const per = grade === 'economy' ? 100 : grade === 'standard' ? 200 : 400
  return l.areaM2 * per
}

describe('allocateBudget', () => {
  const big = line('marble', 10)   // economy 1000 / standard 2000 / premium 4000
  const small = line('paint', 2)   // economy 200 / standard 400 / premium 800

  it('upgrades the biggest surface first', () => {
    // furniture 0, target 4500. All-economy = 1200. Budget for finishes 4500.
    // Big → premium (4000) leaves 500 - small stays; small→standard needs +200 over economy → fits (4000+400=4400<=4500)
    const a = allocateBudget([big, small], pricer, 0, 4500)
    expect(a.withinBudget).toBe(true)
    const bigGrade = a.lines.find((x) => x.line.material === 'marble')!.grade
    expect(bigGrade).toBe('premium')
  })

  it('reports a shortfall when even economy busts the budget', () => {
    const a = allocateBudget([big, small], pricer, 0, 800) // economy floor is 1200
    expect(a.withinBudget).toBe(false)
    expect(a.shortfall).toBe(400)
    expect(a.notes[0]).toMatch(/over budget/i)
  })

  it('treats furniture as a fixed cost that eats the finish budget', () => {
    // furniture 3000, target 4500 → only 1500 for finishes. All-economy finishes = 1200, fits.
    // remaining 300 → upgrade big from economy(1000)→? standard delta +1000 too big; small standard delta +200 fits.
    const a = allocateBudget([big, small], pricer, 3000, 4500)
    expect(a.withinBudget).toBe(true)
    expect(a.furnitureTotal).toBe(3000)
    const smallGrade = a.lines.find((x) => x.line.material === 'paint')!.grade
    expect(smallGrade).toBe('standard')
    expect(a.total).toBeLessThanOrEqual(4500)
  })

  it('never allocates a grade that pushes finishes over the budget', () => {
    const a = allocateBudget([big, small], pricer, 0, 3000)
    expect(a.finishesTotal).toBeLessThanOrEqual(3000)
  })
})
