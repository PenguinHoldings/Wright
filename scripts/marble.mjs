/**
 * Procedural veined marble (no licensing questions): turbulence-driven veins over a soft base.
 * Writes app/public/textures/{veined-marble,dark-marble}/{diff,nor,rough}.jpg at 1024².
 */
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import sharp from 'sharp'

const N = 1024
function makeNoise(seed) {
  const G = 256
  const rnd = (() => { let s = seed; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296) })()
  const grid = Float32Array.from({ length: G * G }, rnd)
  const at = (x, y) => grid[((y % G) + G) % G * G + ((x % G) + G) % G]
  const smooth = (t) => t * t * (3 - 2 * t)
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = smooth(x - xi), yf = smooth(y - yi)
    const a = at(xi, yi), b = at(xi + 1, yi), c = at(xi, yi + 1), d = at(xi + 1, yi + 1)
    return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf
  }
}
function turbulence(noise, x, y, octaves, period) {
  // Tileable: wrap coordinates at the grid period of each octave.
  let t = 0, amp = 1, f = 1, norm = 0
  for (let o = 0; o < octaves; o++) {
    t += amp * noise((x * f * period) / N, (y * f * period) / N)
    norm += amp; amp *= 0.5; f *= 2
  }
  return t / norm
}

async function marble(name, { base, vein, veinStrength, seed, sharpness, period, roughness }) {
  const noise = makeNoise(seed)
  const height = new Float32Array(N * N)
  const rgb = Buffer.alloc(N * N * 3)
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const t = turbulence(noise, x, y, 5, period)
    const t2 = turbulence(noise, x + 517, y + 233, 5, period * 2)
    // Main veins run diagonally (one direction, gently wandering); secondary hairlines cross them.
    const v = Math.sin((x / N) * Math.PI * 2 * 1 + (y / N) * Math.PI * 2 * 2 + t * 3.2)
    const vein1 = Math.pow(1 - Math.abs(v), sharpness)
    const w = Math.sin((x / N) * Math.PI * 2 * 3 - (y / N) * Math.PI * 2 * 1 + t2 * 4.5)
    const fine = Math.pow(1 - Math.abs(w), sharpness * 4) * 0.45
    const cloud = (turbulence(noise, x + 311, y + 97, 4, period / 2) - 0.5) * 0.12
    const k = Math.min(1, (vein1 + fine) * veinStrength)
    const i = (y * N + x) * 3
    for (let ch = 0; ch < 3; ch++) rgb[i + ch] = Math.max(0, Math.min(255, (base[ch] * (1 + cloud)) * (1 - k) + vein[ch] * k))
    height[y * N + x] = k
  }
  const dir = resolve(import.meta.dirname, '..', 'app', 'public', 'textures', name)
  mkdirSync(dir, { recursive: true })
  await sharp(rgb, { raw: { width: N, height: N, channels: 3 } }).jpeg({ quality: 86, mozjpeg: true }).toFile(`${dir}/diff.jpg`)
  // Polished stone: nearly flat normals, low roughness with slightly rougher veins.
  const nor = Buffer.alloc(N * N * 3), rough = Buffer.alloc(N * N * 3)
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const h = (xx, yy) => height[((yy + N) % N) * N + ((xx + N) % N)]
    const dx = (h(x + 1, y) - h(x - 1, y)) * 0.6, dy = (h(x, y + 1) - h(x, y - 1)) * 0.6
    const len = Math.hypot(dx, dy, 1)
    const i = (y * N + x) * 3
    nor[i] = 128 + (-dx / len) * 127; nor[i + 1] = 128 + (dy / len) * 127; nor[i + 2] = 128 + (1 / len) * 127
    rough.fill(Math.round(255 * (roughness + height[y * N + x] * 0.15)), i, i + 3)
  }
  await sharp(nor, { raw: { width: N, height: N, channels: 3 } }).jpeg({ quality: 82 }).toFile(`${dir}/nor.jpg`)
  await sharp(rough, { raw: { width: N, height: N, channels: 3 } }).jpeg({ quality: 82 }).toFile(`${dir}/rough.jpg`)
  console.log('✓', name)
}

await marble('veined-marble', { base: [238, 235, 229], vein: [128, 120, 110], veinStrength: 0.7, seed: 7, sharpness: 9, period: 4, roughness: 0.18 })
await marble('dark-marble', { base: [62, 56, 52], vein: [186, 160, 120], veinStrength: 0.75, seed: 19, sharpness: 12, period: 4, roughness: 0.2 })
