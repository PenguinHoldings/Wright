/**
 * Produce the mobile texture library in app/public/textures from the licensed 2K PBR sets
 * (Poly Haven, CC0) kept in `main`'s history. Outputs 1K diffuse/normal/roughness JPGs:
 *   app/public/textures/<set>/{diff,nor,rough}.jpg
 * Run: node scripts/textures.mjs   (idempotent; needs `origin/main` fetched)
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import sharp from 'sharp'

const SETS = {
  'beige-wall': 'beige_wall_001', boucle: 'wool_boucle', concrete: 'smooth_concrete_floor', 'dark-wood': 'dark_wood',
  'floor-tiles': 'floor_tiles_06', granite: 'granite_tile', herringbone: 'herringbone_parquet', laminate: 'laminate_floor_02',
  leather: 'fabric_leather_02', marble: 'marble_01', planks: 'plank_flooring', plaster: 'painted_plaster_wall',
  'plastered-wall': 'plastered_wall_03', slate: 'slate_floor', 'square-tiles': 'square_tiles_02', 'stone-tiles': 'stone_tiles_02',
  terracotta: 'terracotta_floor_tiles', terrazzo: 'terrazzo_tiles', velvet: 'velour_velvet', 'wood-floor': 'wood_floor_deck',
}
const MAPS = { diff: 'diff', nor: 'nor_gl', rough: 'rough' }
const ref = process.env.TEXTURE_SOURCE_REF ?? 'origin/main'
const out = resolve(import.meta.dirname, '..', 'app', 'public', 'textures')

for (const [set, base] of Object.entries(SETS)) {
  mkdirSync(resolve(out, set), { recursive: true })
  for (const [name, suffix] of Object.entries(MAPS)) {
    const blob = execFileSync('git', ['show', `${ref}:frontend/public/textures/${set}/${base}_${suffix}_2k.jpg`], { maxBuffer: 64 << 20 })
    await sharp(blob).resize(1024, 1024).jpeg({ quality: name === 'diff' ? 84 : 80, mozjpeg: true }).toFile(resolve(out, set, `${name}.jpg`))
  }
  console.log('✓', set)
}
