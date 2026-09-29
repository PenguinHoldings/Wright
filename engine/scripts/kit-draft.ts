/**
 * A kit's first draft for one room, no model: the plan drawing, the pieces and the problems.
 *   npx tsx engine/scripts/kit-draft.ts [--kit zamalek-light] [--room reception] [--out file.png]
 */
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { plan as getPlan } from '../src'
import { describeState, draftFromKit, kit, newSession, planSvg, worldFor } from '../src/agent'
import { emptyProfile } from '../src/taste'

const args = process.argv.slice(2)
const flag = (n: string, d: string) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1]! : d }
const plan = getPlan(flag('--plan', 'compound-3br-165'))
const room = plan.rooms.find((r) => r.type === flag('--room', 'reception'))!
const s = newSession(worldFor(plan, room), 'super_lux', { ...emptyProfile(), vetoes: ['grey', 'gold'] }, 450000, kit(flag('--kit', 'zamalek-light')), { seats: Number(flag('--seats', '12')) })
console.log(draftFromKit(s).join('\n'))
console.log(describeState(s))
const require = createRequire(join(import.meta.dirname, '../../package.json'))
await require('sharp')(Buffer.from(planSvg(s.world))).png().toFile(flag('--out', 'kit-draft.png'))
