/**
 * Developer marketing floor plan — the INPUT to the demo, drawn from the scene it becomes.
 *
 * This is deliberately NOT a Wright construction sheet (sheets.ts). It is the kind of plan a
 * buyer is handed when they purchase a core-and-shell unit: solid poché walls, softly tinted
 * rooms, names and metric dimensions, a scale bar, a sales title block. The unit is sold
 * EMPTY — core and shell — so the plan carries no furniture, which is also the right "before"
 * for a demo whose whole arc is empty shell to finished home.
 *
 * Why generate it from DEMO_SCENE rather than hand-draw it: the demo says "we import this
 * plan" and then the 3D flat appears. That sentence is only honest if the plan and the flat
 * are the same geometry. Walls, rooms, doors and windows all come straight from the IR, so
 * they match the model the import produces exactly — including the CLOSED kitchen the
 * demolition beat later opens.
 */
import type { Scene, Vec2, ZoneNode } from '../scene/types'
import { fitProjection, openingGeometry, wallQuad, zoneArea, zoneLabelPoint, type Projection } from './geometry'

const SHEET = { w: 1000, h: 780 }
const MARGIN = { top: 44, right: 40, bottom: 104, left: 40 }

// A warm, printed-sales-plan palette — not Wright's instrument shell.
const PAPER = '#F6F4EF'
const WALL = '#3A3733'
const ROOM_A = '#ECE8E0'
const ROOM_WET = '#E3E7E8'
const INK = '#2B2824'
const SOFT = '#9A948A'

const n = (v: number): string => v.toFixed(1)
const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const pts = (ps: Vec2[]): string => ps.map(([x, y]) => `${n(x)},${n(y)}`).join(' ')

/** Room dimension string in the sales-plan idiom: "3.75 × 3.60". Derived from the zone's
 *  bounding box, which for these rectangular rooms is the true internal size. */
function roomDims(zone: ZoneNode): string {
  const xs = zone.polygon.map((p) => p[0])
  const ys = zone.polygon.map((p) => p[1])
  const w = Math.max(...xs) - Math.min(...xs)
  const h = Math.max(...ys) - Math.min(...ys)
  return `${w.toFixed(2)} × ${h.toFixed(2)}`
}

/** Room floor tints, keyed by category — wet rooms read cooler, like a real sales plan. */
function roomFill(zone: ZoneNode): string {
  return zone.category === 'bathroom' || zone.category === 'kitchen' ? ROOM_WET : ROOM_A
}

function rooms(scene: Scene, p: Projection): string {
  return scene.zones.map((z) => `<polygon points="${pts(z.polygon.map(p.project))}" fill="${roomFill(z)}"/>`).join('\n')
}

/** Walls as solid poché with the openings knocked back out, plus door swings and window
 *  glyphs — the same reading as a printed plan. */
function walls(scene: Scene, p: Projection): string {
  const out: string[] = []
  for (const w of scene.walls) {
    out.push(`<polygon points="${pts(wallQuad(w).map(p.project))}" fill="${WALL}"/>`)
  }
  const openings = openingGeometry(scene)
  for (const og of openings) out.push(`<polygon points="${pts(og.quad.map(p.project))}" fill="${PAPER}"/>`)

  for (const og of openings) {
    const [j0, j1] = og.jambs
    const t = (og.wall.exterior ? 0.25 : 0.12) / 2
    const off = (q: Vec2, k: number): Vec2 => [q[0] + og.normal[0] * k, q[1] + og.normal[1] * k]
    for (const j of [j0, j1]) {
      const a = p.project(off(j, t))
      const b = p.project(off(j, -t))
      out.push(`<line x1="${n(a[0])}" y1="${n(a[1])}" x2="${n(b[0])}" y2="${n(b[1])}" stroke="${WALL}" stroke-width="1.4"/>`)
    }
    if (og.opening.type === 'window') {
      for (const k of [t * 0.5, -t * 0.5]) {
        const a = p.project(off(j0, k))
        const b = p.project(off(j1, k))
        out.push(`<line x1="${n(a[0])}" y1="${n(a[1])}" x2="${n(b[0])}" y2="${n(b[1])}" stroke="${WALL}" stroke-width="1"/>`)
      }
    } else {
      const width = og.opening.width
      const hinge = p.project(j0)
      const leaf = p.project([j0[0] + og.normal[0] * width, j0[1] + og.normal[1] * width])
      const edge = p.project(j1)
      const r = p.len(width)
      out.push(`<line x1="${n(hinge[0])}" y1="${n(hinge[1])}" x2="${n(leaf[0])}" y2="${n(leaf[1])}" stroke="${SOFT}" stroke-width="1.1"/>`)
      out.push(`<path d="M ${n(leaf[0])} ${n(leaf[1])} A ${n(r)} ${n(r)} 0 0 1 ${n(edge[0])} ${n(edge[1])}" fill="none" stroke="${SOFT}" stroke-width="1"/>`)
    }
  }
  return out.join('\n')
}

