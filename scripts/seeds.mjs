/**
 * Generate the S3 starting-point images (docs/archive/taste-design.md §11, owner decision): GPT Image
 * through the owner's Codex CLI login (ChatGPT plan — no API spend). Each image is prompted
 * from its seed's target profile (engine/src/taste/learn.ts SEEDS), so its tags are known.
 *   app/public/taste/seeds/<id>.png  (original)  →  <id>.jpg (900 px, what the app loads)
 *
 * Style references (docs/inspo/seeds/<id>/*.jpg, Unsplash — see SOURCES.md) are attached as
 * guidance only: mood, palette, materials and furniture language, never their layout.
 *
 * Usage: node scripts/seeds.mjs [id …] [--force]
 * Needs: `codex login` with a ChatGPT account. CODEX_MODEL overrides the model.
 */
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import sharp from 'sharp'

const root = resolve(import.meta.dirname, '..')
const out = resolve(root, 'app', 'public', 'taste', 'seeds')
mkdirSync(out, { recursive: true })
const args = process.argv.slice(2)
const force = args.includes('--force')
const only = args.filter((a) => !a.startsWith('--'))
const model = process.env.CODEX_MODEL ?? 'gpt-5.6-terra'

// The prompts live with the seeds in the engine; read them through tsx.
const seeds = JSON.parse(execFileSync(process.execPath, [
  resolve(root, 'node_modules', 'tsx', 'dist', 'cli.mjs'), '-e',
  "import { SEEDS } from './src/taste/learn'; console.log(JSON.stringify(SEEDS.map((s) => ({ id: s.id, prompt: s.prompt }))))",
], { cwd: resolve(root, 'engine'), encoding: 'utf8' }))

for (const s of seeds) {
  if (only.length && !only.includes(s.id)) continue
  const png = resolve(out, `${s.id}.png`)
  const jpg = resolve(out, `${s.id}.jpg`)
  if (!force && existsSync(jpg)) { console.log('·', s.id, '(exists)'); continue }
  if (force || !existsSync(png)) {
    const refDir = resolve(root, 'docs', 'inspo', 'seeds', s.id)
    const refs = existsSync(refDir) ? readdirSync(refDir).filter((f) => /\.(jpe?g|png|webp)$/i.test(f)).map((f) => resolve(refDir, f)) : []
    const guidance = refs.length
      ? ' The attached photos are STYLE REFERENCES ONLY: take their mood, palette, materials and furniture language, but create a new, original room — do not copy their layout, composition or any specific object.'
      : ''
    const instruction = `Use your image generation tool to create ONE image from this prompt, landscape 3:2 if you can choose, then save it in the current directory as ${s.id}.png. Do not write any code or other files.${guidance} Prompt: ${s.prompt}`
    // The prompt goes on stdin (`-`): on Windows codex is a shell shim, and a shell would split it.
    const images = refs.flatMap((f) => ['-i', `"${f}"`])
    const r = spawnSync('codex', ['exec', '--skip-git-repo-check', '-m', model, '-c', 'model_reasoning_effort=low', '-C', `"${out}"`, '-', ...images], { input: instruction, encoding: 'utf8', shell: process.platform === 'win32' })
    if (!existsSync(png)) { console.error('✗', s.id, (r.stderr || r.stdout).split('\n').filter((l) => /error/i.test(l)).slice(-2).join(' ')); continue }
  }
  await sharp(png).resize(900).jpeg({ quality: 80, mozjpeg: true }).toFile(jpg)
  console.log('✓', s.id)
}
