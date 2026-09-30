/**
 * Hero pieces for made-to-measure work, modelled in three.js with their materials baked in: the
 * shapes a curated room is built on and no catalogue sells in Cairo — a curved bouclé sofa, a
 * bouclé tub chair, a travertine plinth table and drum, a floating oak sideboard. Soft, bevelled,
 * textured (bouclé loops, travertine pores, oak grain), not boxes. A custom piece whose words match
 * one is drawn with it (engine/src/custom.ts heroFor); `stretch` lets it take any ordered size.
 * Writes backend/data/library/<id>.glb and merges entries into engine/src/library-data.json and
 * backend/data/library_models.json (baked-only), like scripts/sanitary.mjs.
 *
 * Usage: node scripts/hero.mjs   (after node scripts/textures-polyhaven.mjs)
 */
import { execFileSync } from 'node:child_process'
import { readFileSync, statSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import * as THREE from 'three'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

const root = resolve(import.meta.dirname, '..')
const TEX = resolve(root, 'app', 'public', 'textures')

globalThis.FileReader ??= class {
  readAsArrayBuffer(blob) { blob.arrayBuffer().then((b) => { this.result = b; this.onloadend?.() }) }
  readAsDataURL(blob) { blob.arrayBuffer().then((b) => { this.result = `data:${blob.type};base64,${Buffer.from(b).toString('base64')}`; this.onloadend?.() }) }
}

// Materials by name; their textures are attached after export (see MATS below).
const mat = (name, color, roughness) => new THREE.MeshStandardMaterial({ name, color, roughness, metalness: 0 })
const boucle = mat('boucle', 0xebe5d9, 0.95)
const travertine = mat('travertine', 0xffffff, 0.55)
const oak = mat('oak', 0xffffff, 0.5)
const shadow = mat('shadow', 0x2e2a25, 0.9)
const walnut = mat('walnut', 0xffffff, 0.45)
const cane = mat('cane', 0xffffff, 0.7)

/**
 * Texture per material: set, what it drives, and its real-world size (m). Every model gets
 * world-scale UVs (see bake), so one repeat means the same size of loop or pore on every piece.
 * Stone is offset by half a slab so the slab joint falls outside a piece smaller than a slab.
 */
const MATS = {
  boucle: { set: 'boucle', color: false, tile: 0.22 },
  travertine: { set: 'travertine', color: true, tile: 1.5, offset: 0.5 },
  oak: { set: 'oak', color: true, tile: 1.0 },
  walnut: { set: 'walnut', color: true, tile: 1.0 },
  cane: { set: 'cane', color: true, tile: 0.12 },
}

/** An annular sector in plan (x, z), for curved seats: radius r0..r1 about (0, cz), ±half angle. */
function sector(r0, r1, cz, half, seg = 96) {
  const s = new THREE.Shape()
  for (let i = 0; i <= seg; i++) { const a = -half + (2 * half * i) / seg; const p = [r1 * Math.sin(a), cz - r1 * Math.cos(a)]; if (i) s.lineTo(...p); else s.moveTo(...p) }
  for (let i = seg; i >= 0; i--) { const a = -half + (2 * half * i) / seg; s.lineTo(r0 * Math.sin(a), cz - r0 * Math.cos(a)) }
  return s
}

/** Extrude a plan shape (x, z) upward from y0 by h, with a soft round edge. */
function rise(shape, y0, h, bevel) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.001, h - 2 * bevel), bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 8, curveSegments: 64 })
  g.rotateX(Math.PI / 2) // shape y → z, extrusion → −y
  g.translate(0, y0 + h - bevel, 0)
  return g
}

function circle(r) { const s = new THREE.Shape(); s.absarc(0, 0, r, 0, Math.PI * 2, false); return s }

/** Curved sofa, 3.0 × 1.17 × 0.72: one arc, the ends swinging forward, a deep soft seat and a low back. */
function curvedSofa() {
  const g = new THREE.Group()
  const R = 5, half = Math.asin(1.5 / R), cz = R - 0.5 // back at z = −0.5, ends come forward
  // Recessed plinth in shadow, so the sofa floats; seat; back band.
  g.add(new THREE.Mesh(rise(sector(R - 0.84, R - 0.1, cz, half * 0.96), 0, 0.1, 0.01), shadow))
  g.add(new THREE.Mesh(rise(sector(R - 0.94, R - 0.2, cz, half * 0.985), 0.08, 0.36, 0.08), boucle))
  g.add(new THREE.Mesh(rise(sector(R - 0.26, R, cz, half), 0.08, 0.64, 0.1), boucle))
  return g
}

