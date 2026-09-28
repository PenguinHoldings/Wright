/**
 * The taste swipe deck, offline and free: each card in data/taste/deck-src.json is generated with
 * GPT Image through the owner's Codex subscription (`codex exec`), then saved as a 1280 px JPEG in
 * app/public/taste/deck/<id>.jpg. Skips cards that already have an image.
 *
 *   node scripts/taste/deck-images.mjs [--only id,id] [--jobs 3]
 *
 * Needs a logged-in Codex CLI. Dev tooling only — never runs in production.
 */
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'

const root = new URL('../../', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1')
const require = createRequire(join(root, 'package.json'))
const sharp = require('sharp')

const args = process.argv.slice(2)
const flag = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined }
const only = flag('--only')?.split(',')
const jobs = Number(flag('--jobs') ?? 3)

const cards = JSON.parse(readFileSync(join(root, 'data/taste/deck-src.json'), 'utf8')).cards
const outDir = join(root, 'app/public/taste/deck')
const gen = join(homedir(), '.codex/generated_images')
const todo = cards.filter((c) => (!only || only.includes(c.id)) && !existsSync(join(outDir, `${c.id}.jpg`)))
console.log(`${todo.length} to generate, ${jobs} at a time`)

function codex(prompt) {
  return new Promise((resolve) => {
    const p = spawn('codex', ['exec', '-m', 'gpt-6-astra', '--ignore-user-config', '-s', 'read-only', '--ephemeral', '--skip-git-repo-check', '-'],
    { stdio: ['pipe', 'pipe', 'pipe'] })
    p.stdin.end(`Generate exactly one image with your image generation tool (landscape 3:2), then reply "done". Do not run any commands. Image prompt:\n\n${prompt}`)
    let log = ''
    p.stdout.on('data', (d) => { log += d })
    p.stderr.on('data', (d) => { log += d })
    p.on('close', () => resolve(log))
  })
}

async function one(card) {
  const t0 = Date.now()
  const log = await codex(card.prompt)
  const session = log.match(/session id:\s*([0-9a-f-]+)/)?.[1]
  const dir = session && join(gen, session)
  const png = dir && existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.png')).map((f) => join(dir, f)).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0] : undefined
  if (!png) { console.log(`✗ ${card.id} (no image) ${log.split('\n').filter((l) => /error/i.test(l)).slice(-1)[0] ?? ''}`); return }
  await sharp(png).resize({ width: 1280, withoutEnlargement: true }).jpeg({ quality: 82, mozjpeg: true }).toFile(join(outDir, `${card.id}.jpg`))
  console.log(`✓ ${card.id} ${Math.round((Date.now() - t0) / 1000)}s`)
}

const queue = [...todo]
await Promise.all(Array.from({ length: jobs }, async () => { while (queue.length) await one(queue.shift()) }))
