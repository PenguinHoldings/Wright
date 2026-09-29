/**
 * More material sets for app/public/textures, fetched straight from Poly Haven (CC0) at 1K, and a
 * procedural travertine (Poly Haven has none): banded beige stone with its open pores.
 *   app/public/textures/<set>/{diff,nor,rough}.jpg
 * Run: node scripts/textures-polyhaven.mjs   (idempotent)
 */
import { existsSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import sharp from 'sharp'

const SETS = { oak: 'white_oak_veneer', linen: 'rough_linen' }
/** Mean colour each photographed set is steered to. */
const TONE = { oak: [206, 178, 138] }
const out = resolve(import.meta.dirname, '..', 'app', 'public', 'textures')

for (const [set, id] of Object.entries(SETS)) {
  const dir = resolve(out, set)
  if (existsSync(resolve(dir, 'rough.jpg'))) { console.log('·', set); continue }
  mkdirSync(dir, { recursive: true })
  const files = await (await fetch(`https://api.polyhaven.com/files/${id}`)).json()
  for (const [name, key] of [['diff', 'Diffuse'], ['nor', 'nor_gl'], ['rough', 'Rough']]) {
    const url = files[key]?.['1k']?.jpg?.url
    if (!url) throw new Error(`${id}: no 1k ${key}`)
    const buf = Buffer.from(await (await fetch(url)).arrayBuffer())
    // A scan's colour is the batch it was shot from: steer it to the tone we sell (pale oak).
    const img = sharp(buf).resize(1024, 1024)
    if (name === 'diff' && TONE[set]) {
      const { channels } = await sharp(buf).stats()
      img.linear(TONE[set].map((v, i) => v / channels[i].mean), [0, 0, 0])
    }
    await img.jpeg({ quality: name === 'diff' ? 84 : 80, mozjpeg: true }).toFile(resolve(dir, `${name}.jpg`))
  }
  console.log('✓', set, `(${id})`)
}

// ─── Travertine: seamless value noise in horizontal bands, with elongated pores ───
const N = 1024
const rand = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647) })()
function noise(freqX, freqY) {
  const gx = freqX, gy = freqY, g = Array.from({ length: gx * gy }, rand)
  const at = (i, j) => g[((j % gy) + gy) % gy * gx + ((i % gx) + gx) % gx]
  const f = new Float32Array(N * N)
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = (x / N) * gx, v = (y / N) * gy, i = Math.floor(u), j = Math.floor(v)
    const a = u - i, b = v - j, sa = a * a * (3 - 2 * a), sb = b * b * (3 - 2 * b)
    f[y * N + x] = (at(i, j) * (1 - sa) + at(i + 1, j) * sa) * (1 - sb) + (at(i, j + 1) * (1 - sa) + at(i + 1, j + 1) * sa) * sb
  }
  return f
}
const tdir = resolve(out, 'travertine')
if (!existsSync(resolve(tdir, 'rough.jpg'))) {
  mkdirSync(tdir, { recursive: true })
  const bands = noise(4, 14), fine = noise(64, 128), soft = noise(6, 6)
  const height = new Float32Array(N * N)
  for (let k = 0; k < N * N; k++) height[k] = 0.35 * bands[k] + 0.45 * soft[k] + 0.2 * fine[k]
  // One tile is one slab: a fine recessed joint at its edge.
  const joint = (x, y) => Math.min(x, y, N - 1 - x, N - 1 - y) < 2
  // Pores: small dark lens shapes stretched along the bedding, depressions in the height.
  const pore = new Float32Array(N * N)
  for (let n = 0; n < 650; n++) {
    const cx = rand() * N, cy = rand() * N, rx = 2 + rand() * 9, ry = 0.8 + rand() * 2.2
    for (let dy = -Math.ceil(ry); dy <= Math.ceil(ry); dy++) for (let dx = -Math.ceil(rx); dx <= Math.ceil(rx); dx++) {
      const e = (dx / rx) ** 2 + (dy / ry) ** 2
      if (e > 1) continue
      const x = ((Math.round(cx + dx) % N) + N) % N, y = ((Math.round(cy + dy) % N) + N) % N
      pore[y * N + x] = Math.max(pore[y * N + x], 1 - e)
    }
  }
  const diff = Buffer.alloc(N * N * 3), nor = Buffer.alloc(N * N * 3), rough = Buffer.alloc(N * N)
  const h = (x0, y0) => {
    const x = ((x0 % N) + N) % N, y = ((y0 % N) + N) % N
    return height[y * N + x] - 0.6 * pore[y * N + x] - (joint(x, y) ? 0.4 : 0)
  }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const k = y * N + x, t = height[k], p = pore[k]
    // Cream to warm tan through the bands; pores a darker honey.
    const base = [206 + 26 * t, 192 + 24 * t, 166 + 20 * t].map((v) => v - (joint(x, y) ? 40 : 0))
    const c = base.map((v, i) => v * (1 - 0.16 * p) - [4, 6, 10][i] * p)
    diff[3 * k] = Math.min(255, c[0]); diff[3 * k + 1] = Math.min(255, c[1]); diff[3 * k + 2] = Math.min(255, c[2])
    const nx = (h(x - 1, y) - h(x + 1, y)) * 6, ny = (h(x, y + 1) - h(x, y - 1)) * 6, len = Math.hypot(nx, ny, 1)
    nor[3 * k] = 128 + 127 * nx / len; nor[3 * k + 1] = 128 + 127 * ny / len; nor[3 * k + 2] = 255 / len
    rough[k] = 150 + 60 * p + 20 * fine[k]
  }
  await sharp(diff, { raw: { width: N, height: N, channels: 3 } }).jpeg({ quality: 84, mozjpeg: true }).toFile(resolve(tdir, 'diff.jpg'))
  await sharp(nor, { raw: { width: N, height: N, channels: 3 } }).jpeg({ quality: 80, mozjpeg: true }).toFile(resolve(tdir, 'nor.jpg'))
  await sharp(rough, { raw: { width: N, height: N, channels: 1 } }).jpeg({ quality: 80, mozjpeg: true }).toFile(resolve(tdir, 'rough.jpg'))
  console.log('✓ travertine (procedural)')
}