/** Tub chair, 0.85 × 0.8 × 0.72: a round shell open at the front, a round cushion, a drum base. */
function tubChair() {
  const g = new THREE.Group()
  const shell = new THREE.Shape()
  const open = 0.62 // half the opening, radians, centred on the front (+z)
  const R = 0.42, r = 0.28, seg = 96
  for (let i = 0; i <= seg; i++) { const a = open + ((2 * Math.PI - 2 * open) * i) / seg; const p = [R * Math.sin(a), R * Math.cos(a)]; if (i) shell.lineTo(...p); else shell.moveTo(...p) }
  for (let i = seg; i >= 0; i--) { const a = open + ((2 * Math.PI - 2 * open) * i) / seg; shell.lineTo(r * Math.sin(a), r * Math.cos(a)) }
  const shellG = rise(shell, 0.1, 0.62, 0.07)
  // Shape y was the chair's front: after rise it maps to z, which is what we want (front +z).
  g.add(new THREE.Mesh(shellG, boucle))
  g.add(new THREE.Mesh(rise(circle(0.36), 0.1, 0.34, 0.08), boucle))
  g.add(new THREE.Mesh(rise(circle(0.3), 0, 0.12, 0.01), shadow))
  return g
}

/** Plinth table, 1.3 × 0.9 × 0.36: a thick soft-edged travertine top on four stone columns. */
function plinthTable() {
  const g = new THREE.Group()
  const top = new THREE.Mesh(new RoundedBoxGeometry(1.3, 0.1, 0.9, 6, 0.035), travertine)
  top.position.y = 0.31
  g.add(top)
  for (const [x, z] of [[-0.42, -0.24], [0.42, -0.24], [-0.42, 0.24], [0.42, 0.24]]) {
    const leg = new THREE.Mesh(rise(circle(0.105), 0, 0.27, 0.008), travertine)
    leg.position.set(x, 0, z)
    g.add(leg)
  }
  return g
}

/** Drum side table, 0.45 × 0.5: a solid travertine cylinder with an eased edge. */
function drum() {
  const g = new THREE.Group()
  g.add(new THREE.Mesh(rise(circle(0.225), 0, 0.5, 0.012), travertine))
  return g
}

/** Floating sideboard, 2.2 × 0.45 × 0.55: pale oak, four push-open doors, a shadow-gap plinth. */
function floatingSideboard() {
  const g = new THREE.Group()
  const body = new THREE.Mesh(new RoundedBoxGeometry(2.2, 0.43, 0.45, 4, 0.012), oak)
  body.position.y = 0.12 + 0.215
  g.add(body)
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.12, 0.33), shadow)
  plinth.position.set(0, 0.06, -0.04)
  g.add(plinth)
  // Door joints: thin dark reveals in the front.
  for (const x of [-0.55, 0, 0.55]) {
    const j = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.4, 0.004), shadow)
    j.position.set(x, 0.335, 0.2255)
    g.add(j)
  }
  return g
}

/** Woven lounge chair, 0.72 × 0.8 × 0.78: a walnut frame, a cane seat and back, low and raked. */
function wovenChair() {
  const g = new THREE.Group()
  const bar = (w, h, d, x, y, z, rx = 0) => { const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(w, h, d) * 0.3), walnut); m.position.set(x, y, z); m.rotation.x = rx; g.add(m) }
  for (const sx of [-0.33, 0.33]) {
    bar(0.045, 0.045, 0.74, sx, 0.6, 0.02) // arm
    bar(0.045, 0.6, 0.045, sx, 0.3, 0.33) // front leg
    bar(0.045, 0.72, 0.045, sx, 0.34, -0.32, -0.28) // back leg, raked
    bar(0.04, 0.04, 0.66, sx, 0.34, 0) // seat rail
  }
  bar(0.66, 0.04, 0.04, 0, 0.34, 0.31) // front rail
  // Cane seat and back, a little below the rails' top, the back raked.
  const seat = new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.025, 0.6, 2, 0.01), cane)
  seat.position.set(0, 0.35, 0.0)
  g.add(seat)
  const back = new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.44, 0.025, 2, 0.01), cane)
  back.position.set(0, 0.62, -0.3)
  back.rotation.x = -0.28
  g.add(back)
  return g
}

/** Octagonal plinth table, 1.1 × 1.1 × 0.4: one faceted block of travertine. */
function octagonTable() {
  const g = new THREE.Group()
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.14, 8, 1).rotateY(Math.PI / 8), travertine)
  top.position.y = 0.33
  g.add(top)
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.26, 8, 1).rotateY(Math.PI / 8), travertine)
  base.position.y = 0.13
  g.add(base)
  return g
}

