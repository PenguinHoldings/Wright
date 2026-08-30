/**
 * Capture real viewport frames for the pairwise comparison.
 *
 *   node scripts/capture-scenes.mjs --in <dir-of-scene-json> --out <dir-for-jpegs>
 *
 * WHY this exists. The product's render is image-to-image: the viewport frame is handed to
 * nano-banana-2 as load-bearing structure, so the render shows the apartment that was
 * actually designed and priced. Judging designs from a TEXT render instead would grade the
 * image model's imagination, not the design -- flux invents its own layout.
 *
 * The agent's own browser pane cannot produce that frame: it is never displayed, so the tab
 * reports visibilityState "hidden", react-three-fiber never sizes the canvas off its parent
 * (it sits at the 300x150 default), nothing is drawn, and preserveDrawingBuffer preserves an
 * empty buffer. That is a limitation of the harness, not of the app -- on a real machine the
 * flow works fine.
 *
 * So: drive a REAL headless Chromium. The page is genuinely visible to itself, r3f sizes and
 * renders normally, textures and GLBs load, and the app's own captureViewport() runs exactly
 * as it does for a user -- post-processing included, since it reads the composited canvas.
 *
 * The scene is injected through the same localStorage key the app persists to, so nothing in
 * the app is stubbed or special-cased for the test.
 */
import { chromium } from 'playwright'
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, basename } from 'node:path'

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : d }
const IN = arg('in', 'pairwise')
const OUT = arg('out', 'pairwise-shots')
const APP = arg('app', 'http://localhost:5173')
const SETTLE = Number(arg('settle', '9000'))
/** Which room's view chip to frame before walking in. */
const ROOM = arg('room', 'living')
/** 'walk' (render-faithful, first person) or 'orbit' (whole room, for human judging). */
const VIEW = arg('view', 'walk')
/** Wheel notches to dolly AFTER framing; positive pulls back. Orbit needs this. */
const DOLLY = Number(arg('dolly', '0'))

mkdirSync(OUT, { recursive: true })
const files = readdirSync(IN).filter((f) => f.endsWith('.json'))
if (!files.length) { console.error(`no scene json in ${IN}`); process.exit(1) }

