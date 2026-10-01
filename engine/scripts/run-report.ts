/**
 * The run viewer: one self-contained HTML page per designer-agent run (images embedded), stepping
 * through what the agent saw and did — the setup, the draft, then every turn: the exact prompt
 * (beyond the fixed rulebook), the plan and the camera view it looked at, its thought, its actions,
 * what each tool answered, and the checker's problems afterwards. Two runs side by side to compare.
 *   npx tsx engine/scripts/run-report.ts <runDir> [<runDir2>] [--out file.html]
 * Reads <runDir>/trace.jsonl (written by designer-agent.ts) and the images beside it.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'

const args = process.argv.slice(2)
const flag = (n: string, d: string) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1]! : d }
const dirs = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--out')
if (!dirs.length) throw new Error('usage: run-report.ts <runDir> [<runDir2>] [--out file.html]')

type Entry = Record<string, unknown> & { kind: string; images?: Record<string, string> }
interface Run { dir: string; entries: Entry[] }

const runs: Run[] = dirs.map((dir) => {
  const file = join(dir, 'trace.jsonl')
  if (!existsSync(file)) throw new Error(`${dir} has no trace.jsonl (runs before 2026-10-01 weren't traced)`)
  return { dir, entries: readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Entry) }
})

const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const img = (dir: string, name?: string) => {
  if (!name) return ''
  const f = join(dir, name)
  if (!existsSync(f)) return `<div class="missing">${esc(name)} missing</div>`
  const mime = name.endsWith('.png') ? 'image/png' : 'image/jpeg'
  return `<img loading="lazy" src="data:${mime};base64,${readFileSync(f).toString('base64')}" alt="${esc(name)}">`
}
const problems = (ps: unknown) => {
  const list = (ps as { severity: string; message: string }[] | undefined) ?? []
  const errors = list.filter((p) => p.severity === 'error'), warns = list.filter((p) => p.severity !== 'error')
  return `<div class="problems"><span class="pill ${errors.length ? 'err' : 'ok'}">${errors.length} error${errors.length === 1 ? '' : 's'}</span><span class="pill warn">${warns.length} warning${warns.length === 1 ? '' : 's'}</span>
  ${list.length ? `<ul>${list.map((p) => `<li class="${p.severity === 'error' ? 'e' : 'w'}">${esc(p.message)}</li>`).join('')}</ul>` : ''}</div>`
}

function card(run: Run, e: Entry): string {
  const pics = `<div class="pics">${img(run.dir, e.images?.plan)}${img(run.dir, e.images?.view)}</div>`
  if (e.kind === 'run') {
    return `<section class="card run"><h2>${esc(e.client)} — ${esc(e.room)}</h2>
      <p class="brief">${esc(e.brief)}</p>
      <dl><dt>Never</dt><dd>${esc((e.vetoes as string[]).join(', ') || '—')}</dd><dt>Seats</dt><dd>${esc(e.seats ?? '—')}</dd><dt>Plan</dt><dd>${esc(e.plan)}</dd>
      <dt>Started from</dt><dd>${esc(e.reference ? `reference ${e.reference}` : e.kit ? `kit ${e.kit}` : e.review ? `review ${e.review}` : 'an empty room')}</dd><dt>Model</dt><dd>${esc(e.model)}</dd><dt>Turn limit</dt><dd>${esc(e.turns)}</dd></dl>
      <details><summary>The rulebook it gets every turn (system prompt)</summary><pre>${esc(e.system)}</pre></details></section>`
  }
  if (e.kind === 'baseline') return `<section class="card"><h3>Baseline</h3><p class="muted">${esc(e.note)}</p>${pics}</section>`
  if (e.kind === 'draft') {
    return `<section class="card"><h3>Draft — ${esc(e.source)} <span class="muted">(no model)</span></h3>${pics}${problems(e.problems)}
      <details><summary>What was laid down</summary><pre>${esc((e.log as string[]).join('\n'))}</pre></details></section>`
  }
  if (e.kind === 'turn') {
    const actions = (e.actions as Record<string, unknown>[]).map((a) => {
      const { tool, ...rest } = a
      return `<li><b>${esc(tool)}</b> <code>${esc(Object.entries(rest).map(([k, v]) => `${k}=${typeof v === 'object' ? JSON.stringify(v) : v}`).join(' '))}</code></li>`
    }).join('')
    return `<section class="card turn" id="${basename(run.dir)}-t${e.turn}"><h3>Turn ${esc(e.turn)} <span class="muted">· ${Math.round(Number(e.ms) / 1000)} s in · ${esc(e.pieces)} pieces${e.done ? ' · called done' : ''}</span></h3>
      <p class="label">What it saw</p>${pics}
      <details><summary>The prompt beyond the rulebook (brief, room state, last results, earlier thoughts)</summary><pre>${esc(e.prompt)}</pre></details>
      <p class="label">What it thought</p><blockquote>${esc(e.thought)}</blockquote>
      <p class="label">What it did</p><ol class="actions">${actions}</ol>
      <details><summary>What the tools answered</summary><pre>${esc(e.results)}</pre></details>
      <p class="label">Checker afterwards</p>${problems(e.problems)}</section>`
  }
  if (e.kind === 'final') {
    return `<section class="card final"><h3>${e.done ? 'Done' : 'Stopped at the turn limit'} <span class="muted">· ${Math.round(Number(e.ms) / 1000)} s · ${esc(e.pieces)} pieces</span></h3>${pics}${problems(e.problems)}
      ${e.note ? `<p class="label">Its note to the client</p><blockquote>${esc(e.note)}</blockquote>` : ''}</section>`
  }
  return ''
}

/** A one-line strip per run: errors over the turns, so an oscillation or a stuck stretch shows at a glance. */
function strip(run: Run): string {
  const turns = run.entries.filter((e) => e.kind === 'turn')
  const max = Math.max(1, ...turns.map((t) => (t.problems as { severity: string }[]).filter((p) => p.severity === 'error').length))
  return `<div class="strip">${turns.map((t) => {
    const n = (t.problems as { severity: string }[]).filter((p) => p.severity === 'error').length
    const tools = (t.actions as { tool: string }[]).map((a) => a.tool)
    return `<a href="#${basename(run.dir)}-t${t.turn}" title="turn ${t.turn}: ${n} errors — ${esc(tools.join(', '))}"><span style="height:${4 + (n / max) * 36}px" class="${n ? 'e' : 'ok'}"></span><i>${t.turn}</i></a>`
  }).join('')}</div>`
}

