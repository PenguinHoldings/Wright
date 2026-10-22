/**
 * The designer agent, end to end (docs/archive/designer-agent.md) — the prototype harness.
 * Each turn the model sees the room's state, the checker's problems, a dimensioned plan and a
 * viewport screenshot from the room's fixed camera (the app's own 3D, captured from /bake — no
 * rendering cost), then acts through the tools. Runs on the owner's dev subscriptions.
 *
 *   npx tsx engine/scripts/designer-agent.ts --client laila [--room reception] [--turns 14]
 * Needs the app on :3000 (the bake page). DEV_LLM=opencode (default, Kimi K3; the Codex plan is cancelled).
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { plan as getPlan, resolveDesign, type Design } from '../src'
import { AGENT_SYSTEM, applyToDesign, compositionFor, describeState, draftFromKit, draftFromReference, kit as getKit, kitBrief, matchReferences, reference as getReference, referenceBrief, newSession, planSvg, problems, run, sessionFromDesign, TURN_SCHEMA, worldFor, type Action, type Session } from '../src/agent'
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
const KIT = flag('--kit', '') ? getKit(flag('--kit', '')) : undefined
/** Recreate a reference room (data/references/): laid in as the draft, the agent adapts it. */
// `--reference auto`: the best-matching reference for this client and room (resolved below).
const REF_ARG = flag('--reference', '')
let REF = REF_ARG && REF_ARG !== 'auto' ? getReference(REF_ARG) : undefined
let CLASHES: string[] = []
const APP = flag('--app', 'http://localhost:3000')
const API = flag('--api', 'http://localhost:8000')
/** Revise a reviewed version from the senior designer's markup (and submit the next version). */
const REVIEW = flag('--review', '')
const SUBMIT = args.includes('--submit') || !!REVIEW
const OUT = flag('--out', join(tmpdir(), 'wright-agent', `${client.id}-${roomType}`))
mkdirSync(OUT, { recursive: true })

const plan = getPlan(planId)
const room = plan.rooms.find((r) => r.type === roomType || r.id === roomType)!
const profile = { ...profileFromEvidence(client.evidence, { vetoes: client.vetoes }), lifestyle: client.lifestyle as never, evidence: undefined }
interface Reviewed { id: string; version: number; design: Design; kit_id: string | null; room_id: string; markups: { note: string; piece?: string | null; view: string; x?: number | null; y?: number | null }[]; verdict_note: string; reviewer: string | null; status: string }
const reviewed: Reviewed | null = REVIEW ? await (await fetch(`${API}/api/reviews/${REVIEW}`)).json() as Reviewed : null
if (reviewed && reviewed.status !== 'changes') throw new Error(`Review ${REVIEW} is ${reviewed.status}; only "changes" can be revised`)
const base: Design = reviewed ? reviewed.design : tasteDesign(planId, profile, 'super_lux')
if (REF_ARG === 'auto') {
  const ranked = matchReferences(profile, room.type, room)
  console.log(`references for ${client.name}: ${ranked.map((r) => `${r.ref.id} ${r.score}`).join(', ') || 'none fit'}`)
  REF = ranked[0]?.ref
  CLASHES = ranked[0]?.clashes ?? []
}

// ─── The trace: everything the agent saw and did, turn by turn (engine/scripts/run-report.ts) ───

const tracePath = join(OUT, 'trace.jsonl')
if (!args.includes('--resume')) writeFileSync(tracePath, '')
const trace = (entry: Record<string, unknown>) => appendFileSync(tracePath, `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`)
trace({ kind: 'run', client: client.name, brief: client.brief, vetoes: client.vetoes, seats: client.seats ?? null, plan: planId, room: room.id, kit: KIT?.id ?? null, reference: REF?.id ?? null, review: REVIEW || null, model: process.env.DEV_LLM === 'claude' ? `claude:${process.env.CLAUDE_MODEL ?? 'sonnet'}` : process.env.DEV_LLM ?? 'opencode', turns: TURNS, system: AGENT_SYSTEM })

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
  await sharp(Buffer.from(planSvg(s.world, 90, s.styling))).png().toFile(file)
  return file
}

// ─── The baseline: today's recipe layout, seen from the same camera ────────

const resolved = resolveDesign(base).rooms.find((x) => x.room.id === room.id)!
const baseline: Design = { ...base, rooms: { ...base.rooms, [room.id]: { finishes: {}, furniture: {}, arrangement: { placements: resolved.layout.placements.map((p) => ({ ...p, entry: resolved.furniture[p.slot]?.id })) } } } }
await look(baseline, 'baseline')
trace({ kind: 'baseline', images: { view: 'baseline.jpg' }, note: 'the automatic layout, from the same camera' })

