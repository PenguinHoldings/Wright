/**
 * Texture engine. Two sources, one interface (`getMaps`):
 *
 *   1. REAL scanned PBR sets — the photoreal path. Drop a folder of maps into
 *      `public/textures/<set>/` (albedo/normal/roughness, optionally ao) and register it in
 *      TEXTURE_SETS below. These are loaded on demand and are what gets you to "is this a
 *      photo?" fidelity. Get CC0 sets from ambientcg.com or polyhaven.com (2K for hero surfaces).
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
import { assetUrl } from '../asset-base'

const SIZE = 512

export type MaterialKind = 'wood' | 'plaster' | 'stone' | 'fabric' | 'generic'

export interface MaterialMaps {
  map: THREE.Texture
  normalMap: THREE.Texture
  roughnessMap: THREE.Texture
  aoMap?: THREE.Texture
  /** Displacement (height) map — grayscale, R channel. Only present for floor sets that have a
   *  downloaded disp file. Geometry must be subdivided for this to have any visible effect. */
  displacementMap?: THREE.Texture
  /** Whether the renderer should multiply the albedo by the material colour. Only true for
   *  paintable real sets (e.g. plaster/paint) whose photo is near-neutral, so the chosen colour
   *  reads as a true repaint. False for procedural (colour is already baked into the albedo) and
   *  for real sets whose photo IS the look (wood grain, marble, brick) — tinting would muddy it. */
  tintable: boolean
  /** Mean albedo colour (linear), measured from the decoded photo. Used to NORMALIZE tints:
   *  a straight albedo×colour multiply can only darken (grey plaster × terracotta = mud), so
   *  the shader colour is target/mean instead — mid-tones land ON the requested colour. */
  tintNormalizer?: THREE.Color
}

/** The shader `color` for a material: white for non-tintable sets, the normalized tint for
 *  decoded paintable sets, and the raw colour as a fallback while the mean is unknown. */
export function tintColor(maps: MaterialMaps, hex: string): THREE.Color | string {
  if (!maps.tintable) return '#ffffff'
  const n = maps.tintNormalizer
  if (!n) return hex
  const t = new THREE.Color(hex)
  // Per-channel gain, clamped so near-black albedo channels can't blow out the texture.
  return new THREE.Color(
    Math.min(t.r / Math.max(n.r, 0.02), 2.5),
    Math.min(t.g / Math.max(n.g, 0.02), 2.5),
    Math.min(t.b / Math.max(n.b, 0.02), 2.5),
  )
}

