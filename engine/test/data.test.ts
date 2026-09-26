import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { CATALOG, LOOKS, PLANS } from '../src/data'
import { buildWalls, placeOpenings, planArea } from '../src/geometry'
import { validateFit, validateLook, validatePlan } from '../src/validate'

const catalog = new Map(CATALOG.map((e) => [e.id, e]))

describe('shipped data', () => {
  it('has four looks and two archetype plans', () => {
    expect(LOOKS.map((l) => l.id)).toEqual(['sand-linen', 'quiet-luxury', 'neo-classic', 'boho'])
    expect(PLANS.map((p) => p.id)).toEqual(['compound-3br-165', 'compound-2br-126'])
  })

  it('plans have the intended areas', () => {
    expect(planArea(PLANS[0]!)).toBeCloseTo(165, 1)
    expect(planArea(PLANS[1]!)).toBeCloseTo(126, 1)
  })

  it.each(LOOKS.map((l) => [l.id, l] as const))('look %s covers every surface and slot at every grade', (_id, look) => {
    expect(validateLook(look, catalog)).toEqual([])
  })

  it.each(PLANS.map((p) => [p.id, p] as const))('plan %s is physically valid', (_id, plan) => {
    expect(validatePlan(plan)).toEqual([])
  })

  it('every placement has a fitting option in every look × grade', () => {
    expect(validateFit(LOOKS, PLANS, catalog)).toEqual([])
  })

  it('catalog ids are unique and prices positive', () => {
    expect(new Set(CATALOG.map((e) => e.id)).size).toBe(CATALOG.length)
    expect(CATALOG.every((e) => e.price_egp > 0)).toBe(true)
  })

  it('most options are bound to real SKUs', () => {
    const bound = CATALOG.filter((e) => !e.unbound).length
    expect(bound / CATALOG.length).toBeGreaterThan(0.5)
  })
})

describe('walls', () => {
  it('shared edges become single interior walls and facades are exterior', () => {
    const walls = buildWalls(PLANS[0]!)
    const exteriorLength = walls.filter((w) => w.exterior).reduce((s, w) => s + Math.hypot(w.end[0] - w.start[0], w.end[1] - w.start[1]), 0)
    expect(exteriorLength).toBeCloseTo(2 * (15 + 11), 3)
    // No two walls overlap along the same line.
    for (const a of walls) for (const b of walls) {
      if (a === b) continue
      const sameH = a.start[1] === a.end[1] && b.start[1] === b.end[1] && a.start[1] === b.start[1]
      if (sameH) expect(Math.min(a.end[0], b.end[0]) - Math.max(a.start[0], b.start[0])).toBeLessThan(1e-6)
    }
  })

  it('every opening lands on a wall', () => {
    for (const plan of PLANS) expect(placeOpenings(plan, buildWalls(plan))).toHaveLength(plan.openings.length)
  })
})

describe('data build', () => {
  it('committed JSON equals a fresh build', () => {
    const root = resolve(__dirname, '..', '..')
    // Line endings are normalised: a Windows checkout may hold the committed files as CRLF.
    const read = () => ['looks', 'catalog', 'plans', 'pool'].map((f) => readFileSync(resolve(root, 'data', `${f}.json`), 'utf8').replace(/\r\n/g, '\n'))
    const before = read()
    // tsx's CLI through node itself: spawning `npx` needs a shell on Windows.
    execFileSync(process.execPath, [resolve(root, 'node_modules', 'tsx', 'dist', 'cli.mjs'), 'scripts/build-data.ts'], { cwd: resolve(root, 'engine'), stdio: 'pipe' })
    const after = read()
    expect(after).toEqual(before)
  }, 60_000)
})