// ─── The loop ──────────────────────────────────────────────────────────────

const session = reviewed
  ? Object.assign(sessionFromDesign(reviewed.design, room.id, profile, KIT, { seats: client.seats }), { budget: 450000 })
  : newSession(worldFor(plan, room), 'super_lux', profile, 450000, KIT, { seats: client.seats })
const composition = KIT ? compositionFor(KIT, room.type, room) : undefined
let log: string[] = [`# ${client.name} — ${room.name}\n\n${client.brief}\n`]
// The senior designer's notes stay in front of the agent every turn of a revision, not just the first.
const pinAt = (m: Reviewed['markups'][number]) => m.piece ? `[${m.piece}]` : m.view === 'camera' && m.x != null ? `[in the view, ${Math.round(m.x * 100)}% across, ${Math.round((m.y ?? 0) * 100)}% down]` : '[general]'
const reviewNotes = reviewed ? `${reviewed.markups.map((m, i) => `${i + 1}. ${pinAt(m)} ${m.note}`).join('\n')}${reviewed.verdict_note ? `\nTheir word: ${reviewed.verdict_note}` : ''}` : ''
let results = 'This is the first turn: the room is empty.'
let thoughts: string[] = []
let startTurn = 1
// State is saved after every turn; --resume carries on from it (a slow model turn loses nothing).
const statePath = join(OUT, 'state.json')
if (args.includes('--resume') && existsSync(statePath)) {
  const st = JSON.parse(readFileSync(statePath, 'utf8'))
  session.world.pieces = st.pieces; session.custom = st.custom; session.finishes = st.finishes
  session.styling = st.styling ?? session.styling; session.soft = st.soft ?? session.soft; session.paint = st.paint ?? session.paint; session.checkpoint = st.checkpoint ?? session.checkpoint
  results = st.results; thoughts = st.thoughts; log = st.log; startTurn = st.turn + 1
  console.log(`resuming at turn ${startTurn} with ${session.world.pieces.length} pieces`)
} else if (reviewed) {
  // The senior designer's markup is the brief for this round.
  results = `THE SENIOR DESIGNER (${reviewed.reviewer ?? 'reviewer'}) SENT VERSION ${reviewed.version} BACK. Address every note, then call done with a note saying what you changed.\n${reviewNotes}`
  log.push(`## Review v${reviewed.version}\n\n${results}\n`)
  await look(applyToDesign(session, base), 'review-before')
  trace({ kind: 'draft', source: `review ${reviewed.id} v${reviewed.version}`, log: reviewNotes.split('\n'), images: { view: 'review-before.jpg' }, problems: problems(session).map((p) => ({ severity: p.severity, message: p.message })), pieces: session.world.pieces.length })
  console.log(`revising review ${reviewed.id} (${reviewed.markups.length} notes)`)
} else if (REF) {
  // Recreating a reference: its recipe, translated into this room, is the first draft (no model).
  const draft = draftFromReference(session, REF)
  results = `The reference has been laid in as your first draft:\n${draft.join('\n')}`
  log.push(`## Reference draft\n\n\`\`\`\n${draft.join('\n')}\n\`\`\`\n`)
  await look(applyToDesign(session, base), 'draft')
  await drawPlan(session, 'plan-draft')
  trace({ kind: 'draft', source: `reference ${REF.id}`, log: draft, images: { plan: 'plan-draft.png', view: 'draft.jpg' }, problems: problems(session).map((p) => ({ severity: p.severity, message: p.message })), pieces: session.world.pieces.length })
  console.log(`reference draft: ${session.world.pieces.length} pieces`)
} else if (KIT) {
  // Inside a kit, the designer's composition is the first draft (no model involved).
  const draft = draftFromKit(session)
  results = `The kit's first draft has been laid down:\n${draft.join('\n')}`
  log.push(`## Kit draft\n\n\`\`\`\n${draft.join('\n')}\n\`\`\`\n`)
  await look(applyToDesign(session, base), 'draft')
  await drawPlan(session, 'plan-draft')
  trace({ kind: 'draft', source: `kit ${KIT.id}`, log: draft, images: { plan: 'plan-draft.png', view: 'draft.jpg' }, problems: problems(session).map((p) => ({ severity: p.severity, message: p.message })), pieces: session.world.pieces.length })
  console.log(`kit draft: ${session.world.pieces.length} pieces`)
}
const save = (turn: number) => writeFileSync(statePath, JSON.stringify({ turn, pieces: session.world.pieces, custom: session.custom, finishes: session.finishes, styling: session.styling, soft: session.soft, paint: session.paint, checkpoint: session.checkpoint, results, thoughts, log }))
const t0 = Date.now()
for (let turn = startTurn; turn <= TURNS && !session.done; turn++) {
  const view = await look(applyToDesign(session, base), `turn-${String(turn).padStart(2, '0')}`)
  const planImg = await drawPlan(session, `plan-${String(turn).padStart(2, '0')}`)
  const prompt = `${AGENT_SYSTEM}

THE CLIENT'S BRIEF (${client.name}): ${client.brief}
Never: ${client.vetoes.join(', ') || 'nothing'}. Grade: Super Lux. Furniture budget for this room: about EGP 450,000.${client.seats ? ` Seats needed at the table: ${client.seats}.` : ''}
${KIT ? `\n${kitBrief(KIT, composition?.note)}\n` : ''}${REF ? `\n${referenceBrief(REF, CLASHES)}\n` : ''}${reviewNotes ? `\nTHE SENIOR DESIGNER'S NOTES ON VERSION ${reviewed!.version} — address every one before done:\n${reviewNotes}\n` : ''}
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
    out = await askCodex<{ thought: string; actions: Action[] }>({ prompt, schema: TURN_SCHEMA, images: [planImg, view], effort: 'medium' }, 3)
  } catch (e) {
    console.log(`turn ${turn}: model failed — ${(e as Error).message.slice(0, 200)} (resume with --resume)`)
    break
  }
  thoughts.push(out.thought.slice(0, 400))
  const turnStart = Date.now()
  results = out.actions.map((a) => `> ${a.tool}${a.entry ? ` ${a.entry}` : ''}${a.id ? ` ${a.id}` : ''}${a.slot ? ` ${a.slot}` : ''}\n${run(session, a)}`).join('\n')
  trace({
    kind: 'turn', turn, prompt: prompt.slice(AGENT_SYSTEM.length).trim(), images: { plan: basename(planImg), view: basename(view) },
    thought: out.thought, actions: out.actions.map((a) => Object.fromEntries(Object.entries(a).filter(([, v]) => v !== null && v !== undefined))),
    results, problems: problems(session).map((p) => ({ severity: p.severity, message: p.message })), pieces: session.world.pieces.length,
    done: session.done, ms: Date.now() - t0, toolMs: Date.now() - turnStart,
  })
  log.push(`## Turn ${turn}\n\n**Thought:** ${out.thought}\n\n\`\`\`\n${results}\n\`\`\`\n`)
  save(turn)
  console.log(`turn ${turn} (${Math.round((Date.now() - t0) / 1000)}s): ${out.actions.map((a) => a.tool).join(', ')} — ${out.thought.slice(0, 110)}`)
}
const final = applyToDesign(session, base)
await look(final, 'final')
await drawPlan(session, 'plan-final')
trace({ kind: 'final', done: session.done, note: session.note, images: { plan: 'plan-final.png', view: 'final.jpg' }, problems: problems(session).map((p) => ({ severity: p.severity, message: p.message })), pieces: session.world.pieces.length, ms: Date.now() - t0 })
log.push(`## Final\n\n${describeState(session)}\n\nNote to the client: ${session.note || '(none)'}\n`)
writeFileSync(join(OUT, 'log.md'), log.join('\n'))
writeFileSync(join(OUT, 'design.json'), JSON.stringify(final, null, 1))
console.log(`${session.done ? 'done' : 'stopped'} in ${Math.round((Date.now() - t0) / 1000)} s → ${OUT}`)
if (SUBMIT && session.done) {
  const r = await fetch(`${API}/api/reviews`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
    title: `${client.name} — ${room.name}`, brief: client.brief, room_id: room.id, kit_id: KIT?.id ?? reviewed?.kit_id ?? null,
    design: final, agent_note: session.note, parent_id: reviewed?.id ?? null,
  }) })
  const j = await r.json() as { id?: string; version?: number }
  writeFileSync(join(OUT, 'review.json'), JSON.stringify(j, null, 1))
  console.log(r.ok ? `submitted for review: ${j.id} (v${j.version}) → ${APP}/studio/reviews/${j.id}` : `submit failed: ${r.status}`)
}
await browser.close()
