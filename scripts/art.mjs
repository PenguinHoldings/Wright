/**
 * Wall art for the framed wall panels (docs/archive/REWORK.md §6 — a blank canvas reads as a toy): one
 * portrait and one landscape print per look, generated with GPT Image through the owner's
 * Codex CLI login (ChatGPT plan — no API spend).
 *   app/public/art/<look>-<p|l>.png (original) → <look>-<p|l>.jpg (1024 px, what the app loads)
 * The .jpg is rolled by half its width and height, like the backplates: a procedural panel's
 * UVs are centred on the panel, so with a 1/w repeat the rolled print lands whole.
 *
 * Usage: node scripts/art.mjs [id …] [--force] [--roll]
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import sharp from 'sharp'

const root = resolve(import.meta.dirname, '..')
const out = resolve(root, 'app', 'public', 'art')
mkdirSync(out, { recursive: true })
const args = process.argv.slice(2)
const force = args.includes('--force')
const rollOnly = args.includes('--roll')
const only = args.filter((a) => !a.startsWith('--'))
const model = process.env.CODEX_MODEL ?? 'gpt-5.6-terra'

const FLAT = 'The artwork itself only, filling the whole image edge to edge: no frame, no mat, no wall, no room, no mockup, no signature, no text.'
const ART = [
  { id: 'sand-linen-p', ratio: 'portrait 2:3', prompt: 'A calm contemporary abstract painting: large soft organic shapes in sand, oat, warm white and one muted terracotta form, a thin olive line, visible textured gesso and brush marks on linen canvas.' },
  { id: 'sand-linen-l', ratio: 'landscape 3:2', prompt: 'A fine-art photograph of pale desert dunes near Siwa at dawn, soft beige and apricot light, gentle shadows, minimal, slightly grainy film look.' },
  { id: 'quiet-luxury-p', ratio: 'portrait 2:3', prompt: 'A large monochrome abstract artwork: one sweeping charcoal ink-wash gesture on warm grey handmade paper, subtle tonal layers, restrained and expensive-looking.' },
  { id: 'quiet-luxury-l', ratio: 'landscape 3:2', prompt: 'A black-and-white fine-art architectural photograph: travertine columns and a shadowed colonnade in soft raking light, quiet and minimal.' },
  { id: 'neo-classic-p', ratio: 'portrait 2:3', prompt: 'An antique hand-coloured botanical engraving of an olive branch on aged cream paper, delicate line work, muted sage and gold, museum quality.' },
  { id: 'neo-classic-l', ratio: 'landscape 3:2', prompt: 'An 18th-century style oil landscape of the Nile with palms and a felucca at golden hour, muted varnished colours, classical composition.' },
  { id: 'boho-p', ratio: 'portrait 2:3', prompt: 'A mid-century inspired abstract print: stacked arches and a sun in terracotta, mustard, sage and cream, paper-cut collage texture.' },
  { id: 'boho-l', ratio: 'landscape 3:2', prompt: 'An abstract artwork that looks like a handwoven kilim: earthy stripes and diamonds in rust, ochre, sand and deep teal, tactile fibre texture.' },
]

async function roll(png, jpg) {
  const img = await sharp(png).resize(1024, 1024, { fit: 'inside' }).toBuffer({ resolveWithObject: true })
  const { width: w, height: h } = img.info
  const [hw, hh] = [Math.floor(w / 2), Math.floor(h / 2)]
  const part = (left, top, width, height) => sharp(img.data).extract({ left, top, width, height }).toBuffer()
  await sharp({ create: { width: w, height: h, channels: 3, background: '#000' } })
    .composite([
      { input: await part(hw, hh, w - hw, h - hh), left: 0, top: 0 },
      { input: await part(0, hh, hw, h - hh), left: w - hw, top: 0 },
      { input: await part(hw, 0, w - hw, hh), left: 0, top: h - hh },
      { input: await part(0, 0, hw, hh), left: w - hw, top: h - hh },
    ])
    .jpeg({ quality: 84, mozjpeg: true }).toFile(jpg)
}

for (const a of ART) {
  if (only.length && !only.includes(a.id)) continue
  const png = resolve(out, `${a.id}.png`)
  const jpg = resolve(out, `${a.id}.jpg`)
  if (!force && !rollOnly && existsSync(jpg)) { console.log('·', a.id, '(exists)'); continue }
  if (!rollOnly && (force || !existsSync(png))) {
    const instruction = `Use your image generation tool to create ONE image from this prompt, ${a.ratio}, then save it in the current directory as ${a.id}.png. Do not write any code or other files. Prompt: ${a.prompt} ${FLAT}`
    const r = spawnSync('codex', ['exec', '--skip-git-repo-check', '-m', model, '-c', 'model_reasoning_effort=low', '-C', `"${out}"`, '-'], { input: instruction, encoding: 'utf8', shell: process.platform === 'win32' })
    if (!existsSync(png)) { console.error('✗', a.id, (r.stderr || r.stdout).split('\n').filter((l) => /error/i.test(l)).slice(-2).join(' ')); continue }
  }
  if (!existsSync(png)) continue
  await roll(png, jpg)
  console.log('✓', a.id)
}
