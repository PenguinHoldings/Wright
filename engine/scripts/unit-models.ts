/**
 * Every model the unit pages' 3D can show: the IKEA asset of every furniture option in every unit's
 * book, every tier, and the meshes generated from the photos of the rest (unit/scene.ts `meshed`).
 * The list `backend/scripts/unit_models.py` copies onto R2.
 *   npx tsx engine/scripts/unit-models.ts        → .eval/unit-models.json
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { COMPOUNDS, unitPlan } from '../src/compounds'
import { maybeEntry } from '../src/data'
import { GENERATED, generatedKey } from '../src/library'
import { unitBook } from '../src/unit/book'
import { TIERS } from '../src/unit/finish-types'

const ikea = new Set<string>()
const gen = new Set<string>()
for (const c of COMPOUNDS) for (const u of c.unitTypes) for (const tier of TIERS) {
  for (const r of unitBook(unitPlan(c.id, u.id).id, tier).rooms) for (const d of r.decisions) for (const o of d.options) {
    const e = maybeEntry(o.id)
    const a = e?.asset
    if (a?.kind === 'ikea') ikea.add(a.id)
    const k = e && !a ? generatedKey(e) : a?.kind === 'library' && a.id.startsWith('gen_') ? a.id : null
    if (k && GENERATED[k]) gen.add(k)
  }
}
const out = join(import.meta.dirname, '../../.eval/unit-models.json')
mkdirSync(join(out, '..'), { recursive: true })
writeFileSync(out, `${JSON.stringify({ ikea: [...ikea].sort(), gen: [...gen].sort() })}\n`)
console.log(`${ikea.size} IKEA models, ${gen.size} generated → ${out}`)
