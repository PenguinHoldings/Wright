/**
 * Sanitaryware for the model library, modelled in three.js (no free CC0 scan of a modern WC or
 * basin exists): a wall-hung rimless WC with a soft-close seat and chrome flush plate, and a
 * vessel basin with a tall chrome mixer. Smooth, bevelled, glossy ceramic — not boxes.
 * Writes backend/data/library/<id>.glb and merges their entries into engine/src/library-data.json
 * and backend/data/library_models.json (as baked-only models).
 *
 * Usage: node scripts/sanitary.mjs
 */
import { execFileSync } from 'node:child_process'
import { readFileSync, statSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import * as THREE from 'three'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

const root = resolve(import.meta.dirname, '..')

// GLTFExporter reads its binary output through FileReader, which Node lacks.
globalThis.FileReader ??= class {
  readAsArrayBuffer(blob) { blob.arrayBuffer().then((b) => { this.result = b; this.onloadend?.() }) }
  readAsDataURL(blob) { blob.arrayBuffer().then((b) => { this.result = `data:${blob.type};base64,${Buffer.from(b).toString('base64')}`; this.onloadend?.() }) }
}

const ceramic = new THREE.MeshStandardMaterial({ name: 'ceramic', color: 0xf6f5f1, roughness: 0.08, metalness: 0 })
const seatMat = new THREE.MeshStandardMaterial({ name: 'seat', color: 0xf8f7f4, roughness: 0.18, metalness: 0 })
// Brushed steel: mirror chrome only reflects the wall behind it and vanishes against it.
const chrome = new THREE.MeshStandardMaterial({ name: 'steel', color: 0x9c9c9c, roughness: 0.32, metalness: 1 })

/** A wall-hung WC's plan: straight back on the wall, sides swelling to a rounded front (+y). */
function wcOutline(scale = 1) {
  const s = new THREE.Shape()
  const k = (x, y) => [x * scale, y * scale]
  s.moveTo(...k(-0.17, 0))
  s.lineTo(...k(0.17, 0))
  s.bezierCurveTo(...k(0.2, 0.2), ...k(0.17, 0.53), ...k(0, 0.54))
  s.bezierCurveTo(...k(-0.17, 0.53), ...k(-0.2, 0.2), ...k(-0.17, 0))
  return s
}

/** Extrude a plan outline upward: shape y → +z (front), extrusion → +y, from `y0`, back at z = `back`. */
function upright(shape, height, y0, back, bevel) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 8, curveSegments: 48 })
  g.rotateX(-Math.PI / 2) // extrusion (z) → up; shape y → −z
  g.rotateY(Math.PI) // front to +z
  g.translate(0, y0 + bevel, back)
  return g
}

function wc() {
  const group = new THREE.Group()
  const back = -0.275
  // Bowl: taller at the back, tapering toward the bottom like a real wall-hung pan.
  const bowl = upright(wcOutline(), 0.24, 0.1, back, 0.03)
  const pos = bowl.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i)
    const t = Math.min(1, Math.max(0, (y - 0.1) / 0.3))
    const s = 0.72 + 0.28 * Math.sqrt(t)
    pos.setX(i, pos.getX(i) * s)
    pos.setZ(i, back + (pos.getZ(i) - back) * (0.8 + 0.2 * t))
  }
  bowl.computeVertexNormals()
  group.add(new THREE.Mesh(bowl, ceramic))
  // Seat and closed lid, a hair apart so they read as two parts.
  group.add(new THREE.Mesh(upright(wcOutline(1.01), 0.01, 0.4, back + 0.01, 0.006), seatMat))
  group.add(new THREE.Mesh(upright(wcOutline(0.99), 0.008, 0.425, back + 0.02, 0.006), seatMat))
  // Chrome flush plate with two buttons, on the wall above.
  const plate = new THREE.Mesh(new RoundedBoxGeometry(0.25, 0.165, 0.012, 3, 0.004), chrome)
  plate.position.set(0, 1.0, back + 0.006)
  group.add(plate)
  for (const x of [-0.045, 0.045]) {
    const b = new THREE.Mesh(new RoundedBoxGeometry(0.075, 0.11, 0.006, 2, 0.002), chrome)
    b.position.set(x, 1.0, back + 0.014)
    group.add(b)
  }
  return group
}

