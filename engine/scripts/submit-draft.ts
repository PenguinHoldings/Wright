/**
 * Submit a kit's first draft (no model) to the review queue — to exercise the review desk.
 *   npx tsx engine/scripts/submit-draft.ts [--client laila] [--kit zamalek-light] [--room reception]
 */
import { plan as getPlan } from '../src'
import { applyToDesign, draftFromKit, kit, newSession, worldFor } from '../src/agent'
import { profileFromEvidence, tasteDesign } from '../src/taste'
import { CLIENTS } from './agent-personas'

const args = process.argv.slice(2)
const flag = (n: string, d: string) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1]! : d }
const client = CLIENTS.find((c) => c.id === flag('--client', 'laila'))!
const plan = getPlan(flag('--plan', 'compound-3br-165'))
const room = plan.rooms.find((r) => r.type === flag('--room', 'reception'))!
const k = kit(flag('--kit', 'zamalek-light'))
const profile = { ...profileFromEvidence(client.evidence, { vetoes: client.vetoes }), lifestyle: client.lifestyle as never, evidence: undefined }
const s = newSession(worldFor(plan, room), 'super_lux', profile, 450000, k, { seats: client.seats })
const log = draftFromKit(s)
const design = applyToDesign(s, tasteDesign(plan.id, profile, 'super_lux'))
const r = await fetch(`${flag('--api', 'http://localhost:8000')}/api/reviews`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
  title: `${client.name} — ${room.name} (kit draft)`, brief: client.brief, room_id: room.id, kit_id: k.id, design, agent_note: `The ${k.name} composition as laid down, before any adaptation: ${log[0]}`,
}) })
console.log(r.status, JSON.stringify(await r.json()).slice(0, 120))
