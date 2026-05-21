/**
 * Texture engine. Two sources, one interface (`getMaps`):
 *
 *   1. REAL scanned PBR sets — the photoreal path. Drop a folder of maps into
 *      `public/textures/<set>/` (albedo/normal/roughness, optionally ao) and register it in
 *      TEXTURE_SETS below. These are loaded on demand and are what gets you to "is this a
 *      photo?" fidelity. Get CC0 sets from ambientcg.com or polyhaven.com (1K is plenty).
 *
 *   2. PROCEDURAL fallback — synthesized albedo + tangent-space normal + roughness from a
 *      value-noise height field, with baked micro-AO and clear surface features. Used when
 *      no real set is registered for a material, so the app always renders something decent
 *      with zero asset files. Procedural has a low realism ceiling — it's the stand-in.
 *
 * Either way the sampler is set up the way a renderer expects: RepeatWrapping, anisotropic
 * filtering, mipmaps, and correct colour spaces (sRGB albedo / linear data maps). Per-mesh
 * tiling is baked into geometry UVs, so the cached, shared texture objects stay immutable.
 */
import * as THREE from 'three'

const SIZE = 512

export type MaterialKind = 'wood' | 'plaster' | 'stone' | 'fabric' | 'generic'

export interface MaterialMaps {
  map: THREE.Texture
  normalMap: THREE.Texture
  roughnessMap: THREE.Texture
  aoMap?: THREE.Texture
}

/** Infer the surface class from a material name (mirrors the PBR-param heuristic). */
export function materialKind(name: string): MaterialKind {
  const n = name.toLowerCase()
  if (/oak|wood|plank|timber|parquet|walnut|teak|ash/.test(n)) return 'wood'
  if (/marble|stone|tile|terrazzo|concrete|granite|travertine|slate/.test(n)) return 'stone'
  if (/linen|fabric|wool|upholstery|cotton|velvet|boucl/.test(n)) return 'fabric'
  if (/plaster|paint|lacquer|gloss|stucco|clay/.test(n)) return 'plaster'
  return 'generic'
}

/** Physical size (metres) one texture tile spans — drives real-world UV scaling.
 *  Smaller = finer/more-repeated detail. */
export function tileSize(kind: MaterialKind): number {
  switch (kind) {
    case 'wood': return 0.85
    case 'stone': return 0.6
    case 'fabric': return 0.35
    case 'plaster': return 1.4
    default: return 1.2
  }
}

// ── real PBR sets (the photoreal path) ────────────────────────────────────────
// Map a material name (lowercased, matched by `includes`) to a folder under
// public/textures/<dir>. `files` names the actual images in that folder so you don't have
// to rename anything from ambientCG / Poly Haven. Defaults assume albedo/normal/roughness.
// `tile` optionally overrides the real-world repeat size (metres) for this set.
//
// Add an entry per set you drop in, e.g.:
//   { match: 'marble', dir: 'carrara', files: { albedo: 'Marble_Color.jpg', normal: 'Marble_NormalGL.jpg', roughness: 'Marble_Roughness.jpg', ao: 'Marble_AO.jpg' } },
interface TextureSet {
  match: string
  dir: string
  files?: { albedo?: string; normal?: string; roughness?: string; ao?: string }
  tile?: number
}
const TEXTURE_SETS: TextureSet[] = []

/** Real-world repeat size for a material — a registered set's `tile` wins over the class default. */
export function tileSizeFor(name: string): number {
  const real = TEXTURE_SETS.find((s) => name.toLowerCase().includes(s.match))
  return real?.tile ?? tileSize(materialKind(name))
}

function loadReal(set: TextureSet): MaterialMaps {
  const loader = new THREE.TextureLoader()
  const base = `${import.meta.env.BASE_URL}textures/${set.dir}/`
  const f = set.files ?? {}
  const map = loader.load(`${base}${f.albedo ?? 'albedo.jpg'}`)
  map.colorSpace = THREE.SRGBColorSpace
  const normalMap = loader.load(`${base}${f.normal ?? 'normal.jpg'}`)
  const roughnessMap = loader.load(`${base}${f.roughness ?? 'roughness.jpg'}`)
  const aoMap = f.ao ? loader.load(`${base}${f.ao}`) : undefined
  for (const t of [map, normalMap, roughnessMap, aoMap]) {
    if (!t) continue
    configureSampler(t)
    t.channel = 0 // our geometries carry one UV set; aoMap reads it too
  }
  return { map, normalMap, roughnessMap, aoMap }
}

// ── value noise ───────────────────────────────────────────────────────────────
function hash(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return s - Math.floor(s)
}
function vnoise(x: number, y: number): number {
  const xi = Math.floor(x), yi = Math.floor(y)
  const xf = x - xi, yf = y - yi
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf)
  const tl = hash(xi, yi), tr = hash(xi + 1, yi), bl = hash(xi, yi + 1), br = hash(xi + 1, yi + 1)
  return THREE.MathUtils.lerp(THREE.MathUtils.lerp(tl, tr, u), THREE.MathUtils.lerp(bl, br, u), v)
}
function fbm(x: number, y: number, octaves = 4): number {
  let a = 0, amp = 0.5, f = 1
  for (let i = 0; i < octaves; i++) { a += amp * vnoise(x * f, y * f); f *= 2; amp *= 0.5 }
  return a
}
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)