function basin() {
  const group = new THREE.Group()
  // Vessel basin: one lathe profile, outside up and over the rim, back down inside.
  const p = [[0, 0], [0.075, 0], [0.095, 0.008], [0.16, 0.045], [0.195, 0.1], [0.205, 0.135], [0.2, 0.142], [0.19, 0.14], [0.185, 0.118], [0.15, 0.06], [0.07, 0.028], [0, 0.026]]
  // The bowl sits forward of the vanity's centre so the mixer can stand behind its rim.
  const vessel = new THREE.LatheGeometry(p.map(([x, y]) => new THREE.Vector2(x, y)), 96)
  vessel.translate(0, 0, 0.05)
  vessel.computeVertexNormals()
  group.add(new THREE.Mesh(vessel, ceramic))
  const drain = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.004, 32), chrome)
  drain.position.set(0, 0.028, 0.05)
  group.add(drain)
  // Tall mixer just behind the basin (clear of the wall), its spout arching over the bowl.
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.3, 40), chrome)
  body.position.set(0, 0.15, -0.2)
  group.add(body)
  const curve = new THREE.CubicBezierCurve3(new THREE.Vector3(0, 0.29, -0.2), new THREE.Vector3(0, 0.37, -0.18), new THREE.Vector3(0, 0.37, -0.03), new THREE.Vector3(0, 0.31, 0.01))
  group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.012, 24, false), chrome))
  const lever = new THREE.Mesh(new RoundedBoxGeometry(0.012, 0.012, 0.07, 2, 0.004), chrome)
  lever.position.set(0.03, 0.27, -0.2)
  lever.rotation.set(0, 0.3, 0)
  group.add(lever)
  return group
}

/** Bake every part's transform into its vertices: the model must not rely on node transforms. */
function bake(object) {
  object.updateMatrixWorld(true)
  object.traverse((o) => {
    if (!o.isMesh) return
    o.geometry = o.geometry.clone().applyMatrix4(o.matrixWorld)
    o.position.set(0, 0, 0); o.rotation.set(0, 0, 0); o.scale.set(1, 1, 1)
  })
  object.updateMatrixWorld(true)
  return object
}

async function glb(object) {
  const scene = new THREE.Scene()
  scene.add(bake(object))
  const out = await new GLTFExporter().parseAsync(scene, { binary: true })
  return Buffer.from(out)
}

function dims(object) {
  const box = new THREE.Box3().setFromObject(object)
  const size = box.getSize(new THREE.Vector3())
  return { w: Math.round(size.x * 1000) / 1000, d: Math.round(size.z * 1000) / 1000, h: Math.round(box.max.y * 1000) / 1000 }
}

const MODELS = { wright_wc: ['Wall-hung WC', wc()], wright_basin: ['Vessel basin with mixer', basin()] }
const libraryData = resolve(root, 'engine', 'src', 'library-data.json')
const whitelist = resolve(root, 'backend', 'data', 'library_models.json')
const lib = JSON.parse(readFileSync(libraryData, 'utf8'))
const wl = JSON.parse(readFileSync(whitelist, 'utf8'))
for (const [id, [name, object]] of Object.entries(MODELS)) {
  const file = resolve(root, 'backend', 'data', 'library', `${id}.glb`)
  writeFileSync(file, await glb(object))
  // Draco-compress like the rest of the library (scripts/library-optimize.mjs).
  execFileSync(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['-y', '@gltf-transform/cli@4', 'draco', file, file], { stdio: 'pipe', shell: process.platform === 'win32' })
  lib[id] = { name, dims: dims(object), author: 'Wright', license: 'CC0', source: 'scripts/sanitary.mjs' }
  wl[id] = { baked: true }
  console.log('✓', id, lib[id].dims, `${Math.round(statSync(file).size / 1024)} KB`)
}
writeFileSync(libraryData, `${JSON.stringify(lib, null, 2)}\n`)
writeFileSync(whitelist, `${JSON.stringify(wl, null, 2)}\n`)
