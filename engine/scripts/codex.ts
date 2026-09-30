/**
 * Dev-only model calls through the owner's subscriptions: free vision and structured answers for
 * offline work — annotating the swipe deck, simulating buyers. Never used by the app or the API.
 *
 * DEV_LLM=opencode (default): `opencode run` on the OpenCode Go plan (Kimi K3 — reads images); the schema
 * goes in the prompt and the answer is repaired against it (bad enum values dropped).
 * DEV_LLM=claude: the owner's Claude subscription through `claude -p` (Sonnet 5 by default; reads images).
 * DEV_LLM=codex: `codex exec` with a JSON schema — the owner's Codex plan was cancelled
 * (2026-09-29), kept only in case it returns.
 */
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'

export interface CodexCall { prompt: string; schema: object; images?: string[]; model?: string; effort?: 'low' | 'medium' | 'high' }

const OPENCODE = [join(homedir(), 'AppData/Local/OpenCode/opencode-cli.exe'), 'opencode'].find((p) => p === 'opencode' || existsSync(p))!

/** A usage-capped plan makes the CLIs retry silently forever: every call gets a hard limit. */
const TIMEOUT_MS = Number(process.env.DEV_LLM_TIMEOUT ?? 360_000)

function run(cmd: string, args: string[], stdin?: string): Promise<string> {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { stdio: [stdin === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'] })
    let out = ''
    const timer = setTimeout(() => { out += '\nerror: timed out (usage limit reached?)'; p.kill() }, TIMEOUT_MS)
    p.stdout.on('data', (d) => { out += d })
    p.stderr.on('data', (d) => { out += d })
    p.on('close', () => { clearTimeout(timer); resolve(out) })
    if (stdin !== undefined) p.stdin!.end(stdin)
  })
}

export async function askCodex<T>(call: CodexCall, tries = 2): Promise<T> {
  // The owner's Codex plan was cancelled (2026-09-29): OpenCode Go is the default.
  const which = process.env.DEV_LLM ?? 'opencode'
  try {
    return which === 'claude' ? await viaClaude<T>(call) : which === 'opencode' ? await viaOpencode<T>(call) : await viaCodex<T>(call)
  } catch (e) {
    if (tries > 1) return askCodex<T>(call, tries - 1)
    throw e
  }
}