/**
 * Olive tree in a stone pot, 1.9 m: a slim trunk that leans and forks, and airy clouds of narrow
 * grey-green leaves (two tones, both faces) — see-through, the way an olive is, not a green ball.
 */
function oliveTree() {
  const g = new THREE.Group()
  let s = 3
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  const pot = new THREE.LatheGeometry([[0, 0], [0.19, 0], [0.22, 0.04], [0.25, 0.38], [0.26, 0.42], [0.24, 0.42], [0.23, 0.4], [0, 0.4]].map(([x, y]) => new THREE.Vector2(x, y)), 64)
  g.add(new THREE.Mesh(pot, travertine))
  const soil = new THREE.Mesh(new THREE.CircleGeometry(0.23, 32).rotateX(-Math.PI / 2).translate(0, 0.39, 0), shadow)
  g.add(soil)
  const bark = mat('bark', 0x6b5f4f, 0.9)
  const leafA = mat('leaf', 0x6f7652, 0.6), leafB = mat('leaf_light', 0x949a78, 0.6)
  leafA.side = leafB.side = THREE.DoubleSide
  // Trunk and two forks: tubes along gently bent curves.
  const trunk = new THREE.CatmullRomCurve3([[0, 0.38, 0], [0.03, 0.8, 0.02], [-0.02, 1.15, 0.04], [0.02, 1.35, 0]].map((p) => new THREE.Vector3(...p)))
  g.add(new THREE.Mesh(new THREE.TubeGeometry(trunk, 32, 0.028, 10), bark))
  const tips = [[0.28, 1.72, 0.08], [-0.22, 1.8, -0.06], [0.05, 1.86, 0.2]]
  for (const t of tips) {
    const c = new THREE.CatmullRomCurve3([new THREE.Vector3(0.02, 1.3, 0), new THREE.Vector3(t[0] * 0.5, 1.5, t[2] * 0.5), new THREE.Vector3(...t)])
    g.add(new THREE.Mesh(new THREE.TubeGeometry(c, 16, 0.014, 8), bark))
  }
  // Leaves: narrow lanceolate blades scattered in three loose clouds around the fork tips.
  const blade = new THREE.PlaneGeometry(0.016, 0.07)
  const clouds = [[0.22, 1.62, 0.06, 0.3], [-0.18, 1.7, -0.04, 0.28], [0.04, 1.78, 0.16, 0.26], [0.02, 1.5, -0.1, 0.22]]
  for (const [i, m] of [leafA, leafB].entries()) {
    const parts = []
    for (const [cx, cy, cz, r] of clouds) for (let k = 0; k < 520; k++) {
      // Denser at the heart of a cloud, thinning outward; flatter vertically.
      const u = Math.cbrt(rand()) * r, th = rand() * Math.PI * 2, ph = Math.acos(2 * rand() - 1)
      const leaf = blade.clone()
      leaf.rotateZ((rand() - 0.5) * 1.6).rotateY(rand() * Math.PI * 2).rotateX((rand() - 0.5) * 1.2)
      leaf.translate(cx + u * Math.sin(ph) * Math.cos(th), cy + u * 0.7 * Math.cos(ph), cz + u * Math.sin(ph) * Math.sin(th))
      if ((k + i) % 2 === 0) parts.push(leaf)
    }
    g.add(new THREE.Mesh(mergeGeometries(parts), m))
  }
  return g
}

/** Bake transforms into vertices, and give every mesh world-scale box-projected UVs (metres). */
function bake(object) {
  object.updateMatrixWorld(true)
  object.traverse((o) => {
    if (!o.isMesh) return
    const geo = o.geometry.clone().applyMatrix4(o.matrixWorld)
    const flat = geo.index ? geo.toNonIndexed() : geo
    flat.computeVertexNormals()
    const p = flat.attributes.position, n = flat.attributes.normal, uv = new Float32Array(p.count * 2)
    for (let i = 0; i < p.count; i++) {
      const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i))
      const [u, v] = ay >= ax && ay >= az ? [p.getX(i), p.getZ(i)] : ax >= az ? [p.getZ(i), p.getY(i)] : [p.getX(i), p.getY(i)]
      uv[2 * i] = u; uv[2 * i + 1] = v
    }
    flat.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
    o.geometry = flat
    o.position.set(0, 0, 0); o.rotation.set(0, 0, 0); o.scale.set(1, 1, 1)
  })
  object.updateMatrixWorld(true)
  return object
}

// ─── GLB: export, then attach the textures to the named materials ──────────