/** Average a decoded albedo image → linear mean colour (32×32 downsample is plenty). */
function meanAlbedo(img: CanvasImageSource & { width?: number; height?: number }): THREE.Color | undefined {
  try {
    const c = document.createElement('canvas')
    c.width = c.height = 32
    const ctx = c.getContext('2d')
    if (!ctx) return undefined
    ctx.drawImage(img, 0, 0, 32, 32)
    const d = ctx.getImageData(0, 0, 32, 32).data
    let r = 0, g = 0, b = 0
    for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2] }
    const n = d.length / 4
    return new THREE.Color().setRGB(r / n / 255, g / n / 255, b / n / 255, THREE.SRGBColorSpace)
  } catch {
    return undefined // tainted canvas or decode oddity — fall back to raw tint
  }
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
  files?: { albedo?: string; normal?: string; roughness?: string; ao?: string; disp?: string }
  tile?: number
  /** Paintable: multiply albedo by the material colour (plaster/paint). Default false (the photo
   *  is the final look — wood, marble, stone, brick). */
  recolor?: boolean
  /** Displacement scale in metres. Non-zero only for floor sets that have a disp map. */
  dispScale?: number
}
// CC0 2K sets from polyhaven.com, dropped into public/textures/<dir>. `match` is tested against
// the lowercased material name via `includes`, FIRST match wins — so order specific → generic
// (e.g. 'slate' before 'stone' before 'tile'). `recolor: true` = paintable (albedo multiplied by
// the chosen colour); default = natural photo, colour ignored. Filenames are Poly Haven's, so no
// renaming needed. `${slug}` maps: diff→albedo, nor_gl→normal, rough→roughness, ao→ao.
const ph = (slug: string, hasDisp = false) => ({
  albedo: `${slug}_diff_2k.jpg`, normal: `${slug}_nor_gl_2k.jpg`,
  roughness: `${slug}_rough_2k.jpg`, ao: `${slug}_ao_2k.jpg`,
  ...(hasDisp ? { disp: `${slug}_disp_2k.jpg` } : {}),
})
// ambientCG Fabric030 (CC0) — real linen weave for upholstery. Near-neutral albedo →
// recolorable, so "make the sofa navy" keeps the woven detail.
const fabric030 = {
  albedo: 'Fabric030_2K-JPG_Color.jpg', normal: 'Fabric030_2K-JPG_NormalGL.jpg',
  roughness: 'Fabric030_2K-JPG_Roughness.jpg', ao: 'Fabric030_2K-JPG_AmbientOcclusion.jpg',
}
// The interior finish library. All Poly Haven CC0 at 2K (files named `${slug}_{map}_2k.jpg`),
// except the recolorable fabrics. `match` is `includes`-tested, FIRST match wins → order
// specific → generic (e.g. 'walnut'/'oak' before generic 'wood'; 'boucle' before 'fabric';
// 'terracotta tile' stays distinct from the 'terracotta plaster' wall preset). dispScale is
// non-zero only for floor sets (needs subdivided geometry); walls/upholstery leave it 0.
const TEXTURE_SETS: TextureSet[] = [
  // ── outdoor ground (gardens) — matched before interior floors so "grass"/"lawn" never falls
  // through to a wood/stone default. Large tile + displacement for a natural, non-repeating lawn.
  { match: 'grass', dir: 'grass', tile: 3.0, files: ph('aerial_grass_rock', true), dispScale: 0.012 },
  { match: 'lawn', dir: 'grass', tile: 3.0, files: ph('aerial_grass_rock', true), dispScale: 0.012 },
  { match: 'turf', dir: 'grass', tile: 3.0, files: ph('aerial_grass_rock', true), dispScale: 0.012 },
  // Garden hard-landscaping reuses interior stone/wood sets: paving/flagstone → stone tiles,
  // patio decking → the outdoor deck set (both already below), gravel → concrete as a grey stand-in.
  { match: 'gravel', dir: 'concrete', tile: 1.2, files: ph('smooth_concrete_floor', true), dispScale: 0.004 },
  { match: 'paving', dir: 'stone-tiles', tile: 1.2, files: ph('stone_tiles_02', true), dispScale: 0.012 },
  { match: 'flagstone', dir: 'stone-tiles', tile: 1.4, files: ph('stone_tiles_02', true), dispScale: 0.012 },
  { match: 'patio', dir: 'stone-tiles', tile: 1.2, files: ph('stone_tiles_02', true), dispScale: 0.012 },
  // ── wood floors — dispScale: plank bevel + seam depth ~6-8mm
  // Light species (oak/ash/maple/birch/beech/pine) all resolve to the light honey-oak
  // laminate set — "light oak" must actually read LIGHT. Dark species get dark-wood.
  // wood_floor_deck is stained outdoor DECKING (dark red, deep gaps) — never an interior
  // default; reachable only by asking for 'deck'. Larger tile = fewer visible repeats at
  // room scale (a 20 m² room at tile 1.2 showed the same plank cycling).
  { match: 'walnut', dir: 'dark-wood', tile: 2.0, files: ph('dark_wood', true), dispScale: 0.008 },
  { match: 'mahogany', dir: 'dark-wood', tile: 2.0, files: ph('dark_wood', true), dispScale: 0.008 },
  { match: 'dark wood', dir: 'dark-wood', tile: 2.0, files: ph('dark_wood', true), dispScale: 0.008 },
  { match: 'parquet', dir: 'herringbone', tile: 1.1, files: ph('herringbone_parquet', true), dispScale: 0.008 },
  { match: 'herringbone', dir: 'herringbone', tile: 1.1, files: ph('herringbone_parquet', true), dispScale: 0.008 },
  { match: 'deck', dir: 'wood-floor', tile: 2.0, files: ph('wood_floor_deck', true), dispScale: 0.008 },
  { match: 'reclaimed', dir: 'planks', tile: 2.0, files: ph('plank_flooring', true), dispScale: 0.007 },
  { match: 'oak', dir: 'laminate', tile: 2.0, files: ph('laminate_floor_02', true), dispScale: 0.006 },
  { match: 'ash', dir: 'laminate', tile: 2.0, files: ph('laminate_floor_02', true), dispScale: 0.006 },
  { match: 'maple', dir: 'laminate', tile: 2.0, files: ph('laminate_floor_02', true), dispScale: 0.006 },
  { match: 'birch', dir: 'laminate', tile: 2.0, files: ph('laminate_floor_02', true), dispScale: 0.006 },
  { match: 'beech', dir: 'laminate', tile: 2.0, files: ph('laminate_floor_02', true), dispScale: 0.006 },
  { match: 'pine', dir: 'laminate', tile: 2.0, files: ph('laminate_floor_02', true), dispScale: 0.006 },
  { match: 'plank', dir: 'laminate', tile: 2.0, files: ph('laminate_floor_02', true), dispScale: 0.006 },
  { match: 'wood', dir: 'laminate', tile: 2.0, files: ph('laminate_floor_02', true), dispScale: 0.006 }, // generic wood
  // ── stone / tile floors — dispScale: grout joint depth ~6-14mm
  { match: 'marble', dir: 'marble', tile: 1.4, files: ph('marble_01', true), dispScale: 0.006 },
  { match: 'granite', dir: 'granite', tile: 1.2, files: ph('granite_tile', true), dispScale: 0.008 },
  { match: 'slate', dir: 'slate', tile: 1.2, files: ph('slate_floor', true), dispScale: 0.014 },
  { match: 'terrazzo', dir: 'terrazzo', tile: 1.2, files: ph('terrazzo_tiles', true), dispScale: 0.006 },
  { match: 'terracotta tile', dir: 'terracotta', tile: 1.1, files: ph('terracotta_floor_tiles', true), dispScale: 0.010 },
  { match: 'ceramic', dir: 'square-tiles', tile: 1.0, files: ph('square_tiles_02', true), dispScale: 0.008 },
  { match: 'porcelain', dir: 'square-tiles', tile: 1.0, files: ph('square_tiles_02', true), dispScale: 0.008 },
  { match: 'stone', dir: 'stone-tiles', tile: 1.2, files: ph('stone_tiles_02', true), dispScale: 0.012 },
  { match: 'tile', dir: 'floor-tiles', tile: 1.2, files: ph('floor_tiles_06', true), dispScale: 0.010 },
  { match: 'concrete', dir: 'concrete', tile: 1.5, files: ph('smooth_concrete_floor', true), dispScale: 0.004 },
  // ── brick (wall)
  { match: 'brick', dir: 'brick', tile: 1.6, files: ph('red_brick_03') },
  // ── fabric / leather (upholstery) — recolorable weaves so the chosen colour reads; leather first
  { match: 'leather', dir: 'leather', tile: 0.6, files: ph('fabric_leather_02') },
  { match: 'boucle', dir: 'boucle', tile: 0.4, recolor: true, files: ph('wool_boucle') },
  { match: 'wool', dir: 'boucle', tile: 0.4, recolor: true, files: ph('wool_boucle') },
  { match: 'velvet', dir: 'velvet', tile: 0.5, recolor: true, files: ph('velour_velvet') },
  { match: 'denim', dir: 'denim', tile: 0.4, files: ph('denim_fabric') },
  { match: 'linen', dir: 'linen', tile: 0.35, recolor: true, files: fabric030 },
  { match: 'fabric', dir: 'linen', tile: 0.35, recolor: true, files: fabric030 },
  // ── plaster / paint (paintable — albedo multiplied by the chosen colour)
  { match: 'clay', dir: 'plastered-wall', tile: 2.4, recolor: true, files: ph('plastered_wall_03') },
  { match: 'stucco', dir: 'beige-wall', tile: 2.4, recolor: true, files: ph('beige_wall_001') },
  { match: 'paint', dir: 'plaster', tile: 2.4, recolor: true, files: ph('painted_plaster_wall') },
  { match: 'plaster', dir: 'plaster', tile: 2.4, recolor: true, files: ph('painted_plaster_wall') },
]

