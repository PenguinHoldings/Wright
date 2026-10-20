/**
 * Web copies of the generated meshes: Draco-compressed shapes and WebP textures, about a quarter of
 * the size, written beside the originals in backend/data/generated-web/ (the model route serves a
 * web copy first; the originals stay as made, for refitting and repainting). Run after a mesh batch:
 *   node scripts/mesh/web.mjs [--force]
 * These are the files to host (R2) for a deploy.
 */
import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..', '..')
const src = join(root, 'backend', 'data', 'generated')
const out = join(root, 'backend', 'data', 'generated-web')
const force = process.argv.includes('--force')
mkdirSync(out, { recursive: true })

const todo = readdirSync(src).filter((f) => f.endsWith('.glb')).filter((f) => force || !existsSync(join(out, f)) || statSync(join(out, f)).mtimeMs < statSync(join(src, f)).mtimeMs)
console.log(`${todo.length} to make`)

const one = (f) => new Promise((done) => {
  execFile(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['-y', '@gltf-transform/cli@4', 'optimize', join(src, f), join(out, f), '--compress', 'draco', '--texture-compress', 'webp', '--simplify', 'false'],
    { shell: process.platform === 'win32' }, (err) => { if (err) console.log('✗', f, String(err.message).split('\n')[0]); done(!err) })
})

let made = 0
const queue = [...todo]
await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) { if (await one(queue.shift())) made++; if (made % 25 === 0 && made) console.log(made, 'made') } }))
const size = (dir) => readdirSync(dir).filter((f) => f.endsWith('.glb')).reduce((a, f) => a + statSync(join(dir, f)).size, 0) / 1048576
console.log(`${made} made. originals ${size(src).toFixed(0)} MB, web copies ${size(out).toFixed(0)} MB`)
