/**
 * Tune the look sharpening and dimension weights so each look's profile compiles back to its
 * own designs (docs/archive/taste-design.md §2 regression guard). Coordinate descent: nudge one
 * parameter at a time, keep the step if the objective improves, else try the other direction,
 * else halve the step. Prints the best values to paste into looks.ts / profile.ts.
 *
 * Objective: over both plans × three grades × four looks, the share of compiled picks that are
 * products the look itself offers at that grade (finishes and furniture weighted equally),
 * averaged, plus the worst look's share (no look may be sacrificed for the others).
 *
 * Run: npx tsx scripts/tune-looks.ts
 */
import { entry, GRADES, LOOKS, PLANS } from '../src'
import { layoutFor, slotsFor, surfacesFor } from '../src/resolve'
import { clearStyleCache, compileStyle } from '../src/taste/compiler'
import { LOOK_TUNING, lookProfile, resetLookProfiles } from '../src/taste/looks'
import { recolourable } from '../src/taste/palette'
import { DIM_WEIGHT } from '../src/taste/profile'
import type { Dim } from '../src/taste/vocabulary'

/**
 * What a pick *is*, for the regression: real products and finishes by identity; a procedural piece
 * by its archetype (slot + archetype index), since every look shares the archetypes and a taste
 * design recolours them to its own palette ("same families of pieces", §2).
 */
const product = (id: string) => {
  const e = entry(id)
  if (recolourable(e)) return `archetype:${e.category}:${id.split('.').pop()}`
  return e.source ? `${e.source.retailer}:${e.source.sku}:${e.category}` : id
}

export function regression(): { mean: number; worst: number; perLook: Record<string, number> } {
  clearStyleCache()
  resetLookProfiles()
  const per: Record<string, number[]> = {}
  for (const plan of PLANS) for (const grade of GRADES) for (const look of LOOKS) {
    const own = new Set([...Object.values(look.finishes), ...Object.values(look.furniture)].flatMap((g) => g[grade]).map(product))
    const grades = Object.fromEntries(plan.rooms.map((r) => [r.id, grade]))
    const layouts = Object.fromEntries(plan.rooms.map((r) => [r.id, layoutFor(plan, r.id)]))
    const s = compileStyle(lookProfile(look), plan, grades, grade, layouts, surfacesFor, slotsFor)
    const f = Object.values(s.finishes.picks)
    const fu = Object.values(s.rooms).flatMap((r) => Object.values(r))
    const share = (ids: string[]) => ids.filter((i) => own.has(product(i))).length / Math.max(1, ids.length)
    ;(per[look.id] ??= []).push((share(f) + share(fu)) / 2)
  }
  const perLook = Object.fromEntries(Object.entries(per).map(([k, v]) => [k, v.reduce((a, b) => a + b, 0) / v.length]))
  const vals = Object.values(perLook)
  return { mean: vals.reduce((a, b) => a + b, 0) / vals.length, worst: Math.min(...vals), perLook }
}

const objective = () => { const r = regression(); return r.mean + r.worst }

if (process.argv[1]?.endsWith('tune-looks.ts')) {
  type Param = { name: string; get: () => number; set: (v: number) => void; step: number; min: number; max: number }
  const params: Param[] = [
    { name: 'sharpen', get: () => LOOK_TUNING.sharpen, set: (v) => { LOOK_TUNING.sharpen = v }, step: 0.4, min: 0, max: 3 },
    { name: 'focus', get: () => LOOK_TUNING.focus, set: (v) => { LOOK_TUNING.focus = v }, step: 0.3, min: 0, max: 2 },
    ...(['lightness', 'temperature', 'saturation', 'neutral', 'accent', 'wood_tone', 'stone', 'metal', 'textiles', 'sheen', 'line', 'ornament', 'pattern', 'floor', 'walls', 'ceiling', 'doors'] as Dim[])
      .map((d): Param => ({ name: d, get: () => DIM_WEIGHT[d] ?? 0.5, set: (v) => { DIM_WEIGHT[d] = v }, step: 0.4, min: 0, max: 3 })),
  ]
  let best = objective()
  console.log('start', best.toFixed(4), JSON.stringify(regression().perLook))
  for (let round = 0; round < 6; round++) {
    let improved = false
    for (const p of params) {
      for (const dir of [1, -1]) {
        const cur = p.get()
        const next = Math.round(Math.min(p.max, Math.max(p.min, cur + dir * p.step)) * 100) / 100
        if (next === cur) continue
        p.set(next)
        const v = objective()
        if (v > best + 1e-6) { best = v; improved = true; console.log(`  ${p.name} ${cur} → ${next}: ${v.toFixed(4)}`); break }
        p.set(cur)
      }
    }
    if (!improved) for (const p of params) p.step /= 2
    console.log(`round ${round}: ${best.toFixed(4)}`)
  }
  console.log('LOOK_TUNING', JSON.stringify(LOOK_TUNING))
  console.log('DIM_WEIGHT', JSON.stringify(DIM_WEIGHT))
  console.log(JSON.stringify(regression()))
}
