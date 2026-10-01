/**
 * Run one system over the evaluation set (data/eval/set.json): each case designed, photographed from
 * the room's photographer's and fixed cameras (photo preset), and scored for validity.
 *   npx tsx engine/scripts/eval-run.ts --system draft|agent|dsc [--cases id,id] [--heldout] [--out .eval] [--turns 10]
 * Systems: draft = the matched reference laid in with no model; agent = today's designer-agent loop;
 * dsc = designer → solver → critic (engine/scripts/dsc.ts). Writes <out>/<system>/<case>/{design.json,
 * view-photo.jpg, view-fixed.jpg, scorecard.json, meta.json}. Needs the app on :3000 (photographs).
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { plan as getPlan, type Design } from '../src'
import { applyToDesign, draftFromReference, matchReferences, newSession, scorecard, worldFor, type Reference } from '../src/agent'
import { profileFromEvidence, tasteDesign, type Profile } from '../src/taste'
import { CLIENTS, type Client } from './agent-personas'

const root = join(import.meta.dirname, '../..')
const args = process.argv.slice(2)
const flag = (n: string, d: string) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1]! : d }
const system = flag('--system', 'draft')
const OUT = flag('--out', join(root, '.eval'))
interface Case { id: string; client: string; plan: string; room: string; reference: string | null; heldOut: boolean }
const SET = (JSON.parse(readFileSync(join(root, 'data/eval/set.json'), 'utf8')) as { cases: Case[] }).cases
const only = flag('--cases', '').split(',').filter(Boolean)
const cases = SET.filter((c) => (only.length ? only.includes(c.id) : !c.heldOut || args.includes('--heldout')))
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx'

export const profileOf = (c: Client): Profile => ({ ...profileFromEvidence(c.evidence, { vetoes: c.vetoes }), lifestyle: c.lifestyle as never, evidence: undefined })

/** The reference a case starts from: its own, or the best match for the client and room. */
export function referenceFor(k: Case, client: Client): Reference | undefined {
  if (!k.reference) return undefined
  const room = getPlan(k.plan).rooms.find((r) => r.id === k.room || r.type === k.room)!
  return matchReferences(profileOf(client), room.type, room)[0]?.ref
}

function design(k: Case, client: Client, dir: string): Design {
  const plan = getPlan(k.plan)
  const room = plan.rooms.find((r) => r.id === k.room || r.type === k.room)!
  const profile = profileOf(client)
  if (system === 'draft') {
    const s = newSession(worldFor(plan, room), 'super_lux', profile, client.budget, undefined, { seats: client.seats })
    const ref = referenceFor(k, client)
    if (ref) draftFromReference(s, ref)
    return applyToDesign(s, tasteDesign(plan.id, profile, 'super_lux'))
  }
  if (system === 'agent') {
    execFileSync(npx, ['tsx', 'engine/scripts/designer-agent.ts', '--client', client.id, '--plan', k.plan, '--room', k.room, ...(k.reference ? ['--reference', k.reference] : []), '--turns', flag('--turns', '10'), '--out', dir], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' })
    return JSON.parse(readFileSync(join(dir, 'design.json'), 'utf8')) as Design
  }
  if (system === 'dsc') {
    execFileSync(npx, ['tsx', 'engine/scripts/dsc.ts', '--client', client.id, '--plan', k.plan, '--room', k.room, ...(k.reference ? ['--reference', k.reference] : []), '--out', dir], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' })
    return JSON.parse(readFileSync(join(dir, 'design.json'), 'utf8')) as Design
  }
  throw new Error(`unknown system ${system}`)
}

for (const k of cases) {
  const client = CLIENTS.find((c) => c.id === k.client)!
  const dir = join(OUT, system, k.id)
  mkdirSync(dir, { recursive: true })
  const t0 = Date.now()
  console.log(`\n${system} · ${k.id}`)
  const d = design(k, client, dir)
  writeFileSync(join(dir, 'design.json'), JSON.stringify(d, null, 1))
  const ms = Date.now() - t0
  // Photographs: the photographer's view and the fixed corner view, photo preset.
  execFileSync(npx, ['tsx', 'engine/scripts/photo-shots.ts', '--plan', k.plan, '--room', k.room, '--cams', 'photo,fixed', '--photo', '--out', dir, `view=${join(dir, 'design.json')}`], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' })
  const ref = referenceFor(k, client)
  const card = scorecard(d, k.room, { seats: client.seats, owned: client.owned, budget: client.budget, palette: ref?.palette.map((p) => p.hex) }, profileOf(client))
  writeFileSync(join(dir, 'scorecard.json'), JSON.stringify(card, null, 1))
  writeFileSync(join(dir, 'meta.json'), JSON.stringify({ system, case: k, reference: ref?.id ?? null, ms, at: new Date().toISOString() }, null, 1))
  console.log(`  ${card.pass ? 'PASS' : 'FAIL'} ${Object.entries(card.gates).filter(([, v]) => !v).map(([k]) => k).join(', ')} · ${card.notes.slice(0, 2).join(' | ')}`)
  if (!existsSync(join(dir, 'view-photo.jpg'))) console.log('  (no photograph — is the app running on :3000?)')
}
