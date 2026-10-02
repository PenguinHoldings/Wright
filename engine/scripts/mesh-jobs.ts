/**
 * Generated models, the bookkeeping (the generating is scripts/mesh/generate.py, on the owner's GPU):
 *   npx tsx engine/scripts/mesh-jobs.ts jobs [--slots a,b] [--out jobs.json]   what to generate: real
 *       products the catalogue sells but draws as a plain shape (a retailer photo, no 3D model);
 *   npx tsx engine/scripts/mesh-jobs.ts manifest                               data/generated.json from
 *       what stands in backend/data/generated (one <id>.glb + <id>.json per product).
 * Flat pieces (rugs, art, mirrors) are images, not meshes, and are left out here: rugs are made from
 * their photographs by engine/scripts/rug-models.ts (same folder, same records, same manifest).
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
} else if (args[0] === 'pool') {
  // Every other piece of furniture the retailer sells, for the designer's open pool: not in the
  // looks' catalogue, so no measured or chosen size — it stands at the usual size for its kind.
  const SLOT: Record<string, [slot: string, w: number, d: number, h: number]> = {
    'Indoor Armchair': ['armchair', 0.85, 0.88, 0.8], 'Coffee Tables': ['coffee_table', 1.1, 0.65, 0.4], 'Tv Unit': ['media_unit', 1.8, 0.42, 0.5],
    'Indoor 3 Seater Sofa': ['sofa', 2.3, 0.95, 0.8], 'Indoor 2 Seater Sofa': ['sofa', 1.75, 0.95, 0.8], 'Side Tables': ['side_table', 0.5, 0.5, 0.52],
    Nightstands: ['nightstand', 0.5, 0.42, 0.55], Buffets: ['sideboard', 1.7, 0.46, 0.8], 'Beds & Bed Frames': ['bed', 1.9, 2.2, 1.1],
    'Dining Chairs': ['dining_chair', 0.5, 0.55, 0.85], Consoles: ['console', 1.3, 0.38, 0.82], 'Dining Tables': ['dining_table', 2.0, 1.0, 0.76],
    'Floor Lamps': ['floor_lamp', 0.45, 0.45, 1.6], Pendants: ['pendant', 0.6, 0.6, 0.8],
    // A corner sofa stands in its bounding box, like IKEA's chaise sofas; shelving is the designer's tall "sideboard".
    'Indoor L-Shape Sofas': ['sofa', 2.9, 1.8, 0.8], 'Indoor Corner Sofa': ['sofa', 2.9, 1.8, 0.8], 'Indoor Sofas': ['sofa', 2.3, 0.95, 0.8],
    'Shelving Unit': ['sideboard', 1.0, 0.38, 1.8], Desks: ['desk', 1.4, 0.65, 0.76], Dressers: ['dresser', 1.2, 0.5, 0.85],
  }
  const review = join(root, 'scripts/mesh/review.json')
  const rejected = new Set(existsSync(review) ? Object.keys((JSON.parse(readFileSync(review, 'utf8')) as { rejected: Record<string, unknown> }).rejected) : [])
  const rows = (JSON.parse(readFileSync(join(root, 'backend/data/prices/ariika.json'), 'utf8')) as { rows: { retailer_sku: string; title: string; image: string | null; raw_category: string | null }[] }).rows
  const jobs = rows.flatMap((r) => {
    const s = SLOT[r.raw_category ?? '']
    const id = generatedKey({ source: { retailer: 'ariika', sku: r.retailer_sku } })!
    if (!s || !r.image || rejected.has(id) || existsSync(join(dir, `${id}.glb`)) || /set of|\bset\b|cover|cushion/i.test(r.title)) return []
    // The gaps first: what designed rooms still show as plain shapes.
    return [{ id, image: r.image, w: s[1], d: s[2], h: s[3], slot: s[0], name: r.title, retailer: 'ariika', sku: r.retailer_sku }]
  })
  const first = ['dining_table', 'sideboard', 'console', 'coffee_table', 'sofa', 'media_unit', 'dining_chair']
  jobs.sort((a, b) => (first.indexOf(a.slot) + 99) % 99 - (first.indexOf(b.slot) + 99) % 99)
  const out = flag('--out', join(root, '.eval', 'mesh-jobs-pool.json'))
  writeFileSync(out, JSON.stringify(jobs, null, 1))
  const by = new Map<string, number>()
  for (const j of jobs) by.set(j.slot, (by.get(j.slot) ?? 0) + 1)
  console.log(`${jobs.length} more products to generate → ${out}\n${[...by].map(([s, n]) => `${s} ${n}`).join(' · ')}`)
} else if (args[0] === 'manifest') {
  const manifest: Record<string, { dims: { w: number; d: number; h: number }; slot: string; source: string; colours?: string[]; shares?: number[] }> = {}
  // Models looked at and turned down (scripts/mesh/review.json) stay out, whatever is on disk.
  const review = join(root, 'scripts/mesh/review.json')
  const rejected = new Set(existsSync(review) ? Object.keys((JSON.parse(readFileSync(review, 'utf8')) as { rejected: Record<string, unknown> }).rejected) : [])
  const slotOf = new Map(CATALOG.filter((e) => generatedKey(e)).map((e) => [generatedKey(e)!, e.category]))
  for (const f of existsSync(dir) ? readdirSync(dir).filter((x) => x.endsWith('.json')).sort() : []) {
    const m = JSON.parse(readFileSync(join(dir, f), 'utf8')) as { id: string; dims: { w: number; d: number; h: number }; source: string; rejected?: boolean; textured?: boolean; colours?: string[]; shares?: number[]; slot?: string }
    // A shape still waiting for its texture (a batch in progress) is not a product yet.
    if (m.rejected || rejected.has(m.id) || !m.textured || !existsSync(join(dir, `${m.id}.glb`))) continue
    manifest[m.id] = { dims: m.dims, slot: m.slot ?? slotOf.get(m.id) ?? '', source: m.source, ...(m.colours ? { colours: m.colours, shares: m.shares } : {}) }
  }
  writeFileSync(join(root, 'data/generated.json'), `${JSON.stringify(manifest, null, 1)}\n`)
  console.log(`${Object.keys(manifest).length} generated models in data/generated.json`)
} else {
  console.log('usage: mesh-jobs.ts jobs|manifest')
}
