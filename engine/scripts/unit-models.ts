/**
 * Every IKEA model the unit pages' 3D can show: the IKEA asset of every furniture option in every
 * unit's book, every tier. The list `backend/scripts/unit_models.py` copies onto R2.
 *   npx tsx engine/scripts/unit-models.ts        → .eval/unit-models.json
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { COMPOUNDS, unitPlan } from '../src/compounds'
import { maybeEntry } from '../src/data'
import { unitBook } from '../src/unit/book'
import { TIERS } from '../src/unit/finish-types'

const ids = new Set<string>()
for (const c of COMPOUNDS) for (const u of c.unitTypes) for (const tier of TIERS) {
  for (const r of unitBook(unitPlan(c.id, u.id).id, tier).rooms) for (const d of r.decisions) for (const o of d.options) {
    const a = maybeEntry(o.id)?.asset
    if (a?.kind === 'ikea') ids.add(a.id)
  }
}
const out = join(import.meta.dirname, '../../.eval/unit-models.json')
mkdirSync(join(out, '..'), { recursive: true })
writeFileSync(out, `${JSON.stringify([...ids].sort())}\n`)
console.log(`${ids.size} IKEA models → ${out}`)