function readGlb(buf) {
  const jsonLen = buf.readUInt32LE(12)
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'))
  const binStart = 20 + jsonLen
  const bin = buf.subarray(binStart + 8, binStart + 8 + buf.readUInt32LE(binStart))
  return { json, bin }
}
const pad = (b, fill) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, fill)])
function writeGlb(json, bin) {
  const body = pad(Buffer.from(JSON.stringify(json)), 0x20), data = pad(bin, 0)
  const head = Buffer.alloc(12); head.write('glTF', 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + body.length + 8 + data.length, 8)
  const c = (len, type) => { const h = Buffer.alloc(8); h.writeUInt32LE(len, 0); h.write(type, 4); return h }
  return Buffer.concat([head, c(body.length, 'JSON'), body, c(data.length, 'BIN\0'), data])
}

function withTextures(glb) {
  const { json } = readGlb(glb)
  let bin = pad(readGlb(glb).bin, 0)
  json.images ??= []; json.textures ??= []; json.samplers = [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }]
  const image = (file) => {
    const data = readFileSync(file)
    json.bufferViews.push({ buffer: 0, byteOffset: bin.length, byteLength: data.length })
    bin = pad(Buffer.concat([bin, data]), 0)
    json.images.push({ bufferView: json.bufferViews.length - 1, mimeType: 'image/jpeg' })
    json.textures.push({ sampler: 0, source: json.images.length - 1 })
    return json.textures.length - 1
  }
  const cache = {}
  const tex = (set, map) => (cache[`${set}/${map}`] ??= image(resolve(TEX, set, `${map}.jpg`)))
  for (const m of json.materials ?? []) {
    const spec = MATS[m.name]
    if (!spec) continue
    const s = 1 / spec.tile, t = { KHR_texture_transform: { scale: [s, s], offset: [spec.offset ?? 0, spec.offset ?? 0] } }
    if (spec.color) m.pbrMetallicRoughness.baseColorTexture = { index: tex(spec.set, 'diff'), extensions: t }
    m.normalTexture = { index: tex(spec.set, 'nor'), scale: 1, extensions: t }
  }
  json.extensionsUsed = [...new Set([...(json.extensionsUsed ?? []), 'KHR_texture_transform'])]
  json.buffers = [{ byteLength: bin.length }]
  return writeGlb(json, bin)
}

async function glb(object) {
  const scene = new THREE.Scene()
  scene.add(bake(object))
  return withTextures(Buffer.from(await new GLTFExporter().parseAsync(scene, { binary: true })))
}

function dims(object) {
  const box = new THREE.Box3().setFromObject(object)
  const size = box.getSize(new THREE.Vector3())
  return { w: Math.round(size.x * 1000) / 1000, d: Math.round(size.z * 1000) / 1000, h: Math.round(box.max.y * 1000) / 1000 }
}

const MODELS = {
  wright_curved_sofa: ['Curved bouclé sofa', curvedSofa()],
  wright_tub_chair: ['Bouclé tub chair', tubChair()],
  wright_plinth_table: ['Travertine plinth table', plinthTable()],
  wright_drum_table: ['Travertine drum', drum()],
  wright_floating_sideboard: ['Floating oak sideboard', floatingSideboard()],
  wright_olive_tree: ['Olive tree in a stone pot', oliveTree()],
  wright_woven_chair: ['Walnut and cane lounge chair', wovenChair()],
  wright_octagon_table: ['Octagonal travertine table', octagonTable()],
}
const libraryData = resolve(root, 'engine', 'src', 'library-data.json')
const whitelist = resolve(root, 'backend', 'data', 'library_models.json')
const lib = JSON.parse(readFileSync(libraryData, 'utf8'))
const wl = JSON.parse(readFileSync(whitelist, 'utf8'))
for (const [id, [name, object]] of Object.entries(MODELS)) {
  const file = resolve(root, 'backend', 'data', 'library', `${id}.glb`)
  writeFileSync(file, await glb(object))
  execFileSync(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['-y', '@gltf-transform/cli@4', 'draco', file, file], { stdio: 'pipe', shell: process.platform === 'win32' })
  lib[id] = { name, dims: dims(object), author: 'Wright', license: 'CC0', source: 'scripts/hero.mjs', stretch: true }
  wl[id] = { baked: true }
  console.log('✓', id, lib[id].dims, `${Math.round(statSync(file).size / 1024)} KB`)
}
writeFileSync(libraryData, `${JSON.stringify(lib, null, 2)}\n`)
writeFileSync(whitelist, `${JSON.stringify(wl, null, 2)}\n`)
