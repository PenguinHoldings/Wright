/**
 * Where the product pool is thin, measured two ways:
 *  - by slot, how many real products (with a 3D model) the designer can choose from, and
 *  - for dining tables, how many are long enough for each number of seats the briefs ask for
 *    (a table too short for the brief is never offered; the workshop's plain one stands instead).
 * Usage: npx tsx engine/scripts/pool-gaps.ts
 */
import { CATALOG, OPEN } from '../src/data'
import { seatsAt } from '../src/agent'
import { SLOTS } from '../src/types'

const real = [...CATALOG, ...OPEN].filter((e) => e.kind === 'furniture' && e.asset && e.dims)
const unique = [...new Map(real.map((e) => [`${e.asset!.kind}:${e.asset!.id}`, e])).values()]
console.log(`real products with a model: ${unique.length}`)
const by = SLOTS.map((s) => [s, unique.filter((e) => e.category === s).length] as const).sort((a, b) => a[1] - b[1])
console.log(by.map(([s, n]) => `${s} ${n}`).join(' · '))

const tables = unique.filter((e) => e.category === 'dining_table')
console.log(`\ndining tables: ${tables.length}; widths ${tables.map((e) => e.dims!.w).sort((a, b) => a - b).map((w) => w.toFixed(2)).join(' ')}`)
// A table seats a party when chairs really fit round it (agent/room.ts seatsAt, the rule the solver picks by).
for (const seats of [4, 6, 8, 10, 12]) console.log(`  seats ${String(seats).padStart(2)}: ${tables.filter((e) => seatsAt(e.dims!, 0.5).total >= seats).length} real tables seat them`)
