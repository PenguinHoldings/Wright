/**
 * Real rugs from their photographs. A rug is flat, and retailers photograph it from straight above:
 * the photograph, cut to the rug, IS its surface — no mesh to generate. For each of the retailer's
 * rugs this writes a flat model (backend/data/generated/<id>.glb, textured with the cut photograph)
 * and its record (<id>.json: size, colours by share), exactly as scripts/mesh does for furniture, so
 * `mesh-jobs.ts manifest` and `npm run data` put it in the designer's pool.
 *   npx tsx engine/scripts/rug-models.ts [--force] [--sheet out.jpg]
 * Left out: rugs that aren't rectangles (round, scalloped), and photographs that aren't from above.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { generatedKey } from '../src/library'

const root = join(import.meta.dirname, '../..')
const sharp = createRequire(join(root, 'package.json'))('sharp')
const args = process.argv.slice(2)
const flag = (n: string, d: string) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1]! : d }
const dir = join(root, 'backend/data/generated')
mkdirSync(dir, { recursive: true })

/** The long side a rug is shown at when its title gives no size (it is scaled to its place anyway). */
const LONG = 3.0
const Y = 0.012

const rows = (JSON.parse(readFileSync(join(root, 'backend/data/prices/ariika.json'), 'utf8')) as { rows: { retailer_sku: string; title: string; image: string | null; raw_category: string | null }[] }).rows
  .filter((r) => r.raw_category === 'Rugs' && r.image && !/outdoor|kids|mat\b/i.test(r.title))

/** A flat rectangle w × d on the floor, its top showing the image (width along x, like every model). */
function glb(w: number, d: number, jpeg: Buffer): Buffer {
  const f32 = (a: number[]) => Buffer.from(new Float32Array(a).buffer)
  // A slab, not a sheet: the viewer sizes a model by its bounds, and a sheet has no height. The
  // underside's corners share the top's, so the edge shows the rug's own border colour.
  const corners = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]] as const
  const pos = f32([...corners.flatMap(([x, z]) => [x, Y, z]), ...corners.flatMap(([x, z]) => [x, 0, z])])
  const nor = f32([...corners.flatMap(() => [0, 1, 0]), ...corners.flatMap(([x, z]) => [Math.sign(x) * 0.7, 0, Math.sign(z) * 0.7])])
  const uv = f32([0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1])
  const sides = [0, 1, 2, 3].flatMap((i) => { const j = (i + 1) % 4; return [i, j, j + 4, i, j + 4, i + 4] })
  const idx = Buffer.from(new Uint16Array([0, 2, 1, 0, 3, 2, ...sides]).buffer)
  const pad = (b: Buffer, fill = 0) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, fill)])
  const parts = [pos, nor, uv, pad(idx), pad(jpeg)]
  const offsets = parts.reduce<number[]>((o, p, i) => [...o, i ? o[i - 1]! + parts[i - 1]!.length : 0], [])
  const bin = Buffer.concat(parts)
  const json = {
    asset: { version: '2.0', generator: 'wright rug-models' },
    scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name: 'rug' }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 }, indices: 3, material: 0 }] }],
    materials: [{ name: 'photograph', doubleSided: false, pbrMetallicRoughness: { baseColorTexture: { index: 0 }, baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 0.95 } }],
    textures: [{ source: 0 }],
    images: [{ bufferView: 4, mimeType: 'image/jpeg' }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 8, type: 'VEC3', min: [-w / 2, 0, -d / 2], max: [w / 2, Y, d / 2] },
      { bufferView: 1, componentType: 5126, count: 8, type: 'VEC3' },
      { bufferView: 2, componentType: 5126, count: 8, type: 'VEC2' },
      { bufferView: 3, componentType: 5123, count: 30, type: 'SCALAR' },
    ],
    bufferViews: [
      { buffer: 0, byteOffset: offsets[0], byteLength: pos.length, target: 34962 },
      { buffer: 0, byteOffset: offsets[1], byteLength: nor.length, target: 34962 },
      { buffer: 0, byteOffset: offsets[2], byteLength: uv.length, target: 34962 },
      { buffer: 0, byteOffset: offsets[3], byteLength: idx.length, target: 34963 },
      { buffer: 0, byteOffset: offsets[4], byteLength: jpeg.length },
    ],
    buffers: [{ byteLength: bin.length }],
  }
  const js = pad(Buffer.from(JSON.stringify(json)), 0x20)
  const head = Buffer.alloc(12)
  head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + js.length + 8 + bin.length, 8)
  const chunk = (type: number, data: Buffer) => { const h = Buffer.alloc(8); h.writeUInt32LE(data.length, 0); h.writeUInt32LE(type, 4); return Buffer.concat([h, data]) }
  return Buffer.concat([head, chunk(0x4e4f534a, js), chunk(0x004e4942, bin)])
}

