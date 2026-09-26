/**
 * Real scanned marble for the veined-stone finishes (ambientCG, CC0 — no attribution needed):
 *   veined-marble ← Marble012 (Carrara: white with grey veining)
 *   dark-marble   ← Marble016 (Nero Marquina: black with white veining)
 * Writes 1K diffuse/normal/roughness JPGs to app/public/textures/<set>/{diff,nor,rough}.jpg.
 * Replaces the earlier procedural marble, which read as cartoonish (soft, regular stripes).
 * Run: node scripts/marble.mjs
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import sharp from 'sharp'

const SETS = { 'veined-marble': 'Marble012', 'dark-marble': 'Marble016' }
/**
 * Levels per set: scans are captured darker and cooler than stone reads indoors. Carrara is
 * lifted to ≈ 225/255 mean and warmed off its blue cast; Nero Marquina stays as scanned.
 */
const LEVELS = { 'veined-marble': { a: [1.18, 1.18, 1.15], b: [22, 20, 8] } }
const MAPS = { diff: 'Color', nor: 'NormalGL', rough: 'Roughness' }
const out = resolve(import.meta.dirname, '..', 'app', 'public', 'textures')

for (const [set, id] of Object.entries(SETS)) {
  const dir = mkdtempSync(join(tmpdir(), `${id}-`))
  const zip = join(dir, `${id}.zip`)
  const res = await fetch(`https://ambientcg.com/get?file=${id}_1K-JPG.zip`)
  if (!res.ok) throw new Error(`${id}: HTTP ${res.status}`)
  writeFileSync(zip, Buffer.from(await res.arrayBuffer()))
  execFileSync('unzip', ['-o', '-q', zip, '-d', dir])
  mkdirSync(resolve(out, set), { recursive: true })
  for (const [name, suffix] of Object.entries(MAPS)) {
    const file = readdirSync(dir).find((f) => f.endsWith(`_${suffix}.jpg`))
    if (!file) throw new Error(`${id}: no ${suffix} map`)
    const lv = name === 'diff' ? LEVELS[set] : null
    await (lv ? sharp(join(dir, file)).linear(lv.a, lv.b) : sharp(join(dir, file))).resize(1024, 1024).jpeg({ quality: name === 'diff' ? 86 : 80, mozjpeg: true }).toFile(resolve(out, set, `${name}.jpg`))
  }
  console.log('✓', set, '←', id)
}
