/**
 * Furniture coverage per room: the share of a room's floor the design actually occupies.
 *
 *   node scripts/coverage.mjs <dir-of-pairwise-records> [roomName]
 *
 * WHY THIS NUMBER. Every early room read as empty, and coverage is the one measure that
 * separates "the model chose badly" from "the model chose the only things available". A
 * placeholder-sized 2.2 x 0.95 sofa and a 3.2 m2 rug cannot fill a 30 m2 living room no
 * matter how well they are arranged, so a catalog fix should move this and a prompt fix
 * should not. It is a floor-area proxy, not a quality score -- a room can be well covered
 * and still be ugly.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const DIR = process.argv[2]
const ROOM = (process.argv[3] || 'living').toLowerCase()

const areaOf = (poly) => {
  let a = 0
  for (let i = 0, n = poly.length; i < n; i++) { const [x1, y1] = poly[i], [x2, y2] = poly[(i + 1) % n]; a += x1 * y2 - x2 * y1 }
  return Math.abs(a) / 2
}
const inPoly = ([x, y], poly) => {
  let hit = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit
  }
  return hit
}
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2 }

const rows = []
for (const f of readdirSync(DIR).filter((f) => f.endsWith('.json'))) {
  const r = JSON.parse(readFileSync(join(DIR, f), 'utf8'))
  const zone = (r.zones || []).find((z) => z.name.toLowerCase().includes(ROOM))
  if (!zone || !r.pieces) continue
  const area = areaOf(zone.polygon)
  // Only pieces standing IN the room, and rugs counted separately: a rug covers floor without
  // furnishing it, so folding it into one number hides which of the two is missing.
  const here = r.pieces.filter((p) => inPoly(p.at, zone.polygon))
  const rugs = here.filter((p) => /rug|carpet/i.test(p.key))
  const fp = (list) => list.reduce((s, p) => s + (p.w || 0) * (p.d || 0), 0)
  rows.push({ file: f.replace(/\.json$/, ''), n: here.length, area, cov: fp(here) / area, rug: fp(rugs), furn: fp(here.filter((p) => !rugs.includes(p))) / area })
}

rows.sort((a, b) => b.cov - a.cov)
console.log(`room "${ROOM}"  ${rows.length} designs\n`)
console.log('coverage  furn   rug m2  n   design')
for (const r of rows)
  console.log(`${(r.cov * 100).toFixed(0).padStart(6)}%  ${(r.furn * 100).toFixed(0).padStart(4)}%  ${r.rug.toFixed(1).padStart(6)}  ${String(r.n).padStart(2)}  ${r.file}`)
console.log(`\nmedian coverage ${(median(rows.map((r) => r.cov)) * 100).toFixed(0)}%   median rug ${median(rows.map((r) => r.rug)).toFixed(1)} m2   median pieces ${median(rows.map((r) => r.n))}`)
