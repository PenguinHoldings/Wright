/**
 * Translate a reference into a room with no model (docs/archive/designer-agent.md §References) — the
 * ceiling test: if even a faithful recreation looks cheap next to the photograph, the ceiling is
 * assets and rendering, not the AI. Writes the design; photograph it with photo-shots.ts.
 *   npx tsx engine/scripts/reference-build.ts --ref salon-cream-travertine [--plan id] [--room reception] --out dir
 */
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { plan as getPlan } from '../src'
import { applyToDesign, draftFromReference, newSession, problems, reference, worldFor } from '../src/agent'
import { emptyProfile, tasteDesign } from '../src/taste'

const args = process.argv.slice(2)
const flag = (n: string, d: string) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1]! : d }
const plan = getPlan(flag('--plan', 'compound-3br-165'))
const roomId = flag('--room', 'reception')
const room = plan.rooms.find((r) => r.id === roomId) ?? plan.rooms.find((r) => r.type === roomId)!
const ref = reference(flag('--ref', 'salon-cream-travertine'))
const s = newSession(worldFor(plan, room), 'super_lux', emptyProfile(), undefined)
for (const line of draftFromReference(s, ref)) console.log(line)
for (const p of problems(s)) console.log(`${p.severity} ${p.message}`)
const design = applyToDesign(s, tasteDesign(plan.id, emptyProfile(), 'super_lux'))
writeFileSync(join(flag('--out', '.'), `${ref.id}.json`), JSON.stringify(design, null, 1))
