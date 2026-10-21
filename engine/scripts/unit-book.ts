/**
 * Print a unit's book: rooms, decisions and the chosen product and price of each, per tier.
 * Usage: npx tsx engine/scripts/unit-book.ts <compound> <unit> [tier]
 */
import { unitPlan } from '../src/compounds'
import { roomTotals, unitTotals, chosenOption } from '../src/unit/book-types'
import { unitBook } from '../src/unit/book'
import { TIERS, type Tier } from '../src/unit/finish-types'

const [compound = 'mv-icity-new-cairo', unit = '3br-155', only] = process.argv.slice(2)
const egp = (n: number) => Math.round(n).toLocaleString('en-US')
for (const tier of (only ? [only] : TIERS) as Tier[]) {
  const b = unitBook(unitPlan(compound, unit).id, tier)
  const t = unitTotals(b)
  console.log(`\n== ${tier}: ${egp(t.total)} EGP (${egp(t.low)}–${egp(t.high)}) · materials ${egp(t.materials)} · furniture ${egp(t.furniture)} · labour ${egp(t.labour)} · ${t.decided}/${t.decisions} decided · excluded: ${b.excluded.map((r) => r.name).join(', ')}`)
  for (const r of b.rooms) {
    console.log(`  ${r.name} (${r.area} m²): ${egp(roomTotals(r).total)} · ${r.fit.map((f) => `${f.kind} ${f.cm ?? f.n ?? ''} ${f.level}`).join(' | ')}`)
    if (only) for (const d of r.decisions) { const o = chosenOption(d); console.log(`    ${d.label.padEnd(20)} ${String(o.label).slice(0, 60).padEnd(60)} ${egp(o.total).padStart(9)}  (${d.options.length} options)`) }
  }
}
