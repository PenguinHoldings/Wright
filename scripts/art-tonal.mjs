/**
 * A tonal abstract for made-to-measure art: stone and sand colour fields in a loose patchwork on
 * a plaster ground, the quiet large canvas a curated salon hangs over its sideboard. Procedural
 * (no model, no spend). Rolled by half like scripts/art.mjs prints, so the panel shows it whole.
 *   app/public/art/tonal-l.jpg, tonal-p.jpg
 * Usage: node scripts/art-tonal.mjs
 */
import { resolve } from 'node:path'
import sharp from 'sharp'

const out = resolve(import.meta.dirname, '..', 'app', 'public', 'art')
const TONES = [[226, 216, 198], [214, 200, 176], [203, 188, 163], [232, 225, 211], [196, 180, 154], [219, 207, 186]]

function paint(W, H, seed) {
  let s = seed
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  const px = Buffer.alloc(W * H * 3)
  // Split the canvas into fields: recursive cuts, uneven, a few left large.
  const fields = []
  const cut = (x, y, w, h, depth) => {
    if (depth > 3 || (depth > 1 && rand() < 0.3) || w < W * 0.14 || h < H * 0.14) { fields.push({ x, y, w, h, c: TONES[Math.floor(rand() * TONES.length)] }); return }
    if (w / W > h / H) { const k = w * (0.3 + rand() * 0.4); cut(x, y, k, h, depth + 1); cut(x + k, y, w - k, h, depth + 1) }
    else { const k = h * (0.3 + rand() * 0.4); cut(x, y, w, k, depth + 1); cut(x, y + k, w, h - k, depth + 1) }
  }
  cut(0, 0, W, H, 0)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const f = fields.find((q) => x >= q.x && x < q.x + q.w && y >= q.y && y < q.y + q.h) ?? fields[0]
    // Brushed plaster: a soft grain across, a finer one down, and a hairline where fields meet.
    const grain = 1.5 * Math.sin(y * 0.9 + Math.sin(x * 0.05) * 3) + 7 * (rand() - 0.5)
    const edge = Math.min(x - f.x, f.x + f.w - x, y - f.y, f.y + f.h - y) < 1.5 ? -14 : 0
    for (let i = 0; i < 3; i++) px[3 * (y * W + x) + i] = Math.max(0, Math.min(255, f.c[i] + grain + edge))
  }
  return px
}

for (const [name, W, H, seed] of [['tonal-l', 1024, 736, 11], ['tonal-p', 736, 1024, 29]]) {
  const img = await sharp(paint(W, H, seed), { raw: { width: W, height: H, channels: 3 } }).blur(0.6).raw().toBuffer()
  // Roll by half so the centred panel UVs land the print whole.
  const rolled = Buffer.alloc(img.length)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const src = 3 * (((y + H / 2) % H) * W + ((x + W / 2) % W))
    img.copy(rolled, 3 * (y * W + x), src, src + 3)
  }
  await sharp(rolled, { raw: { width: W, height: H, channels: 3 } }).jpeg({ quality: 88, mozjpeg: true }).toFile(resolve(out, `${name}.jpg`))
  console.log('✓', name)
}
