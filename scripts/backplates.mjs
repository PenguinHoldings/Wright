/**
 * Window backplates (docs/archive/REWORK.md §6 realism): photographic views out of the apartment, shown on
 * panels outside the windows the way architectural visualisation does it — a flat cut-out
 * block or palm reads as a toy; a photograph at the right height reads as a view.
 * Generated with GPT Image through the owner's Codex CLI login (ChatGPT plan — no API spend).
 *   app/public/backplates/<id>.png (original) → <id>.jpg (2048 px, what the app loads)
 * The .jpg is rolled by half its width and height: a procedural panel's UVs are centred on the
 * panel (−w/2…w/2), so with a 1/w repeat the rolled photo lands whole, with no seam.
 *
 * Usage: node scripts/backplates.mjs [id …] [--force]
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import sharp from 'sharp'

const root = resolve(import.meta.dirname, '..')
const out = resolve(root, 'app', 'public', 'backplates')
mkdirSync(out, { recursive: true })
const args = process.argv.slice(2)
const force = args.includes('--force')
const only = args.filter((a) => !a.startsWith('--'))
const model = process.env.CODEX_MODEL ?? 'gpt-5.6-terra'

const COMMON = 'Realistic architectural photography, straight level camera (vertical lines perfectly vertical), 24 mm lens, soft natural mid-morning light, slightly hazy. The horizon sits exactly at the vertical middle of the frame. No people, no cars close up, no window frame, no interior, no text, no watermark. Landscape 3:2.'
const PLATES = [
  { id: 'compound-garden', prompt: `Eye-level view straight out from a third-floor apartment in a New Cairo gated compound. Across a wide landscaped garden with lawn, trimmed hedges and paved paths far below: modern three- and four-storey residential buildings in warm off-white and sand render with white window frames and small balconies, tall date palms and olive trees between them. Pale blue sky with thin haze fills the upper half. ${COMMON}` },
  { id: 'compound-pool', prompt: `Eye-level view straight out from a third-floor apartment in a New Cairo gated compound. Below and in the middle distance: a turquoise swimming pool with a sand-stone deck, palms, bougainvillea and low hedges; beyond it, modern low-rise residential blocks in beige and off-white render with timber screens and white frames, more palms on the skyline. Pale blue hazy sky fills the upper half. ${COMMON}` },
]

for (const p of PLATES) {
  if (only.length && !only.includes(p.id)) continue
  const png = resolve(out, `${p.id}.png`)
  const jpg = resolve(out, `${p.id}.jpg`)
  if (!force && existsSync(jpg) && !args.includes('--roll')) { console.log('·', p.id, '(exists)'); continue }
  if (force || !existsSync(png)) {
    const instruction = `Use your image generation tool to create ONE image from this prompt, landscape 3:2 if you can choose, then save it in the current directory as ${p.id}.png. Do not write any code or other files. Prompt: ${p.prompt}`
    const r = spawnSync('codex', ['exec', '--skip-git-repo-check', '-m', model, '-c', 'model_reasoning_effort=low', '-C', `"${out}"`, '-'], { input: instruction, encoding: 'utf8', shell: process.platform === 'win32' })
    if (!existsSync(png)) { console.error('✗', p.id, (r.stderr || r.stdout).split('\n').filter((l) => /error/i.test(l)).slice(-2).join(' ')); continue }
  }
  const img = await sharp(png).resize(2048).toBuffer({ resolveWithObject: true })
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
    .jpeg({ quality: 82, mozjpeg: true }).toFile(jpg)
  console.log('✓', p.id)
}