/** Real-world repeat size for a material — a registered set's `tile` wins over the class
 *  default. When `pbr` is false the real set is ignored (procedural A/B mode). */
export function tileSizeFor(name: string, pbr = true): number {
  const real = pbr ? TEXTURE_SETS.find((s) => name.toLowerCase().includes(s.match)) : undefined
  return real?.tile ?? tileSize(materialKind(name))
}

/** Displacement scale in metres for this material, or 0 if none. Only floor sets with a disp
 *  map registered return a non-zero value; wall and fabric sets always return 0. */
export function dispScaleFor(name: string, pbr = true): number {
  if (!pbr) return 0
  const real = TEXTURE_SETS.find((s) => name.toLowerCase().includes(s.match))
  return real?.dispScale ?? 0
}

function loadReal(set: TextureSet): CachedMaps {
  const loader = new THREE.TextureLoader()
  // Served from the asset base (R2/CDN in prod; relative /textures in dev).
  const base = assetUrl(`/textures/${set.dir}/`)
  const f = set.files ?? {}
  const pending: Promise<void>[] = []
  // load each map, tracking a promise that resolves once the image has decoded (or errored — we
  // never want a half-loaded set to block the swap forever)
  const get = (file: string) => {
    let resolve!: () => void
    pending.push(new Promise<void>((r) => { resolve = r }))
    return loader.load(`${base}${file}`, () => resolve(), undefined, () => resolve())
  }
  const map = get(f.albedo ?? 'albedo.jpg')
  map.colorSpace = THREE.SRGBColorSpace
  const normalMap = get(f.normal ?? 'normal.jpg')
  const roughnessMap = get(f.roughness ?? 'roughness.jpg')
  const aoMap = f.ao ? get(f.ao) : undefined
  const displacementMap = f.disp ? get(f.disp) : undefined
  for (const t of [map, normalMap, roughnessMap, aoMap, displacementMap]) {
    if (!t) continue
    configureSampler(t)
    t.channel = 0 // our geometries carry one UV set; aoMap reads it too
  }
  const entry: CachedMaps = {
    maps: { map, normalMap, roughnessMap, aoMap, displacementMap, tintable: set.recolor ?? false },
    loaded: false,
    ready: Promise.all(pending).then(() => {
      entry.loaded = true
      // Paintable sets: measure the photo's mean colour so tints can be normalized
      // (see tintColor) — computed once per set, after the albedo decodes.
      if (entry.maps.tintable && map.image) entry.maps.tintNormalizer = meanAlbedo(map.image)
    }),
  }
  return entry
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
  return { map, normalMap, roughnessMap, tintable: false } // colour is baked into the albedo
}