function labels(scene: Scene, p: Projection): string {
  return scene.zones.map((z) => {
    const [x, y] = p.project(zoneLabelPoint(z))
    return `<g text-anchor="middle">
      <text x="${n(x)}" y="${n(y - 4)}" font-family="Georgia, 'Times New Roman', serif" font-size="14" fill="${INK}" letter-spacing="0.5">${esc(z.name)}</text>
      <text x="${n(x)}" y="${n(y + 13)}" font-family="Georgia, serif" font-size="11" fill="${SOFT}" font-style="italic">${roomDims(z)}</text>
    </g>`
  }).join('\n')
}

/* ---- chrome: scale bar, north arrow, title block -------------------------------- */

function scaleBar(p: Projection, x: number, y: number): string {
  // A 5 m bar with 1 m ticks.
  const unit = p.len(1)
  const out = [`<text x="${n(x)}" y="${n(y - 6)}" font-family="Georgia, serif" font-size="9" fill="${SOFT}">0            5 m</text>`]
  for (let i = 0; i < 5; i++) {
    out.push(`<rect x="${n(x + i * unit)}" y="${n(y)}" width="${n(unit)}" height="4" fill="${i % 2 ? PAPER : WALL}" stroke="${WALL}" stroke-width="0.6"/>`)
  }
  return out.join('\n')
}

function northArrow(x: number, y: number): string {
  return `<g transform="translate(${x} ${y})">
    <circle r="13" fill="none" stroke="${SOFT}" stroke-width="0.8"/>
    <polygon points="0,-11 4,5 0,1.5 -4,5" fill="${WALL}"/>
    <text y="-16" text-anchor="middle" font-family="Georgia, serif" font-size="9" fill="${INK}">N</text>
  </g>`
}

/** Render the whole developer plan for a scene. Title/subtitle are the sales-sheet framing. */
export function renderMarketingPlan(
  scene: Scene,
  opts: { title?: string; subtitle?: string } = {},
): string {
  // Clear vertical band under the title block so the plan never rides up into it.
  const titleBand = 64
  const area = {
    x: MARGIN.left + 30,
    y: MARGIN.top + titleBand,
    w: SHEET.w - MARGIN.left - MARGIN.right - 60,
    h: SHEET.h - MARGIN.top - MARGIN.bottom - titleBand,
  }
  const p = fitProjection(scene, area)
  const gross = scene.zones.reduce((s, z) => s + zoneArea(z), 0)
  const beds = scene.zones.filter((z) => z.category === 'bedroom').length
  const title = opts.title ?? scene.name
  const subtitle = opts.subtitle ?? `${beds} Bedroom · ${gross.toFixed(0)} m² · Core & Shell`

  // The footer band: scale bar (left) and north arrow (right) on one line, the disclaimer
  // on its own line below, so nothing overlaps.
  const barY = SHEET.h - MARGIN.bottom + 44
  const discY = SHEET.h - 30

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${SHEET.w}" height="${SHEET.h}" viewBox="0 0 ${SHEET.w} ${SHEET.h}">
  <rect width="${SHEET.w}" height="${SHEET.h}" fill="${PAPER}"/>
  <rect x="14" y="14" width="${SHEET.w - 28}" height="${SHEET.h - 28}" fill="none" stroke="${WALL}" stroke-width="1"/>
  <rect x="18" y="18" width="${SHEET.w - 36}" height="${SHEET.h - 36}" fill="none" stroke="${SOFT}" stroke-width="0.5"/>

  <text x="${MARGIN.left + 6}" y="${MARGIN.top + 22}" font-family="Georgia, serif" font-size="23" fill="${INK}" letter-spacing="1">${esc(title)}</text>
  <text x="${MARGIN.left + 6}" y="${MARGIN.top + 41}" font-family="Georgia, serif" font-size="12" fill="${SOFT}" letter-spacing="1.5">${esc(subtitle.toUpperCase())}</text>
  <line x1="${MARGIN.left + 6}" y1="${MARGIN.top + 52}" x2="${SHEET.w - MARGIN.right - 6}" y2="${MARGIN.top + 52}" stroke="${SOFT}" stroke-width="0.5"/>

  ${rooms(scene, p)}
  ${walls(scene, p)}
  ${labels(scene, p)}

  ${scaleBar(p, MARGIN.left + 6, barY)}
  ${northArrow(SHEET.w - MARGIN.right - 20, barY + 2)}
  <text x="${SHEET.w / 2}" y="${discY}" text-anchor="middle" font-family="Georgia, serif" font-size="10" fill="${SOFT}" font-style="italic">Core &amp; shell handover. Dimensions in metres, approximate. Not to scale for construction.</text>
</svg>`
}