/** Surface height in [0,1] — drives normals, roughness, and baked AO. */
function heightAt(kind: MaterialKind, x: number, y: number): number {
  switch (kind) {
    case 'wood': {
      const planks = 5
      const fy = y * planks, row = Math.floor(fy), f = fy - row
      const phase = hash(row, 7) * 10
      const grain = fbm(x * 2.5 + phase, fy * 6, 4)
      const edge = Math.min(f, 1 - f)              // 0 at plank seam
      const bevel = edge < 0.035 ? -(0.035 - edge) / 0.035 * 0.9 : 0
      const seg = (x + hash(row, 21)) / 0.5        // staggered plank-end seams
      const sf = seg - Math.floor(seg)
      const endSeam = Math.min(sf, 1 - sf) < 0.012 ? -0.7 : 0
      return clamp01(grain * 0.55 + 0.45 + bevel + endSeam)
    }
    case 'stone': {
      const wx = x + fbm(x * 2, y * 2, 3) * 0.35   // domain warp → flowing veins
      const wy = y + fbm(x * 2 + 5, y * 2 + 5, 3) * 0.35
      const turb = Math.abs(fbm(wx * 3, wy * 3, 5) * 2 - 1)
      return clamp01(0.6 + Math.pow(1 - turb, 8) * 0.4)
    }
    case 'fabric': {
      const t = 14
      const wx = Math.sin(x * Math.PI * 2 * t) * 0.5 + 0.5
      const wy = Math.sin(y * Math.PI * 2 * t) * 0.5 + 0.5
      return clamp01(Math.max(wx, wy) * 0.7 + fbm(x * 24, y * 24, 2) * 0.3)
    }
    default: { // plaster / generic — fine trowelled mottle
      const wx = x + fbm(x * 3, y * 3, 2) * 0.2
      return clamp01(fbm(wx * 5, y * 5, 5) * 0.6 + 0.4)
    }
  }
}

const bumpStrength: Record<MaterialKind, number> = { wood: 3.4, plaster: 1.2, stone: 1.8, fabric: 2.6, generic: 1.2 }
const baseRoughness: Record<MaterialKind, number> = { wood: 0.5, plaster: 0.92, stone: 0.32, fabric: 0.95, generic: 0.85 }

function buildProcedural(kind: MaterialKind, hex: string): MaterialMaps {
  const base = new THREE.Color(hex)
  const n = SIZE * SIZE
  const H = new Float32Array(n)
  for (let v = 0; v < SIZE; v++) for (let u = 0; u < SIZE; u++) H[v * SIZE + u] = heightAt(kind, u / SIZE, v / SIZE)
  const at = (u: number, v: number) => H[((v + SIZE) % SIZE) * SIZE + ((u + SIZE) % SIZE)]

  const alb = new Uint8Array(n * 4), nrm = new Uint8Array(n * 4), rgh = new Uint8Array(n * 4)
  const bump = bumpStrength[kind], baseR = baseRoughness[kind]
  for (let v = 0; v < SIZE; v++) for (let u = 0; u < SIZE; u++) {
    const i = v * SIZE + u
    const h = H[i]
    // per-plank colour variation for wood
    let r = base.r, g = base.g, b = base.b
    if (kind === 'wood') {
      const row = Math.floor((v / SIZE) * 5)
      const dv = (hash(row, 3) - 0.5) * 0.22, dh = (hash(row, 9) - 0.5) * 0.05
      r *= 1 + dv + dh; g *= 1 + dv; b *= 1 + dv - dh
    }
    const shade = 0.78 + 0.34 * h
    const ao = THREE.MathUtils.clamp(0.45 + 0.55 * h, 0.5, 1) // crevices darken
    alb[i * 4] = Math.min(255, r * 255 * shade * ao)
    alb[i * 4 + 1] = Math.min(255, g * 255 * shade * ao)
    alb[i * 4 + 2] = Math.min(255, b * 255 * shade * ao)
    alb[i * 4 + 3] = 255
    // tangent-space normal from height gradient
    const dx = (at(u + 1, v) - at(u - 1, v)) * bump
    const dy = (at(u, v + 1) - at(u, v - 1)) * bump
    const len = Math.hypot(-dx, -dy, 1)
    nrm[i * 4] = ((-dx / len) * 0.5 + 0.5) * 255
    nrm[i * 4 + 1] = ((-dy / len) * 0.5 + 0.5) * 255
    nrm[i * 4 + 2] = (1 / len * 0.5 + 0.5) * 255
    nrm[i * 4 + 3] = 255
    // crevices are rougher
    const rough = THREE.MathUtils.clamp(baseR + (0.5 - h) * 0.4, 0.04, 1)
    rgh[i * 4] = rgh[i * 4 + 1] = rgh[i * 4 + 2] = rough * 255
    rgh[i * 4 + 3] = 255
  }

  const map = new THREE.DataTexture(alb, SIZE, SIZE, THREE.RGBAFormat)
  map.colorSpace = THREE.SRGBColorSpace
  const normalMap = new THREE.DataTexture(nrm, SIZE, SIZE, THREE.RGBAFormat)
  const roughnessMap = new THREE.DataTexture(rgh, SIZE, SIZE, THREE.RGBAFormat)
  for (const t of [map, normalMap, roughnessMap]) { configureSampler(t); t.needsUpdate = true }
  return { map, normalMap, roughnessMap }
}

function configureSampler(t: THREE.Texture) {
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.anisotropy = 16
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.magFilter = THREE.LinearFilter
  t.generateMipmaps = true
}

// Maps are immutable per (name, colour) — cache and share them. Per-mesh tiling lives in
// geometry UVs, so sharing one texture object across meshes is safe.
const cache = new Map<string, MaterialMaps>()
export function getMaps(name: string, hex: string): MaterialMaps {
  const real = TEXTURE_SETS.find((s) => name.toLowerCase().includes(s.match))
  const key = real ? `real:${real.dir}` : `proc:${materialKind(name)}:${hex}`
  let m = cache.get(key)
  if (!m) { m = real ? loadReal(real) : buildProcedural(materialKind(name), hex); cache.set(key, m) }
  return m
}