function configureSampler(t: THREE.Texture) {
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.anisotropy = 16
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.magFilter = THREE.LinearFilter
  t.generateMipmaps = true
}

/** A cached material plus its load state. `ready` resolves once every image has decoded;
 *  `loaded` is the synchronous mirror so callers can branch without awaiting. Procedural sets
 *  are ready immediately (DataTextures are built on the CPU, no network/decode). */
interface CachedMaps {
  maps: MaterialMaps
  ready: Promise<void>
  loaded: boolean
}

// Maps are immutable per (name, colour) — cache and share them. Per-mesh tiling lives in
// geometry UVs, so sharing one texture object across meshes is safe.
const cache = new Map<string, CachedMaps>()

function entryFor(name: string, hex: string, pbr: boolean): CachedMaps {
  const real = pbr ? TEXTURE_SETS.find((s) => name.toLowerCase().includes(s.match)) : undefined
  const key = real ? `real:${real.dir}` : `proc:${materialKind(name)}:${hex}`
  let e = cache.get(key)
  if (!e) {
    e = real
      ? loadReal(real)
      : { maps: buildProcedural(materialKind(name), hex), ready: Promise.resolve(), loaded: true }
    cache.set(key, e)
  }
  return e
}

/** Breaks visible texture repetition on large surfaces: a low-frequency value-noise mottle
 *  (±6% brightness, wavelengths of ~3 and ~11 tiles) multiplied into the albedo after the map
 *  sample. The tile rhythm is still there but the eye stops locking onto it — the standard
 *  archviz de-repetition trick, done in-shader so it costs nothing and needs no extra maps.
 *  Pass as `onBeforeCompile` on wall/floor/ceiling materials. Keep this ONE shared function —
 *  three's program cache keys on onBeforeCompile.toString(), so one function = one program. */
export function antiTileOnBeforeCompile(shader: { fragmentShader: string }): void {
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>
      float wrHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
      float wrNoise(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); vec2 u = f*f*(3.0-2.0*f);
        return mix(mix(wrHash(i), wrHash(i+vec2(1.0,0.0)), u.x), mix(wrHash(i+vec2(0.0,1.0)), wrHash(i+vec2(1.0,1.0)), u.x), u.y); }`)
    .replace('#include <map_fragment>', `#include <map_fragment>
      #ifdef USE_MAP
      {
        float wrV = wrNoise(vMapUv * 0.37) * 0.65 + wrNoise(vMapUv * 0.093) * 0.35;
        diffuseColor.rgb *= 0.94 + 0.12 * wrV;
      }
      #endif`)
    // Matching low-frequency roughness drift (±8%) so the SPECULAR response stops repeating
    // too — albedo mottle alone still leaves identical highlight patterns on every tile.
    .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      #ifdef USE_MAP
      roughnessFactor = clamp(roughnessFactor * (0.92 + 0.16 * wrNoise(vMapUv * 0.21 + 7.31)), 0.03, 1.0);
      #endif`)
}

/** Synchronous accessor — returns the (possibly still-loading) maps for this material. */
export function getMaps(name: string, hex: string, pbr = true): MaterialMaps {
  return entryFor(name, hex, pbr).maps
}

/** Has this material's maps finished decoding? Procedural is always true. */
export function mapsReady(name: string, hex: string, pbr = true): boolean {
  return entryFor(name, hex, pbr).loaded
}

/** Promise that resolves when this material's maps have decoded. */
export function whenMapsReady(name: string, hex: string, pbr = true): Promise<void> {
  return entryFor(name, hex, pbr).ready
}