/** The rug in the photograph: what isn't backdrop, as a box; and how much of that box it fills. */
async function cut(image: Buffer): Promise<{ jpeg: Buffer; aspect: number; fill: number; colours: string[]; shares: number[] } | undefined> {
  const { data, info } = await sharp(image).flatten({ background: '#ffffff' }).resize(900, 900, { fit: 'inside' }).raw().toBuffer({ resolveWithObject: true })
  const W = info.width, H = info.height, ch = info.channels
  const at = (x: number, y: number) => { const i = (y * W + x) * ch; return [data[i]!, data[i + 1]!, data[i + 2]!] as const }
  const edge: (readonly [number, number, number])[] = []
  for (let x = 0; x < W; x += 3) edge.push(at(x, 0), at(x, H - 1))
  for (let y = 0; y < H; y += 3) edge.push(at(0, y), at(W - 1, y))
  const mid = (k: 0 | 1 | 2) => edge.map((e) => e[k]).sort((a, b) => a - b)[edge.length >> 1]!
  const bg = [mid(0), mid(1), mid(2)]
  const is = (x: number, y: number) => { const [r, g, b] = at(x, y); return Math.hypot(r - bg[0]!, g - bg[1]!, b - bg[2]!) > 26 }
  // Rows and columns that are mostly rug (a fringe or a shadow is a few stray pixels, not a row).
  const cols: number[] = [], rws: number[] = []
  for (let x = 0; x < W; x++) { let n = 0; for (let y = 0; y < H; y++) if (is(x, y)) n++; cols.push(n) }
  for (let y = 0; y < H; y++) { let n = 0; for (let x = 0; x < W; x++) if (is(x, y)) n++; rws.push(n) }
  const span = (a: number[]) => { const need = Math.max(...a) * 0.6; return [a.findIndex((n) => n >= need), a.length - 1 - [...a].reverse().findIndex((n) => n >= need)] as const }
  const [x0, x1] = span(cols), [y0, y1] = span(rws)
  const w = x1 - x0 + 1, h = y1 - y0 + 1
  if (w < W * 0.2 || h < H * 0.2) return undefined
  let inside = 0
  for (let y = y0; y <= y1; y += 2) for (let x = x0; x <= x1; x += 2) if (is(x, y)) inside++
  const fill = inside / (Math.ceil(w / 2) * Math.ceil(h / 2))
  // A hair inside the edge, so no backdrop shows; the long side along the model's width.
  const inset = Math.round(Math.min(w, h) * 0.012)
  let img = sharp(image).flatten({ background: '#ffffff' }).resize(900, 900, { fit: 'inside' }).extract({ left: x0 + inset, top: y0 + inset, width: w - 2 * inset, height: h - 2 * inset })
  if (h > w) img = sharp(await img.toBuffer()).rotate(90)
  // A square power-of-two texture (the model's UVs stretch it back): the safest thing for any renderer.
  const jpeg: Buffer = await sharp(await img.toBuffer()).resize(1024, 1024, { fit: 'fill' }).jpeg({ quality: 88 }).toBuffer()
  // Its colours by share (coarse bins, each bin's own mean), as scripts/mesh/colours.py records them.
  const small = await sharp(jpeg).resize(64, 64, { fit: 'fill' }).raw().toBuffer()
  const bins = new Map<number, [number, number, number, number]>()
  for (let i = 0; i < small.length; i += 3) {
    const key = ((small[i]! >> 6) << 4) | ((small[i + 1]! >> 6) << 2) | (small[i + 2]! >> 6)
    const b = bins.get(key) ?? [0, 0, 0, 0]
    b[0] += small[i]!; b[1] += small[i + 1]!; b[2] += small[i + 2]!; b[3]++
    bins.set(key, b)
  }
  const top = [...bins.values()].sort((a, b) => b[3] - a[3]).filter((b) => b[3] / 4096 >= 0.08).slice(0, 3)
  const total = top.reduce((t, b) => t + b[3], 0)
  return {
    jpeg, aspect: Math.min(w, h) / Math.max(w, h), fill,
    colours: top.map((b) => `#${[b[0], b[1], b[2]].map((v) => Math.round(v / b[3]).toString(16).padStart(2, '0')).join('')}`),
    shares: top.map((b) => Math.round((b[3] / total) * 1000) / 1000),
  }
}

