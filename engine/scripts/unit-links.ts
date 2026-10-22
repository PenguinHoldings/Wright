/**
 * Every product the unit pages can show (chosen or offered, every unit and tier), with the price we
 * show, for the link audit (backend/scripts/link_audit.py). Usage: npx tsx engine/scripts/unit-links.ts out.json
 */
import { writeFileSync } from 'node:fs'
import { COMPOUNDS, unitPlan } from '../src/compounds'
import { unitBook } from '../src/unit/book'
import { TIERS } from '../src/unit/finish-types'

const out = process.argv[2]
if (!out) throw new Error('usage: unit-links.ts out.json')
const seen = new Map<string, { url: string; name: string; store: string; price: number; checked: string; stock: string; used: number }>()
for (const c of COMPOUNDS) for (const u of c.unitTypes) for (const tier of TIERS) {
  for (const r of unitBook(unitPlan(c.id, u.id).id, tier).rooms) for (const d of r.decisions) for (const o of d.options) for (const l of o.lines) {
    const p = l.product
    if (!p || l.range) continue
    const x = seen.get(p.url) ?? { url: p.url, name: p.name, store: p.store, price: p.price, checked: p.checked, stock: p.stock, used: 0 }
    x.used++
    seen.set(p.url, x)
  }
}
writeFileSync(out, JSON.stringify([...seen.values()], null, 1))
console.log(`${seen.size} product links`)
