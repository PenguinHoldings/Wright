/**
 * Compare two systems over the evaluation set: validity (scorecard gates, from code) and looks (the
 * blind pairwise critic). Writes <out>/compare-<A>-vs-<B>/{results.json, report.html, calibration.html}.
 *   npx tsx engine/scripts/eval-compare.ts <systemA> <systemB> [--out .eval] [--judges claude:sonnet,opencode:…] [--samples 1] [--cases id,id]
 * A change ships when no gate regresses and B wins clearly more than half its comparisons
 * (win rate = (wins + ½ ties) / n, with a Wilson 95% interval).
 * calibration.html is the owner's blind A/B page: their picks, saved as JSON, measure how far the
 * critic can be trusted per criterion (eval-calibrate.ts).
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { reference, type Scorecard } from '../src/agent'
import { CLIENTS } from './agent-personas'
import { judgePair, RUBRIC, type JudgeResult, type Verdict } from './eval-judge'

const root = join(import.meta.dirname, '../..')
const args = process.argv.slice(2)
const flag = (n: string, d: string) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1]! : d }
const [A, B] = args.filter((x, i) => !x.startsWith('--') && !args[i - 1]?.startsWith('--'))
if (!A || !B) throw new Error('usage: eval-compare.ts <systemA> <systemB>')
const OUT = flag('--out', join(root, '.eval'))
const dir = join(OUT, `compare-${A}-vs-${B}`)
mkdirSync(dir, { recursive: true })
const only = flag('--cases', '').split(',').filter(Boolean)

interface CaseRun { id: string; dir: string; card: Scorecard; meta: { case: { client: string; heldOut: boolean }; reference: string | null } }
const load = (system: string, id: string): CaseRun | null => {
  const d = join(OUT, system, id)
  if (!existsSync(join(d, 'scorecard.json')) || !existsSync(join(d, 'view-photo.jpg'))) return null
  return { id, dir: d, card: JSON.parse(readFileSync(join(d, 'scorecard.json'), 'utf8')), meta: JSON.parse(readFileSync(join(d, 'meta.json'), 'utf8')) }
}
const ids = [...new Set([A, B].flatMap((s) => (existsSync(join(OUT, s)) ? readdirSync(join(OUT, s)) : [])))].filter((id) => !only.length || only.includes(id)).sort()

interface Row { id: string; heldOut: boolean; a: CaseRun; b: CaseRun; judged: JudgeResult | null }
const rows: Row[] = []
for (const id of ids) {
  const a = load(A, id), b = load(B, id)
  if (!a || !b) continue
  const client = CLIENTS.find((c) => c.id === a.meta.case.client)!
  const refId = a.meta.reference ?? b.meta.reference
  const refImg = refId ? join(root, 'app/public', reference(refId).image) : undefined
  console.log(`judging ${id}…`)
  let judged: JudgeResult | null = null
  try {
    judged = await judgePair({
      a: { images: [join(a.dir, 'view-photo.jpg'), join(a.dir, 'view-fixed.jpg')] },
      b: { images: [join(b.dir, 'view-photo.jpg'), join(b.dir, 'view-fixed.jpg')] },
      brief: client.brief, reference: refImg && existsSync(refImg) ? refImg : undefined, tmp: dir,
      samples: Number(flag('--samples', '1')), judges: flag('--judges', 'claude:sonnet').split(','),
    })
  } catch (err) {
    console.log(`  judge failed: ${(err as Error).message.slice(0, 160)}`)
  }
  rows.push({ id, heldOut: a.meta.case.heldOut, a, b, judged })
}

/** Wilson 95% interval for a share p of n. */
const wilson = (p: number, n: number) => {
  if (!n) return [0, 1]
  const z = 1.96, d = 1 + (z * z) / n, c = p + (z * z) / (2 * n), m = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))
  return [Math.max(0, (c - m) / d), Math.min(1, (c + m) / d)]
}
const criteria = RUBRIC.map((c) => c.id)
const tally = Object.fromEntries(criteria.map((c) => {
  const vs = rows.map((r) => r.judged?.final[c]).filter((v): v is Verdict => !!v)
  const wins = vs.filter((v) => v === 'B').length, losses = vs.filter((v) => v === 'A').length, ties = vs.filter((v) => v === 'tie').length
  const n = vs.length, rate = n ? (wins + ties / 2) / n : 0
  return [c, { wins, losses, ties, n, rate, ci: wilson(rate, n) }]
}))
const gates = (s: string) => rows.map((r) => (s === A ? r.a : r.b).card).filter((c) => c.pass).length
const results = { A, B, cases: rows.map((r) => ({ id: r.id, heldOut: r.heldOut, a: r.a.card, b: r.b.card, judged: r.judged })), tally, validity: { [A]: gates(A), [B]: gates(B), of: rows.length } }
writeFileSync(join(dir, 'results.json'), JSON.stringify(results, null, 1))

