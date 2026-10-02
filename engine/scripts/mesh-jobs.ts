/**
 * Generated models, the bookkeeping (the generating is scripts/mesh/generate.py, on the owner's GPU):
 *   npx tsx engine/scripts/mesh-jobs.ts jobs [--slots a,b] [--out jobs.json]   what to generate: real
 *       products the catalogue sells but draws as a plain shape (a retailer photo, no 3D model);
 *   npx tsx engine/scripts/mesh-jobs.ts manifest                               data/generated.json from
 *       what stands in backend/data/generated (one <id>.glb + <id>.json per product).
 * Flat pieces (rugs, art, mirrors) are images, not meshes, and are left out.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { CATALOG } from '../src/data'
import { generatedKey } from '../src/library'

const root = join(import.meta.dirname, '../..')
const args = process.argv.slice(2)
const flag = (n: string, d: string) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1]! : d }
const FLAT = ['rug', 'wall_art', 'bath_mirror']
const dir = join(root, 'backend/data/generated')

if (args[0] === 'jobs') {
  const only = flag('--slots', '').split(',').filter(Boolean)
  const jobs = new Map<string, { id: string; image: string; w: number; d: number; h: number; slot: string; name: string }>()
  for (const e of CATALOG) {
    const id = generatedKey(e)
    if (e.kind !== 'furniture' || e.asset || e.unbound || !e.image || !e.dims || !id || FLAT.includes(e.category) || jobs.has(id)) continue
    if (only.length && !only.includes(e.category)) continue
    jobs.set(id, { id, image: e.image, ...e.dims, slot: e.category, name: e.name })
  }
  const out = flag('--out', join(root, '.eval', 'mesh-jobs.json'))
  writeFileSync(out, JSON.stringify([...jobs.values()], null, 1))
  const by = new Map<string, number>()
  for (const j of jobs.values()) by.set(j.slot, (by.get(j.slot) ?? 0) + 1)
  console.log(`${jobs.size} products to generate → ${out}\n${[...by].sort((a, b) => b[1] - a[1]).map(([s, n]) => `${s} ${n}`).join(' · ')}`)
} else if (args[0] === 'manifest') {
  const manifest: Record<string, { dims: { w: number; d: number; h: number }; slot: string; source: string; colours?: string[]; shares?: number[] }> = {}
  // Models looked at and turned down (scripts/mesh/review.json) stay out, whatever is on disk.
  const review = join(root, 'scripts/mesh/review.json')
  const rejected = new Set(existsSync(review) ? Object.keys((JSON.parse(readFileSync(review, 'utf8')) as { rejected: Record<string, unknown> }).rejected) : [])
  const slotOf = new Map(CATALOG.filter((e) => generatedKey(e)).map((e) => [generatedKey(e)!, e.category]))
  for (const f of existsSync(dir) ? readdirSync(dir).filter((x) => x.endsWith('.json')).sort() : []) {
    const m = JSON.parse(readFileSync(join(dir, f), 'utf8')) as { id: string; dims: { w: number; d: number; h: number }; source: string; rejected?: boolean; colours?: string[]; shares?: number[] }
    if (m.rejected || rejected.has(m.id) || !existsSync(join(dir, `${m.id}.glb`))) continue
    manifest[m.id] = { dims: m.dims, slot: slotOf.get(m.id) ?? '', source: m.source, ...(m.colours ? { colours: m.colours, shares: m.shares } : {}) }
  }
  writeFileSync(join(root, 'data/generated.json'), `${JSON.stringify(manifest, null, 1)}\n`)
  console.log(`${Object.keys(manifest).length} generated models in data/generated.json`)
} else {
  console.log('usage: mesh-jobs.ts jobs|manifest')
}
