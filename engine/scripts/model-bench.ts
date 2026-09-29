/**
 * Which OpenCode Go models can run the designer agent? For each model:
 *  1. vision — read a deck photo (a burgundy velvet salon with a chandelier) and answer in JSON;
 *  2. a real agent turn — the saved turn of a run (plan + camera image + state), timed; the
 *     answer is executed on a copy of the room: valid JSON? tool errors? problems before → after?
 *
 *   npx tsx engine/scripts/model-bench.ts --state <run dir with state.json, plan-NN.png, turn-NN.jpg> [--jobs 6]
 */
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { plan as getPlan } from '../src'
import { AGENT_SYSTEM, describeState, newSession, problems, run, TURN_SCHEMA, worldFor, type Action } from '../src/agent'
import { profileFromEvidence } from '../src/taste'
import { CLIENTS } from './agent-personas'
import { pool } from './codex'

const root = join(import.meta.dirname, '../..')
const args = process.argv.slice(2)
const flag = (n: string, d: string) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1]! : d }
const dir = flag('--state', '')
const JOBS = Number(flag('--jobs', '6'))
const OC = join(homedir(), 'AppData/Local/OpenCode/opencode-cli.exe')

function oc(model: string, message: string, files: string[], timeoutMs: number): Promise<{ text: string; ms: number; timedOut: boolean }> {
  return new Promise((resolve) => {
    const t0 = Date.now()
    const p = spawn(OC, ['run', '--pure', '-m', model, ...files.flatMap((f) => ['-f', f]), '--', message], { stdio: ['ignore', 'pipe', 'pipe'] })
    let out = ''
    let timedOut = false
    const timer = setTimeout(() => { timedOut = true; p.kill() }, timeoutMs)
    p.stdout.on('data', (d) => { out += d })
    p.stderr.on('data', (d) => { out += d })
    p.on('close', () => { clearTimeout(timer); resolve({ text: out.replace(new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g'), ''), ms: Date.now() - t0, timedOut }) })
  })
}
const json = (t: string) => { const a = t.indexOf('{'), b = t.lastIndexOf('}'); try { return a >= 0 && b > a ? JSON.parse(t.slice(a, b + 1)) : null } catch { return null } }

const models = (await new Promise<string>((res) => { const p = spawn(OC, ['models', 'opencode-go']); let o = ''; p.stdout.on('data', (d) => { o += d }); p.on('close', () => res(o)) }))
  .split(/\r?\n/).map((l) => l.trim()).filter((l) => l.startsWith('opencode-go/'))

// The agent turn to replay.
const st = JSON.parse(readFileSync(join(dir, 'state.json'), 'utf8'))
const turnNo = String(st.turn + 1).padStart(2, '0')
const planImg = join(dir, `plan-${turnNo}.png`), viewImg = join(dir, `turn-${turnNo}.jpg`)
const client = CLIENTS.find((c) => c.id === 'laila')!
const plan = getPlan('compound-3br-165')
const room = plan.rooms.find((r) => r.type === 'reception')!
const profile = { ...profileFromEvidence(client.evidence, { vetoes: client.vetoes }), lifestyle: client.lifestyle as never }
const fresh = () => { const s = newSession(worldFor(plan, room), 'super_lux', profile, 450000); s.world.pieces = structuredClone(st.pieces); s.custom = structuredClone(st.custom); s.finishes = { ...st.finishes }; return s }
const prompt = `${AGENT_SYSTEM}

THE CLIENT'S BRIEF (${client.name}): ${client.brief}
Never: ${client.vetoes.join(', ')}. Grade: Super Lux. Furniture budget for this room: about EGP 450,000.

TURN ${st.turn + 1} of 16

THE ROOM NOW:
${describeState(fresh())}

RESULTS OF YOUR LAST ACTIONS:
${st.results}

YOUR EARLIER THOUGHTS:
${st.thoughts.slice(-5).map((t: string) => `- ${t}`).join('\n')}

Attached: image 1 = the plan from above; image 2 = the room through the fixed camera.

Reply with ONLY one JSON object matching this JSON Schema (no prose, no code fences, no tools):
${JSON.stringify(TURN_SCHEMA)}`
const tmp = mkdtempSync(join(tmpdir(), 'bench-'))
const instr = join(tmp, 'instructions.md')
writeFileSync(instr, prompt)
const photo = join(root, 'app/public/taste/deck/salon-gilded-classic.jpg')
const before = problems(fresh())

interface Row { model: string; vision: string; visionS: number; turnS: number | null; turn: string; actions: number; toolErrors: number; errorsBefore: number; errorsAfter: number | null; thought: string }
console.log(`${models.length} models · replaying turn ${st.turn + 1} (${before.filter((p) => p.severity === 'error').length} errors, ${before.length} problems)`)
const rows = await pool(models, JOBS, async (model): Promise<Row> => {
  const row: Row = { model: model.replace('opencode-go/', ''), vision: '', visionS: 0, turnS: null, turn: '', actions: 0, toolErrors: 0, errorsBefore: before.filter((p) => p.severity === 'error').length, errorsAfter: null, thought: '' }
  const v = await oc(model, 'Look at the attached photo. Reply with ONLY JSON: {"sofa_colour": string, "chandelier": boolean, "style": string}', [photo], 120000)
  row.visionS = Math.round(v.ms / 1000)
  const vj = json(v.text)
  const seesRed = vj && /burgundy|red|wine|maroon|oxblood|plum|crimson|claret/i.test(String(vj.sofa_colour))
  row.vision = v.timedOut ? 'timeout' : !vj ? (/image|vision|cannot see|can't see|not support/i.test(v.text) ? 'no images' : 'no JSON') : seesRed && vj.chandelier ? 'sees ✓' : `wrong (${String(vj.sofa_colour).slice(0, 20)})`
  if (!row.vision.startsWith('sees')) { console.log(`${row.model}: ${row.vision}`); return row }
  const t = await oc(model, 'Follow the instructions in the attached instructions.md exactly; the other attachments are the images it refers to, in order. Reply with only the JSON object it asks for.', [instr, planImg, viewImg], 420000)
  row.turnS = Math.round(t.ms / 1000)
  const tj = json(t.text) as { thought?: string; actions?: Action[] } | null
  if (t.timedOut) { row.turn = 'timeout'; console.log(`${row.model}: vision ${row.visionS}s, turn timeout`); return row }
  if (!tj?.actions?.length) { row.turn = 'no actions'; console.log(`${row.model}: vision ${row.visionS}s, turn: no valid JSON`); return row }
  const s = fresh()
  const results = tj.actions.map((a) => run(s, { ...a } as Action))
  row.actions = tj.actions.length
  row.toolErrors = results.filter((r) => /^(\w+ )?(failed|unknown|no piece|place \w+: |move \w+: )|must be one of|give w, d/i.test(r)).length
  row.errorsAfter = problems(s).filter((p) => p.severity === 'error').length
  row.thought = (tj.thought ?? '').slice(0, 160)
  row.turn = 'ok'
  console.log(`${row.model}: vision ${row.visionS}s · turn ${row.turnS}s · ${row.actions} actions, ${row.toolErrors} tool errors · errors ${row.errorsBefore}→${row.errorsAfter}`)
  return row
})
rmSync(tmp, { recursive: true, force: true })
writeFileSync(join(dir, 'bench.json'), JSON.stringify(rows, null, 1))
console.log('\nmodel | vision | vision s | turn s | actions | tool errors | errors before→after')
for (const r of rows.sort((a, b) => (a.turn === 'ok' ? 0 : 1) - (b.turn === 'ok' ? 0 : 1) || (a.turnS ?? 999) - (b.turnS ?? 999))) {
  console.log(`${r.model} | ${r.vision} | ${r.visionS} | ${r.turnS ?? '-'} | ${r.actions || '-'} | ${r.turn === 'ok' ? r.toolErrors : '-'} | ${r.turn === 'ok' ? `${r.errorsBefore}→${r.errorsAfter}` : r.turn || '-'}`)
}
void existsSync