// ─── The report ─────────────────────────────────────────────────────────────
const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const pic = (f: string) => (existsSync(f) ? `<img src="data:image/jpeg;base64,${readFileSync(f).toString('base64')}">` : '')
const pct = (x: number | null | undefined) => (x === null || x === undefined ? '—' : `${Math.round(x * 100)}%`)
const cardHtml = (c: Scorecard) => `<div class="sc ${c.pass ? 'pass' : 'fail'}"><b>${c.pass ? 'Valid' : 'Not valid'}</b> · ${Object.entries(c.gates).map(([k, v]) => `<span class="${v ? 'ok' : 'no'}">${k}</span>`).join(' ')}
  <div class="m">errors ${c.metrics.errors} · warnings ${c.metrics.warnings} · seats ${c.metrics.seats ?? '—'}/${c.metrics.seatsNeeded ?? '—'} · palette ${pct(c.metrics.palette)} · buyable ${pct(c.metrics.buyable)} · EGP ${c.metrics.furniture.toLocaleString('en-US')}</div>
  ${c.notes.length ? `<ul>${c.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}</div>`
const verdictCell = (r: Row, c: string) => {
  const v = r.judged?.final[c]
  return `<td class="v ${v === 'B' ? 'b' : v === 'A' ? 'a' : 't'}" title="${esc(Object.entries(r.judged?.judges ?? {}).map(([j, x]) => `${j}: ${x.reasons[c] ?? ''}`).join('\n'))}">${v ? (v === 'tie' ? '=' : v === 'B' ? B : A) : '—'}</td>`
}
const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(A)} vs ${esc(B)}</title>
<style>:root{--bg:#f4f1ea;--panel:#fff;--ink:#1c1b19;--mute:#7b766c;--line:#e4dfd4;--a:#8a6d3b;--b:#2f6f5e}
@media (prefers-color-scheme:dark){:root{--bg:#171614;--panel:#211f1c;--ink:#efe9de;--mute:#9a9286;--line:#34302a}}
body{margin:0;background:var(--bg);color:var(--ink);font:14px/1.5 system-ui,sans-serif}main{max-width:1200px;margin:0 auto;padding:20px 16px}
h1{font-size:22px;margin:0 0 4px}.muted{color:var(--mute)}table{border-collapse:collapse;width:100%;background:var(--panel);border:1px solid var(--line);border-radius:12px;overflow:hidden;margin:12px 0}
th,td{padding:7px 10px;border-bottom:1px solid var(--line);text-align:left;font-size:13px}td.v{text-align:center;font-weight:600}td.b{color:var(--b)}td.a{color:var(--a)}td.t{color:var(--mute)}
.case{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:14px;margin:14px 0}.pair{display:grid;grid-template-columns:1fr 1fr;gap:12px}@media(max-width:800px){.pair{grid-template-columns:1fr}}
.pair img{width:100%;border-radius:8px;border:1px solid var(--line);margin-bottom:6px}.sc{font-size:12.5px;margin-top:4px}.sc .ok{color:var(--b)}.sc .no{color:#b3452c;text-decoration:line-through}.sc ul{margin:4px 0 0;padding-left:18px;color:var(--mute)}
.m{color:var(--mute)}details{margin-top:8px}pre{white-space:pre-wrap;font-size:12px;background:var(--bg);padding:8px;border-radius:8px}</style></head><body><main>
<h1>${esc(A)} vs ${esc(B)}</h1><p class="muted">${rows.length} cases (${rows.filter((r) => r.heldOut).length} held out). Validity from code; looks from the blind pairwise critic (both orders, ${esc(flag('--judges', 'claude:sonnet'))}). Hover a verdict for the judge's reasons.</p>
<table><tr><th>Validity</th><th>${esc(A)}</th><th>${esc(B)}</th></tr><tr><td>Rooms passing every gate</td><td>${gates(A)} / ${rows.length}</td><td>${gates(B)} / ${rows.length}</td></tr></table>
<table><tr><th>Criterion</th><th>${esc(B)} wins</th><th>${esc(A)} wins</th><th>ties</th><th>${esc(B)} win rate (95% range)</th></tr>
${criteria.map((c) => { const t = tally[c]!; return `<tr><td>${esc(RUBRIC.find((x) => x.id === c)!.name)}</td><td>${t.wins}</td><td>${t.losses}</td><td>${t.ties}</td><td>${t.n ? `${pct(t.rate)} (${pct(t.ci[0])}–${pct(t.ci[1])})` : '—'}</td></tr>` }).join('')}</table>
<table><tr><th>Case</th>${criteria.map((c) => `<th>${esc(c)}</th>`).join('')}</tr>${rows.map((r) => `<tr><td>${esc(r.id)}${r.heldOut ? ' <span class="muted">(held out)</span>' : ''}</td>${criteria.map((c) => verdictCell(r, c)).join('')}</tr>`).join('')}</table>
${rows.map((r) => `<section class="case"><h3>${esc(r.id)}</h3><div class="pair"><div><p class="muted">${esc(A)}</p>${pic(join(r.a.dir, 'view-photo.jpg'))}${pic(join(r.a.dir, 'view-fixed.jpg'))}${cardHtml(r.a.card)}</div><div><p class="muted">${esc(B)}</p>${pic(join(r.b.dir, 'view-photo.jpg'))}${pic(join(r.b.dir, 'view-fixed.jpg'))}${cardHtml(r.b.card)}</div></div>
${r.judged ? `<details><summary>Judge reasons · agreement between judges ${pct(r.judged.agreement)} · answers that survived the side swap: ${Object.entries(r.judged.judges).map(([j, x]) => `${esc(j)} ${pct(x.consistency)}`).join(', ')}</summary><pre>${esc(Object.entries(r.judged.judges).map(([j, x]) => `${j}\n${Object.entries(x.reasons).map(([c, t]) => `  ${c}: ${t}`).join('\n')}`).join('\n\n'))}</pre></details>` : '<p class="muted">not judged</p>'}</section>`).join('')}
</main></body></html>`
writeFileSync(join(dir, 'report.html'), html)

