/**
 * Products' own photographs, small and kept on disk (.eval/thumbs — each is fetched once): what the
 * designer is shown when choosing, and what a product's colour is measured from.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'

const root = join(import.meta.dirname, '../..')
const sharp = createRequire(join(root, 'package.json'))('sharp')
const THUMBS = join(root, '.eval', 'thumbs')
export const THUMB = 220

export async function thumb(id: string, url?: string | null): Promise<Buffer | undefined> {
  const file = join(THUMBS, `${id}.jpg`)
  if (existsSync(file)) return readFileSync(file)
  if (!url) return undefined
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(20_000) })
    if (!r.ok) return undefined
    const b: Buffer = await sharp(Buffer.from(await r.arrayBuffer())).flatten({ background: '#ffffff' }).resize(THUMB, THUMB, { fit: 'contain', background: '#ffffff' }).jpeg({ quality: 82 }).toBuffer()
    mkdirSync(THUMBS, { recursive: true })
    writeFileSync(file, b)
    return b
  } catch { return undefined }
}

/**
 * The colour a product mostly shows in its photograph: the backdrop (what the frame's edge is) set
 * aside, then the commonest colour of what's left. A white piece on white reads as the backdrop.
 */
export async function photoColour(jpeg: Buffer): Promise<string> {
  const { data, info } = await sharp(jpeg).raw().toBuffer({ resolveWithObject: true })
  const n = info.width * info.height, ch = info.channels
  const px = (i: number) => [data[i * ch]!, data[i * ch + 1]!, data[i * ch + 2]!] as const
  const edge: number[][] = []
  for (let x = 0; x < info.width; x += 4) edge.push([...px(x)], [...px((info.height - 1) * info.width + x)])
  for (let y = 0; y < info.height; y += 4) edge.push([...px(y * info.width)], [...px(y * info.width + info.width - 1)])
  const mid = (k: number) => edge.map((e) => e[k]!).sort((a, b) => a - b)[edge.length >> 1]!
  const bg = [mid(0), mid(1), mid(2)]
  const bins = new Map<number, [number, number, number, number]>()
  let kept = 0
  for (let i = 0; i < n; i++) {
    const [r, g, b] = px(i)
    // Not the backdrop, nor its soft shadow (a darker shade of the same grey).
    const d = Math.hypot(r - bg[0]!, g - bg[1]!, b - bg[2]!)
    const shadow = Math.max(r, g, b) - Math.min(r, g, b) < 12 && d < 60 && r < bg[0]!
    if (d < 30 || shadow) continue
    kept++
    const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5)
    const bin = bins.get(key) ?? [0, 0, 0, 0]
    bin[0] += r; bin[1] += g; bin[2] += b; bin[3]++
    bins.set(key, bin)
  }
  const hex = (c: number[]) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`
  if (kept < n * 0.02) return hex(bg)
  const top = [...bins.values()].sort((a, b) => b[3] - a[3])[0]!
  return hex([top[0] / top[3], top[1] / top[3], top[2] / top[3]])
}
