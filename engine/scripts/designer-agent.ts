/**
 * The designer agent, end to end (docs/designer-agent.md) — the prototype harness.
 * Each turn the model sees the room's state, the checker's problems, a dimensioned plan and a
 * viewport screenshot from the room's fixed camera (the app's own 3D, captured from /bake — no
 * rendering cost), then acts through the tools. Runs on the owner's dev subscriptions.
 *
 *   npx tsx engine/scripts/designer-agent.ts --client laila [--room reception] [--turns 14]
 * Needs the app on :3000 (the bake page). DEV_LLM=opencode (default, Kimi K3; the Codex plan is cancelled).
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { plan as getPlan, resolveDesign, type Design } from '../src'
import { AGENT_SYSTEM, applyToDesign, describeState, newSession, planSvg, run, TURN_SCHEMA, worldFor, type Action, type Session } from '../src/agent'
import { profileFromEvidence, tasteDesign } from '../src/taste'
import { CLIENTS } from './agent-personas'
import { askCodex } from './codex'

const root = join(import.meta.dirname, '../..')
const require = createRequire(join(root, 'package.json'))
const sharp = require('sharp')
const { chromium } = require('playwright')

const args = process.argv.slice(2)
const flag = (n: string, d: string) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1]! : d }
const client = CLIENTS.find((c) => c.id === flag('--client', 'laila'))!
const planId = flag('--plan', 'compound-3br-165')
const roomType = flag('--room', 'reception')
const TURNS = Number(flag('--turns', '14'))
const APP = flag('--app', 'http://localhost:3000')
const OUT = flag('--out', join(tmpdir(), 'wright-agent', `${client.id}-${roomType}`))
mkdirSync(OUT, { recursive: true })

const plan = getPlan(planId)
const room = plan.rooms.find((r) => r.type === roomType || r.id === roomType)!
const profile = { ...profileFromEvidence(client.evidence, { vetoes: client.vetoes }), lifestyle: client.lifestyle as never, evidence: undefined }
const base: Design = tasteDesign(planId, profile, 'super_lux')

// ─── Eyes: the viewport from the room's fixed camera, and the plan ─────────

const toB64 = (s: string) => Buffer.from(s, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
/** Mirrors app/lib/share.ts compact(). */
function token(d: Design): string {
  const rooms = Object.fromEntries(Object.entries(d.rooms).map(([id, r]) => [id, Object.fromEntries(Object.entries(r).filter(([, v]) => v !== undefined && !(typeof v === 'object' && v && !Object.keys(v).length)))]).filter(([, r]) => Object.keys(r as object).length))
  return toB64(JSON.stringify({ p: d.plan, l: d.look, g: d.grade, b: d.budget_egp ?? undefined, f: Object.keys(d.finishes).length ? d.finishes : undefined, r: Object.keys(rooms).length ? rooms : undefined, t: d.taste ? { ...d.taste, answers: undefined, evidence: undefined } : undefined, x: d.custom?.length ? d.custom : undefined }))
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--enable-gpu', '--use-angle=d3d11', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } })

async function look(d: Design, name: string): Promise<string> {
  const file = join(OUT, `${name}.jpg`)
  await page.goto(`${APP}/bake?d=${token(d)}&room=${room.id}&cam=fixed`)
  await page.waitForFunction(() => document.querySelector('[data-testid=status]')?.textContent === 'ready', null, { timeout: 120000 }).catch(() => {})
  await page.waitForTimeout(1500)
  await page.screenshot({ path: file, type: 'jpeg', quality: 80 })
  return file
}
async function drawPlan(s: Session, name: string): Promise<string> {
  const file = join(OUT, `${name}.png`)
  await sharp(Buffer.from(planSvg(s.world))).png().toFile(file)
  return file
}

// ─── The baseline: today's recipe layout, seen from the same camera ────────

const resolved = resolveDesign(base).rooms.find((x) => x.room.id === room.id)!
const baseline: Design = { ...base, rooms: { ...base.rooms, [room.id]: { finishes: {}, furniture: {}, arrangement: { placements: resolved.layout.placements.map((p) => ({ ...p, entry: resolved.furniture[p.slot]?.id })) } } } }
await look(baseline, 'baseline')

// ─── The loop ──────────────────────────────────────────────────────────────

const session = newSession(worldFor(plan, room), 'super_lux', profile, 450000)
const log: string[] = [`# ${client.name} — ${room.name}\n\n${client.brief}\n`]
let results = 'This is the first turn: the room is empty.'
const thoughts: string[] = []
const t0 = Date.now()
for (let turn = 1; turn <= TURNS && !session.done; turn++) {
  const view = await look(applyToDesign(session, base), `turn-${String(turn).padStart(2, '0')}`)
  const planImg = await drawPlan(session, `plan-${String(turn).padStart(2, '0')}`)
  const prompt = `${AGENT_SYSTEM}

THE CLIENT'S BRIEF (${client.name}): ${client.brief}
Never: ${client.vetoes.join(', ') || 'nothing'}. Grade: Super Lux. Furniture budget for this room: about EGP 450,000.

TURN ${turn} of ${TURNS}${turn >= TURNS - 1 ? ' — finish now: fix errors and call done.' : ''}

THE ROOM NOW:
${describeState(session)}

RESULTS OF YOUR LAST ACTIONS:
${results}

YOUR EARLIER THOUGHTS:
${thoughts.slice(-5).map((t) => `- ${t}`).join('\n') || '- (none yet)'}

Attached: image 1 = the plan from above; image 2 = the room through the fixed camera.`
  let out: { thought: string; actions: Action[] }
  try {
    out = await askCodex<{ thought: string; actions: Action[] }>({ prompt, schema: TURN_SCHEMA, images: [planImg, view], effort: 'medium' })
  } catch (e) {
    console.log(`turn ${turn}: model failed — ${(e as Error).message}`)
    break
  }
  thoughts.push(out.thought.slice(0, 400))
  results = out.actions.map((a) => `> ${a.tool}${a.entry ? ` ${a.entry}` : ''}${a.id ? ` ${a.id}` : ''}${a.slot ? ` ${a.slot}` : ''}\n${run(session, a)}`).join('\n')
  log.push(`## Turn ${turn}\n\n**Thought:** ${out.thought}\n\n\`\`\`\n${results}\n\`\`\`\n`)
  console.log(`turn ${turn} (${Math.round((Date.now() - t0) / 1000)}s): ${out.actions.map((a) => a.tool).join(', ')} — ${out.thought.slice(0, 110)}`)
}
const final = applyToDesign(session, base)
await look(final, 'final')
await drawPlan(session, 'plan-final')
log.push(`## Final\n\n${describeState(session)}\n\nNote to the client: ${session.note || '(none)'}\n`)
writeFileSync(join(OUT, 'log.md'), log.join('\n'))
writeFileSync(join(OUT, 'design.json'), JSON.stringify(final, null, 1))
console.log(`${session.done ? 'done' : 'stopped'} in ${Math.round((Date.now() - t0) / 1000)} s → ${OUT}`)
await browser.close()