// ─── The owner's calibration page: the same pairs, blind, sides shuffled ─────
const pairs = rows.map((r, i) => {
  const swap = (i * 7 + r.id.length) % 2 === 1
  const left = swap ? r.b : r.a, right = swap ? r.a : r.b
  return { id: `${A}|${B}|${r.id}`, swap, brief: CLIENTS.find((c) => c.id === r.a.meta.case.client)!.brief, left: [join(left.dir, 'view-photo.jpg'), join(left.dir, 'view-fixed.jpg')], right: [join(right.dir, 'view-photo.jpg'), join(right.dir, 'view-fixed.jpg')] }
})
const crit = RUBRIC.filter((c) => c.id !== 'reference')
const cal = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Calibration</title>
<style>body{margin:0;background:#f4f1ea;color:#1c1b19;font:14px/1.5 system-ui,sans-serif}main{max-width:1100px;margin:0 auto;padding:20px 16px}.pair{background:#fff;border:1px solid #e4dfd4;border-radius:14px;padding:14px;margin:14px 0}
.imgs{display:grid;grid-template-columns:1fr 1fr;gap:10px}.imgs img{width:100%;border-radius:8px;margin-bottom:4px}.q{display:grid;grid-template-columns:1fr auto;gap:6px 12px;align-items:center;margin-top:10px;font-size:13px}
.q div{display:flex;gap:4px}.q button{border:1px solid #d8d2c6;background:#fff;border-radius:99px;padding:3px 10px;cursor:pointer}.q button.on{background:#1c1b19;color:#fff;border-color:#1c1b19}.brief{color:#7b766c;font-size:12.5px}#save{position:sticky;bottom:12px;display:block;margin:16px auto;padding:12px 22px;border-radius:99px;border:0;background:#1c1b19;color:#fff;font-size:14px;cursor:pointer}</style></head><body><main>
<h1>Which room is better?</h1><p class="brief">For each pair, pick Left, Right or Same on each question — judge the design, not the rendering. When you're done, save and send the file back. It's what tells us how far the automatic critic agrees with your eye.</p>
${pairs.map((p) => `<section class="pair" data-id="${esc(p.id)}" data-swap="${p.swap}"><p class="brief">${esc(p.brief)}</p><div class="imgs"><div><b>Left</b>${p.left.map(pic).join('')}</div><div><b>Right</b>${p.right.map(pic).join('')}</div></div>
<div class="q">${crit.map((c) => `<span>${esc(c.question)}</span><div data-c="${c.id}"><button>Left</button><button>Same</button><button>Right</button></div>`).join('')}</div></section>`).join('')}
<button id="save">Save my picks</button>
<script>
document.querySelectorAll('.q div').forEach(g=>g.addEventListener('click',e=>{if(e.target.tagName!=='BUTTON')return;g.querySelectorAll('button').forEach(b=>b.classList.toggle('on',b===e.target))}))
document.getElementById('save').onclick=()=>{const out=[...document.querySelectorAll('.pair')].map(p=>{const swap=p.dataset.swap==='true';const picks={};p.querySelectorAll('.q div').forEach(g=>{const on=g.querySelector('.on');if(!on)return;const t=on.textContent;picks[g.dataset.c]=t==='Same'?'tie':(t==='Left')!==swap?'A':'B'});return{id:p.dataset.id,picks}});const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({at:new Date().toISOString(),pairs:out},null,1)],{type:'application/json'}));a.download='calibration.json';a.click()}
</script></main></body></html>`
writeFileSync(join(dir, 'calibration.html'), cal)
console.log(`\n${join(dir, 'report.html')}\n${join(dir, 'calibration.html')}`)
console.log(`validity: ${A} ${gates(A)}/${rows.length}, ${B} ${gates(B)}/${rows.length}`)
for (const c of criteria) { const t = tally[c]!; if (t.n) console.log(`  ${c}: ${B} win rate ${pct(t.rate)} (${pct(t.ci[0])}–${pct(t.ci[1])}) over ${t.n}`) }
