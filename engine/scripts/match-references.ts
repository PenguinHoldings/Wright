/**
 * Which reference each test client gets (the match step): every reference that fits the room,
 * scored against the client's taste profile, best first.
 *   npx tsx engine/scripts/match-references.ts [--plan compound-3br-165] [--room reception]
 */
import { plan as getPlan } from '../src'
import { matchReferences } from '../src/agent'
import { profileFromEvidence } from '../src/taste'
import { CLIENTS } from './agent-personas'

const args = process.argv.slice(2)
const flag = (n: string, d: string) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1]! : d }
const plan = getPlan(flag('--plan', 'compound-3br-165'))
const room = plan.rooms.find((r) => r.type === flag('--room', 'reception'))!
for (const c of CLIENTS) {
  const p = { ...profileFromEvidence(c.evidence, { vetoes: c.vetoes }), lifestyle: c.lifestyle as never, evidence: undefined }
  console.log(`${c.name}: ${matchReferences(p, room.type, room).map((r) => `${r.ref.id} ${r.score}`).join(' · ')}`)
}
