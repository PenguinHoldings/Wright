/**
 * Simulated buyers, end to end and free (dev subscriptions; docs/archive/taste-intake.md §Testing).
 * A model plays each persona — a Cairo buyer with a life story — through the real intake:
 *  1. the designer interview, against the running API (/api/taste/interview);
 *  2. the swipe deck, LOOKING at each photograph (vision) and tapping details;
 *  3. held-out: it rates rooms it never saw, 1–5 — does Wright's fitted model predict them?
 *  4. the brief (/api/taste/brief): "does this feel like me?", 1–10, and what's wrong.
 * Ablations reuse the same answers: prior only, interview only, deck only, both.
 *
 *   DEV_LLM=opencode npx tsx engine/scripts/persona-sim.ts [--personas 6] [--jobs 3] [--swipes 14]
 * Needs the API on :8000 (TASTE_LLM=opencode for a real interview).
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { briefInput, DECK, fit, nextCard, predict, profileFromEvidence, type Evidence } from '../src/taste'
import { askCodex, pool } from './codex'

const root = join(import.meta.dirname, '../..')
const args = process.argv.slice(2)
const flag = (n: string, d: string) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1]! : d }
const N = Number(flag('--personas', '6'))
const JOBS = Number(flag('--jobs', '3'))
const SWIPES = Number(flag('--swipes', '14'))
const API = flag('--api', 'http://localhost:8000')
const OUT = flag('--out', join(tmpdir(), 'wright-persona-sim'))
mkdirSync(OUT, { recursive: true })
const img = (id: string) => join(root, `app/public/taste/deck/${id}.jpg`)

interface Persona { name: string; story: string; taste: string }

const personas = (await askCodex<{ personas: Persona[] }>({
  prompt: `Invent ${N} distinct upper-class Egyptian home buyers (or couples, speaking as one person) finishing a new core-and-shell apartment in a Cairo compound. Make them genuinely different in taste and life — e.g. a young couple who love bare Japandi calm; a family who want a grand classic salon for guests; someone who loves contemporary Arabic craft (mashrabiya, brass, arches); a colour-loving maximalist; a moody-dark-wood hotel-bar lover; a Sahel-white Mediterranean soul. For each: name; story (90-120 words: family, current home and what they love/hate about it, places that felt like home, how they host, what they own and keep); taste (60-80 words: their REAL visual taste in concrete terms — colours, materials, wood, metals, forms, pattern, clutter — which they would never state this precisely themselves).`,
  schema: { type: 'object', additionalProperties: false, required: ['personas'], properties: { personas: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['name', 'story', 'taste'], properties: { name: { type: 'string' }, story: { type: 'string' }, taste: { type: 'string' } } } } } },
})).personas.slice(0, N)

const as = (p: Persona) => `You are role-playing ${p.name}, a real person. Your life: ${p.story}\nYour true taste (you FEEL this, you don't recite it): ${p.taste}\nStay in character. Answer like a real client: natural, sometimes vague, 1-3 sentences, never using design jargon or listing your taste.`

async function post<T>(path: string, body: unknown): Promise<{ status: number; json: T | null }> {
  const r = await fetch(`${API}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  return { status: r.status, json: r.status === 200 ? ((await r.json()) as T) : null }
}

type Turn = { role: 'designer' | 'person'; text: string }
interface InterviewOut { reply: string; done: boolean; signals: { token: string; sign: 1 | -1; strength: number; quote: string }[]; vetoes: string[]; rooms: { room: string; feel: string }[]; anchors: string[]; keep: string[] }

async function simulate(p: Persona, k: number) {
  const log: string[] = [`# ${p.name}\n\n${p.story}\n\nHidden taste: ${p.taste}\n`]
  // 1. Interview
  const opening = await (await fetch(`${API}/api/taste/interview/opening`)).json() as { reply: string }
  const chat: Turn[] = [{ role: 'designer', text: opening.reply }]
  const said: Evidence[] = []
  const vetoes = new Set<string>()
  const notes = { rooms: {} as Record<string, string>, anchors: [] as string[], keep: [] as string[] }
  for (let turn = 0; turn < 6; turn++) {
    const { answer } = await askCodex<{ answer: string }>({
      prompt: `${as(p)}\n\nYour interior designer is interviewing you.\n${chat.map((m) => `${m.role === 'designer' ? 'DESIGNER' : 'YOU'}: ${m.text}`).join('\n')}\n\nReply to the designer's last question.`,
      schema: { type: 'object', additionalProperties: false, required: ['answer'], properties: { answer: { type: 'string' } } },
    })
    chat.push({ role: 'person', text: answer })
    const r = await post<InterviewOut>('/api/taste/interview', { messages: chat })
    if (!r.json) break
    for (const s of r.json.signals) said.push({ kind: 'said', token: s.token, sign: s.sign, strength: s.strength, quote: s.quote.slice(0, 200) })
    r.json.vetoes.forEach((v) => vetoes.add(v))
    for (const x of r.json.rooms) notes.rooms[x.room] = x.feel
    notes.anchors.push(...r.json.anchors)
    notes.keep.push(...r.json.keep)
    chat.push({ role: 'designer', text: r.json.reply })
    if (r.json.done) break
  }
  log.push('## Interview\n', ...chat.map((m) => `**${m.role}:** ${m.text}`), `\nSignals: ${said.map((e) => e.kind === 'said' ? `${e.sign < 0 ? '−' : '+'}${e.token}` : '').join(', ')}\n`)

  // 2. Deck
  const swipes: Evidence[] = []
  for (let i = 0; i < SWIPES; i++) {
    const c = nextCard([...said, ...swipes])
    if (!c) break
    const v = await askCodex<{ verdict: 'keep' | 'pass' | 'love'; loved: number[]; disliked: number[] }>({
      prompt: `${as(p)}\n\nYou're swiping through photos of rooms: could you live in this one? verdict: "love" (you'd love it), "keep" (you could live with it), "pass" (not for you). Then, from these details, which caught your eye positively (loved) or negatively (disliked)? Indexes only, 0-2 each:\n${c.elements.map((e, j) => `${j}: ${e.label}`).join('\n')}`,
      schema: { type: 'object', additionalProperties: false, required: ['verdict', 'loved', 'disliked'], properties: { verdict: { type: 'string', enum: ['keep', 'pass', 'love'] }, loved: { type: 'array', items: { type: 'integer' } }, disliked: { type: 'array', items: { type: 'integer' } } } },
      images: [img(c.id)],
    })
    const ok = (xs: number[]) => [...new Set(xs)].filter((j) => j >= 0 && j < c.elements.length)
    swipes.push({ kind: 'swipe', card: c.id, verdict: v.verdict, loved: ok(v.loved), disliked: ok(v.disliked) })
  }
  log.push('## Deck\n', ...swipes.map((e) => e.kind === 'swipe' ? `- ${e.card}: ${e.verdict}${e.loved?.length ? ` ♥ ${e.loved.map((j) => DECK.find((c) => c.id === e.card)!.elements[j]!.label).join(', ')}` : ''}` : ''))

  // 3. Held-out ratings on rooms never shown
  const seen = new Set(swipes.map((e) => (e as { card: string }).card))
  const held = DECK.filter((c) => !seen.has(c.id)).sort((a, b) => ((a.id.length * 7 + k) % 11) - ((b.id.length * 7 + k) % 11)).slice(0, 10)
  const ratings = await pool(held, 2, async (c) => (await askCodex<{ rating: number }>({
    prompt: `${as(p)}\n\nHow much would you like to live in a room like this? rating 1 (hate it) to 5 (love it).`,
    schema: { type: 'object', additionalProperties: false, required: ['rating'], properties: { rating: { type: 'integer', minimum: 1, maximum: 5 } } },
    images: [img(c.id)],
  })).rating)
  const score = (ev: Evidence[]) => { const f = fit(ev); return spearman(held.map((c) => predict(f, c).p), ratings) }
  const result = { name: p.name, prior: score([]), said: score(said), deck: score(swipes), both: score([...said, ...swipes]), cards: swipes.length, signals: said.length, brief: 0, wrong: '' }

  // 4. The brief, judged by the person it describes
  const profile = profileFromEvidence([...said, ...swipes], { vetoes: [...vetoes] })
  const draft = { headline: '', story: '', genre: '', rooms: notes.rooms, tensions: [], anchors: notes.anchors.slice(0, 5), keep: notes.keep.slice(0, 6), by: 'template' as const }
  const b = await post<{ headline: string; story: string; genre: string; rooms: Record<string, string>; tensions: { between: string; resolve: string }[] }>('/api/taste/brief', { evidence: briefInput({ ...profile, brief: draft }), genre: '' })
  if (b.json) {
    const text = `${b.json.headline}\n\n${b.json.story}\n\nStyle: ${b.json.genre}\nRooms: ${Object.entries(b.json.rooms).map(([r, f]) => `${r}: ${f}`).join('; ')}\nTensions: ${b.json.tensions.map((t) => `${t.between} → ${t.resolve}`).join('; ')}`
    const j = await askCodex<{ score: number; wrong: string }>({
      prompt: `${as(p)}\n\nYour designer wrote this brief about you after one conversation and some photos:\n\n${text}\n\nBe honest and critical. score 1-10: how much does it feel like you? wrong: what it got wrong or missed (one sentence, or "nothing").`,
      schema: { type: 'object', additionalProperties: false, required: ['score', 'wrong'], properties: { score: { type: 'integer', minimum: 1, maximum: 10 }, wrong: { type: 'string' } } },
    })
    result.brief = j.score
    result.wrong = j.wrong
    log.push(`\n## Brief (${j.score}/10 — ${j.wrong})\n\n${text}`)
  }
  log.push(`\n## Held-out prediction (Spearman)\nprior ${f2(result.prior)} · interview ${f2(result.said)} · deck ${f2(result.deck)} · both ${f2(result.both)}`)
  writeFileSync(join(OUT, `${k}-${p.name.replace(/\W+/g, '-')}.md`), log.join('\n'))
  console.log(`✓ ${p.name}: both ${f2(result.both)} (deck ${f2(result.deck)}, interview ${f2(result.said)}), brief ${result.brief}/10`)
  return result
}

function spearman(a: number[], b: number[]) {
  const rank = (xs: number[]) => { const o = xs.map((x, i) => ({ x, i })).sort((p, q) => p.x - q.x); const r = new Array(xs.length); for (let i = 0; i < o.length;) { let j = i; while (j + 1 < o.length && o[j + 1]!.x === o[i]!.x) j++; for (let k = i; k <= j; k++) r[o[k]!.i] = (i + j) / 2; i = j + 1 } return r as number[] }
  const ra = rank(a), rb = rank(b)
  const m = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length
  const ma = m(ra), mb = m(rb)
  let n = 0, da = 0, db = 0
  for (let i = 0; i < ra.length; i++) { n += (ra[i]! - ma) * (rb[i]! - mb); da += (ra[i]! - ma) ** 2; db += (rb[i]! - mb) ** 2 }
  return da && db ? n / Math.sqrt(da * db) : 0
}
const f2 = (x: number) => x.toFixed(2)

console.log(`${personas.length} personas → ${OUT}`)
const results = (await pool(personas, JOBS, async (p, k) => { try { return await simulate(p, k) } catch (e) { console.log(`✗ ${p.name}: ${(e as Error).message}`); return null } })).filter((r) => r !== null)
const avg = (key: 'prior' | 'said' | 'deck' | 'both' | 'brief') => f2(results.reduce((s, r) => s + r[key], 0) / Math.max(1, results.length))
console.log(`\nHeld-out rank correlation with what each persona actually liked (${results.length} personas, 10 unseen rooms each):`)
console.log(`  prior only ${avg('prior')} · interview only ${avg('said')} · deck only ${avg('deck')} · interview + deck ${avg('both')}`)
console.log(`Brief "feels like me": ${avg('brief')}/10`)
for (const r of results) console.log(`  ${r.name}: ${r.brief}/10 — ${r.wrong}`)
writeFileSync(join(OUT, 'summary.json'), JSON.stringify(results, null, 1))