const browser = await chromium.launch({
  // SwiftShader gives headless Chromium a real WebGL2 implementation. Without it the canvas
  // context creation fails and every capture comes back blank.
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-web-security'],
})
const rows = []
for (const file of files) {
  const rec = JSON.parse(readFileSync(join(IN, file), 'utf8'))
  if (!rec.scene) { rows.push(`${file}: no scene in record — skipped`); continue }

  // A FRESH context per scene. Reusing one page across all eighteen crashed the tab:
  // SwiftShader's WebGL contexts are not fully reclaimed on reload, so memory climbs until
  // the renderer dies mid-run. A new context also guarantees clean localStorage, so no
  // scene can leak into the next capture.
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 })
  const page = await ctx.newPage()
  // The app boots a project from the BACKEND (App.tsx -> useProjects.boot() -> open(id) ->
  // getProject) and hydrates the scene from it, overwriting anything seeded into
  // localStorage. Left alone, every capture silently showed the SAME saved project instead
  // of the generated design -- eighteen identical pictures, each plausible on its own.
  //
  // Serving an empty list does not work either: with no project the app drops to the home
  // screen and there is no viewport at all. So serve ONE synthetic project whose payload
  // carries this fixture's scene. The app then boots exactly as it always does, and the
  // design under test is what it hydrates.
  const projectId = 'eval-fixture'
  const summary = {
    id: projectId, name: rec.fixture ?? 'eval', schema_version: 1,
    created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
  }
  await ctx.route('**/api/projects**', async (route) => {
    const url = new URL(route.request().url())
    const isDetail = /\/api\/projects\/[^/]+$/.test(url.pathname)
    if (route.request().method() !== 'GET') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(summary) })
    }
    return route.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify(isDetail ? { ...summary, scene: rec.scene } : [summary]),
    })
  })
  try {

    // Seed the scene through the app's own persistence key, then load the app fresh so it
    // boots from it like any returning session.
    await page.goto(APP, { waitUntil: 'domcontentloaded' })
    await page.evaluate((scene) => {
      localStorage.setItem('wright.scene', JSON.stringify({ state: { scene }, version: 0 }))
      localStorage.setItem('wright.view', JSON.stringify({ state: { view: 'workspace' }, version: 0 }))
    }, rec.scene)
    await page.reload({ waitUntil: 'load' })

    // Wait for the canvas to size off its parent — the signal that r3f is actually running.
    await page.waitForFunction(() => {
      const c = document.querySelector('canvas')
      return !!c && c.width > 400 && c.height > 300
    }, { timeout: 45000 }).catch(() => {})

    // Then let GLBs, textures and the HDRI actually LAND. A fixed timeout is not enough:
    // assets are multi-MB from R2, and capturing early gives untextured placeholder boxes
    // instead of furniture -- which would have made the whole comparison meaningless.
    await page.waitForLoadState('networkidle', { timeout: 90000 }).catch(() => {})
    await page.waitForTimeout(SETTLE)

    // FRAME IT THE WAY THE PRODUCT DOES. The app gates rendering on first-person
    // (`canRender = camMode === 'firstperson'`), so a render is always an eye-level interior
    // shot -- an orbit view is never what gets rendered.
    //
    // But walking in cold drops you wherever the rig puts you, which in testing was a blank
    // corner wall. So: press the room's view chip FIRST to frame the living room, THEN walk in.
    // Same two controls a user presses, in the same order, so every capture is comparable.
    const press = (re) => page.evaluate((src) => {
      const b = [...document.querySelectorAll('button')].find((e) => new RegExp(src, 'i').test(e.textContent.trim()))
      if (b) b.click()
      return !!b
    }, re)

    // ORDER MATTERS: Walk FIRST, then the room chip. Framing in orbit and then walking in
    // discards the framing -- the rig drops you at a fixed entry position, which in testing
    // put the camera inside a doorway looking at a door. Entering first-person and THEN
    // focusing the room moves the camera into it, looking at the furniture.
    // VIEW MODE. `walk` is what the RENDER pipeline needs — the photoreal pass is
    // image-to-image off a first-person frame, and an orbit view is never what gets rendered.
    // But first-person crops the room: judging a composition from inside it means half the
    // furniture is behind the camera. `orbit` frames the whole room instead, which is the
    // right shot for a human comparing arrangements rather than for the renderer.
    // In orbit, DO NOT then press the room chip: the named views glide the camera in close,
    // and focusing a room from orbit lands it a metre off the window with the furniture out
    // of frame. Plain orbit already frames the whole flat, which is the point of this mode.
    const walked = VIEW === 'orbit' ? await press('^Orbit$') : await press('^Walk$')
    await page.waitForTimeout(2500)          // camera transition (700ms) plus settle frames
    const framed = await press(`^${ROOM}$`)

    // Then pull back. Focusing a room in orbit lands the camera a metre off the window wall
    // with the seating behind it; plain orbit sits so far out the near walls occlude the
    // whole floor. Neither shows an arrangement. Focus first, then dolly out a few notches:
    // close enough that the furniture reads, far enough that the whole group is in frame.
    if (DOLLY) {
      const box = await page.evaluate(() => {
        const c = document.querySelector('canvas')
        if (!c) return null
        const r = c.getBoundingClientRect()
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
      })
      if (box) {
        await page.mouse.move(box.x, box.y)
        for (let i = 0; i < Math.abs(DOLLY); i++) {
          await page.mouse.wheel(0, DOLLY > 0 ? 240 : -240)
          await page.waitForTimeout(160)
        }
        await page.waitForTimeout(1200)
      }
    }
    await page.waitForTimeout(2500)          // view transition
    if (!framed || !walked) rows.push(`${file}: WARNING walked=${walked} framed=${framed}`)

    // Moving the camera can trigger lazy loads of whatever just came into view.
    await page.waitForLoadState('networkidle', { timeout: 60000 }).catch(() => {})
    await page.waitForTimeout(3000)

    // One round-trip: reading the canvas twice doubles the window in which the renderer
    // can die and take the capture with it.
    const got = await page.evaluate(() => {
      const c = document.querySelector('canvas')
      if (!c || c.width < 400) return { shot: null, w: c?.width ?? 0, h: c?.height ?? 0 }
      return { shot: c.toDataURL('image/jpeg', 0.92), w: c.width, h: c.height }
    })
    const shot = got.shot
    const meta = { w: got.w, h: got.h }

    if (!shot) {
      rows.push(`${file}: canvas never sized (${JSON.stringify(meta)})`)
    } else {
      const buf = Buffer.from(shot.split(',')[1], 'base64')
      const out = basename(file).replace(/\.json$/, '.jpg')
      writeFileSync(join(OUT, out), buf)
      rows.push(`${file}: ${meta.w}x${meta.h} ${(buf.length / 1024).toFixed(0)}KB -> ${out}`)
    }
  } catch (err) {
    // One bad scene must not take the run down -- report it and move to the next.
    rows.push(`${file}: FAILED ${String(err).slice(0, 90)}`)
  } finally {
    await ctx.close().catch(() => {})
  }
  console.log(rows[rows.length - 1])
}

await browser.close()
console.log(`\n=== captured ${rows.filter((r) => r.includes('->')).length}/${files.length} ===\n${rows.join('\n')}`)