let made = 0
const skipped: string[] = []
const shown: { jpeg: Buffer; title: string }[] = []
for (const r of rows) {
  const id = generatedKey({ source: { retailer: 'ariika', sku: r.retailer_sku } })!
  if (existsSync(join(dir, `${id}.glb`)) && !args.includes('--force')) { made++; continue }
  try {
    const res = await fetch(r.image!, { signal: AbortSignal.timeout(30_000) })
    if (!res.ok) throw new Error(`photo ${res.status}`)
    const c = await cut(Buffer.from(await res.arrayBuffer()))
    if (!c) { skipped.push(`${r.title}: no rug found in the photograph`); continue }
    if (c.fill < 0.93) { skipped.push(`${r.title}: not a rectangle seen from above (fills ${Math.round(c.fill * 100)}% of its box)`); continue }
    const w = LONG, d = Math.round(LONG * c.aspect * 100) / 100
    const model = glb(w, d, c.jpeg)
    writeFileSync(join(dir, `${id}.glb`), model)
    writeFileSync(join(dir, `${id}.json`), `${JSON.stringify({ id, slot: 'rug', name: r.title, source: r.image, model: 'the photograph, cut to the rug', dims: { w, d, h: 0.012 }, textured: true, kb: Math.round(model.length / 1024), colours: c.colours, shares: c.shares }, null, 1)}\n`)
    shown.push({ jpeg: c.jpeg, title: r.title })
    made++
  } catch (e) { skipped.push(`${r.title}: ${(e as Error).message}`) }
}
console.log(`${made} rugs of ${rows.length}${skipped.length ? `\nleft out:\n  ${skipped.join('\n  ')}` : ''}`)

const sheet = flag('--sheet', '')
if (sheet && shown.length) {
  const layers = await Promise.all(shown.map(async (s, i) => ({ input: await sharp(s.jpeg).resize(200, 150, { fit: 'contain', background: '#ffffff' }).toBuffer(), left: (i % 6) * 210 + 5, top: Math.floor(i / 6) * 175 + 20 })))
  const text = shown.map((s, i) => `<text x="${(i % 6) * 210 + 5}" y="${Math.floor(i / 6) * 175 + 14}" font-size="12" font-family="sans-serif">${s.title.replace(/&/g, '&amp;').slice(0, 30)}</text>`).join('')
  const h = Math.ceil(shown.length / 6) * 175
  await sharp({ create: { width: 1260, height: h, channels: 3, background: '#ffffff' } }).composite([...layers, { input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1260" height="${h}">${text}</svg>`), left: 0, top: 0 }]).jpeg({ quality: 85 }).toFile(sheet)
}