async function viaCodex<T>({ prompt, schema, images = [], model = 'gpt-6-astra', effort = 'low' }: CodexCall): Promise<T> {
  const dir = mkdtempSync(join(tmpdir(), 'codex-'))
  try {
    writeFileSync(join(dir, 'schema.json'), JSON.stringify(schema))
    const log = await run('codex', ['exec', '-m', model, '--ignore-user-config', '-c', `model_reasoning_effort="${effort}"`, '-s', 'read-only', '--ephemeral', '--skip-git-repo-check',
      '--output-schema', join(dir, 'schema.json'), '-o', join(dir, 'out.json'), ...images.flatMap((i) => ['-i', i]), '-'],
    `${prompt}\n\nAnswer directly from what you see and know. Do not run any commands.`)
    if (!existsSync(join(dir, 'out.json'))) throw new Error(`codex gave no answer: ${log.split('\n').filter((l) => /error/i.test(l)).slice(-1).join('')}`)
    return JSON.parse(readFileSync(join(dir, 'out.json'), 'utf8')) as T
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

async function viaOpencode<T>({ prompt, schema, images = [] }: CodexCall): Promise<T> {
  const model = process.env.OPENCODE_MODEL ?? 'opencode-go/kimi-k3'
  const full = `${prompt}\n\nReply with ONLY one JSON object matching this JSON Schema (no prose, no code fences, no tools):\n${JSON.stringify(schema)}`
  // Long prompts go in an attached file: Windows caps a command line at ~32k characters.
  const dir = mkdtempSync(join(tmpdir(), 'oc-'))
  const file = join(dir, 'instructions.md')
  writeFileSync(file, full)
  let out: string
  try {
    out = await run(OPENCODE, ['run', '--pure', '-m', model, '-f', file, ...images.flatMap((i) => ['-f', i]), '--',
      'Follow the instructions in the attached instructions.md exactly; the other attachments are the images it refers to, in order. Reply with only the JSON object it asks for.'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
  // Terminal colour codes (ESC [ … m) around the answer.
  const text = out.replace(new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g'), '')
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end < start) throw new Error(`opencode gave no JSON: ${text.slice(-200)}`)
  return repair(JSON.parse(text.slice(start, end + 1)), schema) as T
}

/**
 * The owner's Claude subscription via Claude Code's headless mode (`claude -p`): the prompt and
 * images go in as one stream-json user message (images as base64 blocks), tools are off, and the
 * final result's text is parsed as JSON against the schema. Model: CLAUDE_MODEL (default Sonnet 5).
 */
async function viaClaude<T>({ prompt, schema, images = [] }: CodexCall): Promise<T> {
  const model = process.env.CLAUDE_MODEL ?? 'sonnet'
  const content = [
    ...images.map((f) => ({ type: 'image', source: { type: 'base64', media_type: f.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg', data: readFileSync(f).toString('base64') } })),
    { type: 'text', text: `${prompt}\n\nReply with ONLY one JSON object matching this JSON Schema (no prose, no code fences):\n${JSON.stringify(schema)}` },
  ]
  const out = await run('claude', ['-p', '--model', model, '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose',
    '--system-prompt', 'You answer with one JSON object and nothing else.', '--disallowedTools', 'Bash,Edit,Write,Read,Glob,Grep,WebFetch,WebSearch,Task,NotebookEdit', '--no-session-persistence'],
  JSON.stringify({ type: 'user', message: { role: 'user', content } }) + '\n')
  const result = out.split('\n').map((l) => { try { return JSON.parse(l) as { type?: string; result?: string; is_error?: boolean } } catch { return null } }).find((l) => l?.type === 'result')
  if (!result || result.is_error) throw new Error(`claude gave no answer: ${(result?.result ?? out).slice(0, 200)}`)
  const text = result.result ?? ''
  const a = text.indexOf('{'), b = text.lastIndexOf('}')
  if (a < 0 || b < a) throw new Error(`claude gave no JSON: ${text.slice(0, 200)}`)
  return repair(JSON.parse(text.slice(a, b + 1)), schema as Record<string, unknown>) as T
}

/** Coerce an answer toward a schema: drop unknown enum values and keys, null missing nullables. */
function repair(v: unknown, s: Record<string, unknown>): unknown {
  const any = s.anyOf as Record<string, unknown>[] | undefined
  if (any) {
    if (v === null || v === undefined) return any.some((x) => x.type === 'null') ? null : v
    return repair(v, any.find((x) => x.type !== 'null')!)
  }
  if (s.enum) return (s.enum as unknown[]).includes(v) ? v : undefined
  if (s.type === 'array') {
    const items = (Array.isArray(v) ? v : []).map((x) => repair(x, s.items as Record<string, unknown>)).filter((x) => x !== undefined)
    return s.maxItems ? items.slice(0, s.maxItems as number) : items
  }
  if (s.type === 'object') {
    const props = (s.properties ?? {}) as Record<string, Record<string, unknown>>
    const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
    // An optional key the answer left out stays out (a schema default, not an empty object, fills it).
    const required = new Set((s.required as string[] | undefined) ?? Object.keys(props))
    return Object.fromEntries(Object.entries(props).filter(([k]) => o[k] !== undefined || required.has(k)).map(([k, ps]) => [k, repair(o[k], ps)]).map(([k, x]) => [k, x === undefined ? (JSON.stringify(props[k as string]).includes('"null"') ? null : x) : x]).filter(([, x]) => x !== undefined))
  }
  if (s.type === 'number' && typeof v === 'number') return Math.max((s.minimum as number) ?? -Infinity, Math.min((s.maximum as number) ?? Infinity, v))
  return v
}

/** Run async jobs a few at a time. */
export async function pool<T, R>(items: T[], jobs: number, fn: (x: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let next = 0
  await Promise.all(Array.from({ length: jobs }, async () => { while (next < items.length) { const i = next++; out[i] = await fn(items[i]!, i) } }))
  return out
}