const column = (run: Run) => `<div class="col"><p class="dir">${esc(run.dir)}</p>${strip(run)}${run.entries.map((e) => card(run, e)).join('')}</div>`

const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Agent run${runs.length > 1 ? 's compared' : ''}</title>
<style>
:root{--bg:#f4f1ea;--panel:#fff;--ink:#1c1b19;--mute:#7b766c;--line:#e4dfd4;--err:#b3452c;--warn:#b98a2c;--ok:#4d7a4f}
@media (prefers-color-scheme:dark){:root{--bg:#171614;--panel:#211f1c;--ink:#efe9de;--mute:#9a9286;--line:#34302a}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:14px/1.5 system-ui,sans-serif}
header{padding:20px 24px;border-bottom:1px solid var(--line)}h1{margin:0;font-size:20px}
.cols{display:grid;grid-template-columns:repeat(${runs.length},minmax(0,1fr));gap:16px;padding:16px}
@media (max-width:900px){.cols{grid-template-columns:1fr}}
.dir{color:var(--mute);font-size:12px;word-break:break-all;margin:0 0 8px}
.card{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:14px 16px;margin-bottom:12px}
h2{margin:0 0 6px;font-size:17px}h3{margin:0 0 8px;font-size:15px}.muted{color:var(--mute);font-weight:400}
.brief{margin:0 0 8px}dl{display:grid;grid-template-columns:auto 1fr;gap:2px 12px;margin:0 0 8px;font-size:13px}dt{color:var(--mute)}dd{margin:0}
.pics{display:grid;grid-template-columns:1fr 1.4fr;gap:8px;margin:6px 0}.pics img{width:100%;border-radius:8px;border:1px solid var(--line);background:#fff}
.label{margin:10px 0 4px;font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--mute)}
blockquote{margin:0;padding:8px 12px;border-left:3px solid var(--ink);background:var(--bg);border-radius:6px}
.actions{margin:0;padding-left:20px}.actions code{font-size:12px;color:var(--mute);word-break:break-word}
pre{white-space:pre-wrap;word-break:break-word;font-size:12px;background:var(--bg);padding:10px;border-radius:8px;max-height:420px;overflow:auto}
details{margin:6px 0}summary{cursor:pointer;color:var(--mute);font-size:13px}
.problems ul{margin:6px 0 0;padding-left:18px;font-size:12.5px}.problems li.e{color:var(--err)}.problems li.w{color:var(--mute)}
.pill{display:inline-block;font-size:11.5px;border-radius:99px;padding:1px 8px;margin-right:6px;border:1px solid var(--line)}.pill.err{color:var(--err);border-color:var(--err)}.pill.ok{color:var(--ok);border-color:var(--ok)}.pill.warn{color:var(--warn)}
.strip{display:flex;align-items:flex-end;gap:3px;height:58px;margin:0 0 12px;padding:6px 8px;background:var(--panel);border:1px solid var(--line);border-radius:10px}
.strip a{display:flex;flex-direction:column;align-items:center;text-decoration:none;color:var(--mute);font-size:9px;flex:1}.strip span{width:100%;border-radius:3px}.strip span.e{background:var(--err)}.strip span.ok{background:var(--ok)}.strip i{font-style:normal}
.missing{color:var(--mute);font-size:12px;padding:20px;border:1px dashed var(--line);border-radius:8px}
</style></head><body>
<header><h1>${runs.length > 1 ? 'Agent runs, side by side' : 'Agent run'}</h1><p class="muted" style="margin:4px 0 0">Every turn: what it saw, what it thought, what it did, what the tools answered, and the checker after. The strip shows errors per turn — tall red bars that persist are the agent stuck.</p></header>
<div class="cols">${runs.map(column).join('')}</div></body></html>`

const out = flag('--out', join(dirs[0]!, runs.length > 1 ? 'compare.html' : 'report.html'))
writeFileSync(out, html)
console.log(`${out} (${Math.round(html.length / 1024)} KB)`)
