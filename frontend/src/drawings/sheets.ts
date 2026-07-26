/**
 * Sheet rendering — the scene IR compiled to construction drawings.
 *
 * Layout follows the convention every real set uses: the drawing occupies the left of the
 * sheet, and a fixed-width data column down the right carries the legend, the schedules,
 * the general notes and the title block. A sheet without its schedule is a picture; with
 * it, it is a document a contractor can price and build from.
 *
 * Scope discipline: these are SCHEMATIC sheets. Geometry, quantities and product data are
 * real and derived from the IR. What is deliberately absent is anything requiring an
 * engineer's judgement — no cable sizing, no load calculation, no pipe gradient design, no
 * structural determination. Every sheet is stamped accordingly. Wright quantifies and
 * specifies; a licensed engineer certifies.
 */
import type { AnnotationKind, AnnotationNode, ItemNode, Scene, Vec2, ZoneNode } from '../scene/types'
import { ANNOTATION_META, removalArea } from '../scene/construction'
import {
  fitProjection, openingGeometry, wallQuad, wallAxes, zoneArea, zoneLabelPoint,
  pointInPolygon, type Projection,
} from './geometry'
import { furnitureGlyph, glyphFor, itemTag, keynote, deviceSymbol } from './symbols'
import { renderTable, notesBlock, notesHeight, tableHeight, type Column } from './table'

const SHEET = { w: 1190, h: 842 }
const MARGIN = { top: 28, right: 28, bottom: 28, left: 28 }
const COL = { w: 300, gap: 24 }
const TITLE_BLOCK_H = 132

const INK = '#1B1A17'
const HAIRLINE = '#B9B5AD'
const POCHE = '#2A2824'
const GHOST = '#D8D5CF'
const MUTE = '#8A867E'
const DEMO_RED = '#D64545'

const n = (v: number): string => v.toFixed(1)
const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const pts = (ps: Vec2[]): string => ps.map(([x, y]) => `${n(x)},${n(y)}`).join(' ')

/** Product data for the schedules. Kept as an injected lookup so the renderer stays pure
 *  and synchronous — the catalog loads asynchronously in the app. */
export interface ProductInfo { name?: string; retailer?: string; price_egp?: number }
export type ProductLookup = (assetKey: string) => ProductInfo | undefined

export type SheetKind = 'floor' | 'demolition' | 'power' | 'ceiling' | 'plumbing' | 'furniture'

export interface SheetMeta {
  kind: SheetKind
  title: string
  number: string
  discipline: string
  shows: AnnotationKind[]
}

export const SHEETS: Record<SheetKind, SheetMeta> = {
  floor: { kind: 'floor', title: 'General Arrangement Plan', number: 'A-101', discipline: 'ARCHITECTURAL', shows: [] },
  demolition: { kind: 'demolition', title: 'Demolition Plan', number: 'A-102', discipline: 'ARCHITECTURAL', shows: ['remove_wall'] },
  furniture: { kind: 'furniture', title: 'Furniture Layout Plan', number: 'A-103', discipline: 'ARCHITECTURAL', shows: [] },
  power: { kind: 'power', title: 'Power & Small Power Plan', number: 'E-201', discipline: 'ELECTRICAL', shows: ['add_outlet', 'add_switch', 'ac_unit'] },
  ceiling: { kind: 'ceiling', title: 'Reflected Ceiling Plan', number: 'E-202', discipline: 'ELECTRICAL', shows: ['light_point'] },
  plumbing: { kind: 'plumbing', title: 'Plumbing & Drainage Plan', number: 'P-301', discipline: 'PLUMBING', shows: ['plumbing_point', 'drainage_point'] },
}

export const SHEET_ORDER: SheetKind[] = ['floor', 'demolition', 'furniture', 'power', 'ceiling', 'plumbing']

/* ------------------------------------------------------------------ helpers */

const zoneAt = (scene: Scene, p: Vec2): ZoneNode | undefined =>
  scene.zones.find((z) => pointInPolygon(p, z.polygon))

/** The room an annotation serves.
 *
 *  Wall-mounted devices sit exactly ON a wall centreline, which is a zone boundary — so a
 *  naive point-in-polygon test finds nothing and the panel schedule prints "—" for the area
 *  served. Probe a short way along the wall normal instead, both directions, and take
 *  whichever side is a room. */
function zoneOf(scene: Scene, a: AnnotationNode): ZoneNode | undefined {
  const direct = zoneAt(scene, a.position)
  if (direct) return direct

  const wall = a.wallId ? scene.walls.find((w) => w.id === a.wallId) : undefined
  if (!wall) return undefined

  const { normal } = wallAxes(wall)
  for (const k of [0.3, -0.3, 0.6, -0.6]) {
    const probe: Vec2 = [a.position[0] + normal[0] * k, a.position[1] + normal[1] * k]
    const z = zoneAt(scene, probe)
    if (z) return z
  }
  return undefined
}

/* ------------------------------------------------------------------ base plan */

function basePlan(scene: Scene, p: Projection, ghost: boolean): string {
  const parts: string[] = []
  const fill = ghost ? GHOST : POCHE

  for (const w of scene.walls) {
    parts.push(`<polygon points="${pts(wallQuad(w).map(p.project))}" fill="${fill}" stroke="${fill}" stroke-width="0.5"/>`)
  }

  const openings = openingGeometry(scene)
  for (const og of openings) parts.push(`<polygon points="${pts(og.quad.map(p.project))}" fill="#FFFFFF"/>`)

  const lineColor = ghost ? '#B4B0A9' : INK
  for (const og of openings) {
    const [j0, j1] = og.jambs
    const t = (og.wall.exterior ? 0.25 : 0.12) / 2
    const off = (q: Vec2, k: number): Vec2 => [q[0] + og.normal[0] * k, q[1] + og.normal[1] * k]

    for (const j of [j0, j1]) {
      const a = p.project(off(j, t))
      const b = p.project(off(j, -t))
      parts.push(`<line x1="${n(a[0])}" y1="${n(a[1])}" x2="${n(b[0])}" y2="${n(b[1])}" stroke="${lineColor}" stroke-width="1"/>`)
    }

    if (og.opening.type === 'window') {
      for (const k of [t * 0.45, -t * 0.45]) {
        const a = p.project(off(j0, k))
        const b = p.project(off(j1, k))
        parts.push(`<line x1="${n(a[0])}" y1="${n(a[1])}" x2="${n(b[0])}" y2="${n(b[1])}" stroke="${lineColor}" stroke-width="0.8"/>`)
      }
    } else {
      const width = og.opening.width
      const hinge = p.project(j0)
      const leafEnd = p.project([j0[0] + og.normal[0] * width, j0[1] + og.normal[1] * width])
      const openEdge = p.project(j1)
      const r = p.len(width)
      parts.push(`<line x1="${n(hinge[0])}" y1="${n(hinge[1])}" x2="${n(leafEnd[0])}" y2="${n(leafEnd[1])}" stroke="${lineColor}" stroke-width="1.2"/>`)
      parts.push(`<path d="M ${n(leafEnd[0])} ${n(leafEnd[1])} A ${n(r)} ${n(r)} 0 0 1 ${n(openEdge[0])} ${n(openEdge[1])}" fill="none" stroke="${ghost ? '#CFCBC4' : HAIRLINE}" stroke-width="0.8"/>`)
    }
  }
  return parts.join('\n')
}

/** Room names and areas. Drawn AFTER the overlays with a white halo (paint-order: stroke),
 *  because on the furniture sheet the label point sits under the bed — a plan whose room
 *  names disappear behind the furniture is worse than one with no names at all. */
function roomLabels(scene: Scene, p: Projection, ghost: boolean, showArea = true): string {
  const color = ghost ? MUTE : INK
  const halo = 'paint-order="stroke" stroke="#FFFFFF" stroke-width="3.5" stroke-linejoin="round"'
  return scene.zones.map((z) => {
    const [x, y] = p.project(zoneLabelPoint(z))
    return `<g text-anchor="middle">
      <text x="${n(x)}" y="${n(y - 3)}" font-family="IBM Plex Sans, sans-serif" font-size="11" font-weight="500" fill="${color}" letter-spacing="0.4" ${halo}>${esc(z.name.toUpperCase())}</text>
      ${showArea ? `<text x="${n(x)}" y="${n(y + 11)}" font-family="IBM Plex Mono, monospace" font-size="9" fill="${MUTE}" ${halo}>${zoneArea(z).toFixed(1)} m²</text>` : ''}
    </g>`
  }).join('\n')
}

/** Overall dimension strings, plus a per-room internal string across the top. */
function dimensions(scene: Scene, p: Projection): string {
  const [minX, minY] = p.min
  const [maxX, maxY] = p.max
  const OFF = 30
  const out: string[] = []

  const tick = (x: number, y: number, vertical: boolean): string => {
    const d = 3.5
    return vertical
      ? `<line x1="${n(x - d)}" y1="${n(y - d)}" x2="${n(x + d)}" y2="${n(y + d)}" stroke="${INK}" stroke-width="1"/>`
      : `<line x1="${n(x - d)}" y1="${n(y + d)}" x2="${n(x + d)}" y2="${n(y - d)}" stroke="${INK}" stroke-width="1"/>`
  }

  const bl = p.project([minX, minY])
  const br = p.project([maxX, minY])
  const hy = bl[1] + OFF
  out.push(`<line x1="${n(bl[0])}" y1="${n(hy)}" x2="${n(br[0])}" y2="${n(hy)}" stroke="${INK}" stroke-width="0.7"/>`)
  out.push(tick(bl[0], hy, false), tick(br[0], hy, false))
  out.push(`<text x="${n((bl[0] + br[0]) / 2)}" y="${n(hy - 6)}" text-anchor="middle" font-family="IBM Plex Mono, monospace" font-size="10" fill="${INK}">${Math.round((maxX - minX) * 1000)}</text>`)

  const tl = p.project([minX, maxY])
  const vx = tl[0] - OFF
  out.push(`<line x1="${n(vx)}" y1="${n(tl[1])}" x2="${n(vx)}" y2="${n(bl[1])}" stroke="${INK}" stroke-width="0.7"/>`)
  out.push(tick(vx, tl[1], true), tick(vx, bl[1], true))
  const my = (tl[1] + bl[1]) / 2
  out.push(`<text x="${n(vx - 6)}" y="${n(my)}" text-anchor="middle" font-family="IBM Plex Mono, monospace" font-size="10" fill="${INK}" transform="rotate(-90 ${n(vx - 6)} ${n(my)})">${Math.round((maxY - minY) * 1000)}</text>`)

  // Internal string: each distinct vertical wall line becomes a running dimension.
  const xsSet = new Set<number>([minX, maxX])
  for (const w of scene.walls) {
    if (Math.abs(w.start[0] - w.end[0]) < 0.01) xsSet.add(w.start[0])
  }
  const xs = [...xsSet].sort((a, b) => a - b)
  const dy = tl[1] - 18
  for (let i = 0; i < xs.length - 1; i++) {
    const a = p.project([xs[i], maxY])
    const b = p.project([xs[i + 1], maxY])
    if (b[0] - a[0] < 26) continue
    out.push(`<line x1="${n(a[0])}" y1="${n(dy)}" x2="${n(b[0])}" y2="${n(dy)}" stroke="${MUTE}" stroke-width="0.6"/>`)
    out.push(tick(a[0], dy, false), tick(b[0], dy, false))
    out.push(`<text x="${n((a[0] + b[0]) / 2)}" y="${n(dy - 5)}" text-anchor="middle" font-family="IBM Plex Mono, monospace" font-size="8" fill="${MUTE}">${Math.round((xs[i + 1] - xs[i]) * 1000)}</text>`)
  }
  return out.join('\n')
}

/* ------------------------------------------------------------------ overlays */

interface TaggedItem { item: ItemNode; tag: string; info?: ProductInfo }

function tagItems(scene: Scene, lookup?: ProductLookup): TaggedItem[] {
  return scene.items.map((item, i) => ({
    item,
    tag: `F-${String(i + 1).padStart(2, '0')}`,
    info: lookup?.(item.assetKey),
  }))
}

/** Furniture drawn as scaled plan glyphs with tag bubbles. Rugs draw first so solid pieces
 *  sit on top of them, which is also how they sit in the room. */
function furnitureOverlay(tagged: TaggedItem[], p: Projection): string {
  const ordered = [...tagged].sort((a, b) => Number(glyphFor(b.item.assetKey) === 'rug') - Number(glyphFor(a.item.assetKey) === 'rug'))
  return ordered.map(({ item, tag }) => {
    const [cx, cy] = p.project(item.position)
    const w = p.len(item.dimensions.width)
    const d = p.len(item.dimensions.depth)
    const glyph = glyphFor(item.assetKey)
    // Rugs are context, not scheduled furniture, so they carry no tag bubble.
    const tagMark = glyph === 'rug' ? '' : itemTag(tag, cx, cy - d / 2 - 11)
    return `<g transform="translate(${n(cx)} ${n(cy)}) rotate(${n(-item.rotation)})">${furnitureGlyph(glyph, w, d)}</g>${tagMark}`
  }).join('\n')
}

/** Demolition: hatched wall, dashed outline, keynote bubble, and a dimension locating it. */
function demolitionOverlay(scene: Scene, p: Projection): string {
  const anns = (scene.annotations ?? []).filter((a) => a.kind === 'remove_wall')
  return anns.map((a, i) => {
    const wall = scene.walls.find((w) => w.id === a.wallId)
    if (!wall) return ''
    const quad = wallQuad(wall).map(p.project)
    const { normal } = wallAxes(wall)
    const [cx, cy] = p.project(a.position)
    const tag = p.project([a.position[0] + normal[0] * 1.2, a.position[1] + normal[1] * 1.2])
    return `<polygon points="${pts(quad)}" fill="url(#demoHatch)" stroke="${DEMO_RED}" stroke-width="1.4" stroke-dasharray="6 3"/>
      <line x1="${n(cx)}" y1="${n(cy)}" x2="${n(tag[0])}" y2="${n(tag[1])}" stroke="${DEMO_RED}" stroke-width="0.7"/>
      ${keynote(i + 1, tag[0], tag[1], DEMO_RED)}`
  }).join('\n')
}

/** Circuit assignment: one small-power circuit per room, numbered in plan order. Deliberately
 *  simple and declared as schematic — real circuit design is the engineer's, not ours. */
function circuitsByRoom(scene: Scene, anns: AnnotationNode[]): Map<string, string> {
  const rooms = [...new Set(anns.map((a) => zoneOf(scene, a)?.id ?? 'x'))]
  const map = new Map<string, string>()
  rooms.forEach((id, i) => map.set(id, `P-${i + 1}`))
  return map
}

function powerOverlay(scene: Scene, p: Projection, shown: AnnotationNode[]): string {
  const circuits = circuitsByRoom(scene, shown)
  const blue = ANNOTATION_META.add_outlet.color
  const out: string[] = []

  // Distribution board in the circulation zone.
  const hall = scene.zones.find((z) => z.category === 'hallway') ?? scene.zones[0]
  const db = p.project(zoneLabelPoint(hall))
  out.push(`<g transform="translate(${n(db[0])} ${n(db[1] + 30)})">
    <rect x="-17" y="-8" width="34" height="16" fill="#FFFFFF" stroke="${INK}" stroke-width="1.3"/>
    <line x1="-17" y1="-8" x2="17" y2="8" stroke="${INK}" stroke-width="0.8"/>
    <text y="-12" text-anchor="middle" font-family="IBM Plex Mono, monospace" font-size="8" font-weight="600" fill="${INK}">DB-1</text>
  </g>`)

  // Homeruns are drawn the way they are on a real sheet: a short arrowed tail leaving the
  // first device of each circuit, labelled with the circuit designation — NOT a line traced
  // all the way back to the board. Full routing is the contractor's, and drawing it across
  // the plan just makes a mess of the architecture underneath.
  for (const [zoneId, circuit] of circuits) {
    const first = shown.find((a) => (zoneOf(scene, a)?.id ?? 'x') === zoneId)
    if (!first) continue
    const from = p.project(first.position)
    const toDb: Vec2 = [db[0] - from[0], db[1] + 30 - from[1]]
    const mag = Math.hypot(toDb[0], toDb[1]) || 1
    const dir: Vec2 = [toDb[0] / mag, toDb[1] / mag]
    const start: Vec2 = [from[0] + dir[0] * 9, from[1] + dir[1] * 9]
    const end: Vec2 = [from[0] + dir[0] * 30, from[1] + dir[1] * 30]
    const ang = (Math.atan2(dir[1], dir[0]) * 180) / Math.PI
    out.push(`<line x1="${n(start[0])}" y1="${n(start[1])}" x2="${n(end[0])}" y2="${n(end[1])}" stroke="${blue}" stroke-width="0.9"/>
      <g transform="translate(${n(end[0])} ${n(end[1])}) rotate(${n(ang)})">
        <polygon points="0,0 -5,-2.4 -5,2.4" fill="${blue}"/>
        <line x1="-5" y1="-3.5" x2="-5" y2="3.5" stroke="${blue}" stroke-width="0.9"/>
      </g>
      <text x="${n(end[0] + dir[0] * 12)}" y="${n(end[1] + dir[1] * 12 + 3)}" text-anchor="middle" font-family="IBM Plex Mono, monospace" font-size="7.5" font-weight="600" fill="${blue}">${circuit}</text>`)
  }

  for (const a of shown) {
    const [x, y] = p.project(a.position)
    const circuit = circuits.get(zoneOf(scene, a)?.id ?? 'x')
    // Mounting height is the other thing an electrician reads off the sheet.
    const h = a.height != null ? `+${Math.round(a.height * 1000)}` : undefined
    out.push(deviceSymbol(a.kind, x, y, a.kind === 'ac_unit' ? h : circuit))
  }
  return out.join('\n')
}

function ceilingOverlay(scene: Scene, p: Projection, shown: AnnotationNode[]): string {
  const out: string[] = []
  const switches = (scene.annotations ?? []).filter((a) => a.kind === 'add_switch')

  shown.forEach((a, i) => {
    const [x, y] = p.project(a.position)
    out.push(deviceSymbol(a.kind, x, y, `L${i + 1}`))
    // Switch leg: the dashed arc tying a fixture to the switch that controls it.
    const zone = zoneOf(scene, a)
    const sw = switches.find((s) => zoneOf(scene, s)?.id === zone?.id)
    if (sw) {
      const [sx, sy] = p.project(sw.position)
      out.push(`<path d="M ${n(x)} ${n(y)} Q ${n((x + sx) / 2 + 18)} ${n((y + sy) / 2)} ${n(sx)} ${n(sy)}" fill="none" stroke="${ANNOTATION_META.light_point.color}" stroke-width="0.7" stroke-dasharray="3 3" opacity="0.8"/>`)
    }
  })
  return out.join('\n')
}

/** Pipe size by kind and room: WCs take 110 mm drainage, everything else 50 mm; supply is
 *  20 mm. These are the standard residential sizes, printed as specification not design. */
const pipeSize = (a: AnnotationNode, zone?: ZoneNode): string =>
  a.kind === 'plumbing_point' ? 'Ø20 CW' : zone?.category === 'bathroom' ? 'Ø110' : 'Ø50'

function plumbingOverlay(scene: Scene, p: Projection, shown: AnnotationNode[]): string {
  return shown.map((a) => {
    const [x, y] = p.project(a.position)
    return deviceSymbol(a.kind, x, y, pipeSize(a, zoneOf(scene, a)))
  }).join('\n')
}

/* ------------------------------------------------------------------ data column */

function legend(kinds: AnnotationKind[], quantities: Map<AnnotationKind, string>, x: number, y: number, w: number): string {
  if (!kinds.length) return ''
  const rows = kinds.map((k, i) => {
    const yy = y + 32 + i * 24
    return `${deviceSymbol(k, x + 20, yy)}
      <text x="${n(x + 44)}" y="${n(yy + 3.5)}" font-family="IBM Plex Sans, sans-serif" font-size="9" fill="${INK}">${esc(ANNOTATION_META[k].label)}</text>
      <text x="${n(x + w - 8)}" y="${n(yy + 3.5)}" text-anchor="end" font-family="IBM Plex Mono, monospace" font-size="9" fill="${MUTE}">${esc(quantities.get(k) ?? '0')}</text>`
  }).join('\n')

  return `<text x="${n(x)}" y="${n(y + 12)}" font-family="IBM Plex Sans, sans-serif" font-size="9" font-weight="600" fill="${MUTE}" letter-spacing="1">LEGEND</text>
    <rect x="${n(x)}" y="${n(y + 20)}" width="${n(w)}" height="${n(kinds.length * 24 + 10)}" fill="#FFFFFF" stroke="${INK}" stroke-width="0.9"/>
    ${rows}`
}

const legendHeight = (kinds: AnnotationKind[]): number => (kinds.length ? 20 + kinds.length * 24 + 10 + 14 : 0)

function titleBlock(scene: Scene, meta: SheetMeta, index: number, total: number): string {
  const x = SHEET.w - MARGIN.right - COL.w
  const y = SHEET.h - MARGIN.bottom - TITLE_BLOCK_H
  const date = new Date().toISOString().slice(0, 10)
  const rule = (yy: number) => `<line x1="${n(x)}" y1="${n(yy)}" x2="${n(x + COL.w)}" y2="${n(yy)}" stroke="${HAIRLINE}" stroke-width="0.7"/>`

  return `<rect x="${n(x)}" y="${n(y)}" width="${n(COL.w)}" height="${n(TITLE_BLOCK_H)}" fill="#FFFFFF" stroke="${INK}" stroke-width="1.2"/>
    ${rule(y + 30)}${rule(y + 62)}${rule(y + 92)}
    <text x="${n(x + 12)}" y="${n(y + 20)}" font-family="IBM Plex Sans, sans-serif" font-size="14" font-weight="600" fill="${INK}" letter-spacing="0.3">Wright</text>
    <text x="${n(x + COL.w - 12)}" y="${n(y + 20)}" text-anchor="end" font-family="IBM Plex Sans, sans-serif" font-size="7.5" fill="${DEMO_RED}" letter-spacing="0.5">SCHEMATIC — NOT FOR CONSTRUCTION</text>

    <text x="${n(x + 12)}" y="${n(y + 46)}" font-family="IBM Plex Sans, sans-serif" font-size="7.5" fill="${MUTE}" letter-spacing="0.6">PROJECT</text>
    <text x="${n(x + 76)}" y="${n(y + 46)}" font-family="IBM Plex Sans, sans-serif" font-size="10.5" fill="${INK}">${esc(scene.name)}</text>
    <text x="${n(x + 76)}" y="${n(y + 56)}" font-family="IBM Plex Sans, sans-serif" font-size="7.5" fill="${MUTE}">New Cairo, Egypt</text>

    <text x="${n(x + 12)}" y="${n(y + 78)}" font-family="IBM Plex Sans, sans-serif" font-size="7.5" fill="${MUTE}" letter-spacing="0.6">SHEET</text>
    <text x="${n(x + 76)}" y="${n(y + 78)}" font-family="IBM Plex Sans, sans-serif" font-size="10.5" font-weight="500" fill="${INK}">${esc(meta.title)}</text>
    <text x="${n(x + COL.w - 12)}" y="${n(y + 78)}" text-anchor="end" font-family="IBM Plex Sans, sans-serif" font-size="7.5" fill="${MUTE}" letter-spacing="0.6">${meta.discipline}</text>

    <text x="${n(x + 12)}" y="${n(y + 108)}" font-family="IBM Plex Mono, monospace" font-size="13" font-weight="600" fill="${INK}">${meta.number}</text>
    <text x="${n(x + 76)}" y="${n(y + 108)}" font-family="IBM Plex Mono, monospace" font-size="8.5" fill="${MUTE}">${date}   1:50 @ A3   SHEET ${index} OF ${total}</text>
    <text x="${n(x + 12)}" y="${n(y + 120)}" font-family="IBM Plex Sans, sans-serif" font-size="7" fill="${MUTE}">Quantities and specification generated by Wright from the project model.</text>
    <text x="${n(x + 12)}" y="${n(y + 128)}" font-family="IBM Plex Sans, sans-serif" font-size="7" fill="${MUTE}">Structural and MEP design to be certified by a licensed engineer.</text>`
}

function northArrow(x: number, y: number): string {
  return `<g transform="translate(${x} ${y})">
    <circle r="15" fill="none" stroke="${HAIRLINE}" stroke-width="0.8"/>
    <polygon points="0,-12 4.5,5.5 0,1.5 -4.5,5.5" fill="${INK}"/>
    <text y="-18" text-anchor="middle" font-family="IBM Plex Sans, sans-serif" font-size="8.5" font-weight="600" fill="${INK}">N</text>
  </g>`
}

/* ------------------------------------------------------------------ per-sheet data */

function quantityByKind(scene: Scene, anns: AnnotationNode[]): Map<AnnotationKind, string> {
  const out = new Map<AnnotationKind, string>()
  const counts = new Map<AnnotationKind, number>()
  for (const a of anns) counts.set(a.kind, (counts.get(a.kind) ?? 0) + 1)

  for (const [kind, count] of counts) {
    if (kind === 'remove_wall') {
      const area = anns.filter((a) => a.kind === 'remove_wall').reduce((s, a) => s + removalArea(scene, a), 0)
      out.set(kind, `${area.toFixed(1)} m²`)
    } else {
      const unit = ANNOTATION_META[kind].unit
      out.set(kind, `${count} ${unit}${count === 1 ? '' : 's'}`)
    }
  }
  return out
}

const NOTES: Record<SheetKind, string[]> = {
  floor: [
    'All dimensions in millimetres, to structural face unless noted otherwise.',
    'Contractor to verify all dimensions on site before ordering or fabrication.',
    'Room areas are net internal, measured to finished wall face.',
  ],
  demolition: [
    'Load-bearing status of all walls to be confirmed by a licensed structural engineer before any demolition begins.',
    'Isolate and make safe all electrical and water services in the affected zone prior to works.',
    'Protect all surfaces to remain. Remove debris from site daily.',
    'Quantities shown are gross wall face area, for pricing only.',
  ],
  furniture: [
    'Furniture positions are indicative and coordinated with power and lighting layouts.',
    'Refer to the furniture schedule for specification, supplier and unit price.',
    'Minimum 900 mm maintained to principal circulation routes.',
  ],
  power: [
    'Schematic layout only. Circuit design, cable sizing and protective device selection by a licensed electrical engineer.',
    'Mounting heights shown to centre of accessory above finished floor level.',
    'All socket outlets to be switched, to Egyptian Code of Practice.',
    'Final positions to be confirmed on site against the furniture layout.',
  ],
  ceiling: [
    'Schematic layout only. Lighting design and circuit loading by a licensed electrical engineer.',
    'Fixture positions set out from finished wall faces, dimensions to fixture centre.',
    'Switch legs indicative; final switching to be agreed with the client before first fix.',
  ],
  plumbing: [
    'Schematic layout only. Pipe sizing, gradients and venting by a licensed plumbing engineer.',
    'Drainage to fall a minimum 1:40 to the nearest stack unless noted otherwise.',
    'All supply points to be isolated individually and pressure tested before closing up.',
  ],
}

/** The schedule that belongs on each sheet, if any. */
function scheduleFor(
  kind: SheetKind, scene: Scene, shown: AnnotationNode[], tagged: TaggedItem[], x: number, y: number,
): { svg: string; height: number } | null {
  const money = (v?: number): string => (v == null ? '—' : v.toLocaleString('en-US'))

  if (kind === 'furniture') {
    const rows = tagged.filter((t) => glyphFor(t.item.assetKey) !== 'rug')
    const cols: Column[] = [
      { label: 'Tag', width: 34, mono: true },
      { label: 'Description', width: 122 },
      { label: 'Supplier', width: 66 },
      { label: 'EGP', width: 78, align: 'right', mono: true },
    ]
    const total = rows.reduce((s, t) => s + (t.info?.price_egp ?? 0), 0)
    return {
      svg: renderTable({
        title: 'Furniture Schedule',
        columns: cols,
        x, y,
        rows: rows.map((t) => [
          t.tag,
          t.info?.name ?? t.item.assetKey.split('.').slice(-1)[0].replace(/_/g, ' '),
          t.info?.retailer ?? '—',
          money(t.info?.price_egp),
        ]),
        footer: ['', 'TOTAL', '', money(total)],
      }),
      height: tableHeight(rows.length, true) + 14,
    }
  }

  if (kind === 'demolition') {
    const rows = shown.filter((a) => a.kind === 'remove_wall')
    const cols: Column[] = [
      { label: '#', width: 24, mono: true },
      { label: 'Element', width: 118 },
      { label: 'Area', width: 56, align: 'right', mono: true },
      { label: 'Method', width: 102 },
    ]
    return {
      svg: renderTable({
        title: 'Demolition Schedule',
        columns: cols,
        x, y,
        rows: rows.map((a, i) => {
          const wall = scene.walls.find((ww) => ww.id === a.wallId)
          return [
            String(i + 1),
            wall?.semantic?.replace(/_/g, ' ') ?? 'wall',
            `${removalArea(scene, a).toFixed(1)} m²`,
            'Strip out, cart away',
          ]
        }),
        footer: ['', 'TOTAL', `${rows.reduce((s, a) => s + removalArea(scene, a), 0).toFixed(1)} m²`, ''],
      }),
      height: tableHeight(rows.length, true) + 14,
    }
  }

  if (kind === 'power') {
    const circuits = circuitsByRoom(scene, shown)
    const cols: Column[] = [
      { label: 'Ckt', width: 34, mono: true },
      { label: 'Area served', width: 116 },
      { label: 'Pts', width: 30, align: 'right', mono: true },
      { label: 'Breaker', width: 120, mono: true },
    ]
    const rows = [...circuits.entries()].map(([zoneId, ckt]) => {
      const zone = scene.zones.find((z) => z.id === zoneId)
      const devices = shown.filter((a) => (zoneOf(scene, a)?.id ?? 'x') === zoneId)
      const hasAc = devices.some((d) => d.kind === 'ac_unit')
      return [ckt, zone?.name ?? '—', String(devices.length), hasAc ? '20 A — by engineer' : '16 A — by engineer']
    })
    return {
      svg: renderTable({ title: 'Panel Schedule — DB-1', columns: cols, x, y, rows }),
      height: tableHeight(rows.length, false) + 14,
    }
  }

  if (kind === 'ceiling') {
    const cols: Column[] = [
      { label: 'Type', width: 38, mono: true },
      { label: 'Location', width: 124, },
      { label: 'Mount', width: 138 },
    ]
    const rows = shown.map((a, i) => [`L${i + 1}`, zoneOf(scene, a)?.name ?? '—', 'Surface, ceiling'])
    return {
      svg: renderTable({ title: 'Lighting Fixture Schedule', columns: cols, x, y, rows }),
      height: tableHeight(rows.length, false) + 14,
    }
  }

  if (kind === 'plumbing') {
    const cols: Column[] = [
      { label: 'Ref', width: 38, mono: true },
      { label: 'Location', width: 108 },
      { label: 'Service', width: 70 },
      { label: 'Size', width: 84, align: 'right', mono: true },
    ]
    const rows = shown.map((a, i) => {
      const zone = zoneOf(scene, a)
      return [
        `${a.kind === 'plumbing_point' ? 'W' : 'D'}${i + 1}`,
        zone?.name ?? '—',
        a.kind === 'plumbing_point' ? 'Cold supply' : 'Drainage',
        pipeSize(a, zone),
      ]
    })
    return {
      svg: renderTable({ title: 'Plumbing Point Schedule', columns: cols, x, y, rows }),
      height: tableHeight(rows.length, false) + 14,
    }
  }

  if (kind === 'floor') {
    const cols: Column[] = [
      { label: 'Room', width: 130 },
      { label: 'Floor finish', width: 110 },
      { label: 'Area', width: 60, align: 'right', mono: true },
    ]
    const rows = scene.zones.map((z) => [z.name, z.floorMaterial.name, `${zoneArea(z).toFixed(1)} m²`])
    return {
      svg: renderTable({
        title: 'Room Schedule',
        columns: cols, x, y, rows,
        footer: ['TOTAL', '', `${scene.zones.reduce((s, z) => s + zoneArea(z), 0).toFixed(1)} m²`],
      }),
      height: tableHeight(rows.length, true) + 14,
    }
  }

  return null
}

/* ------------------------------------------------------------------ the builder */

export function renderSheet(
  scene: Scene, kind: SheetKind, index = 1, total = 1, lookup?: ProductLookup,
): string {
  const meta = SHEETS[kind]
  const colX = SHEET.w - MARGIN.right - COL.w

  const area = {
    x: MARGIN.left + 60,
    y: MARGIN.top + 62,
    w: colX - COL.gap - (MARGIN.left + 60),
    h: SHEET.h - MARGIN.top - MARGIN.bottom - 62 - 52,
  }
  const p = fitProjection(scene, area)
  const anns = scene.annotations ?? []
  const shown = anns.filter((a) => meta.shows.includes(a.kind))
  const tagged = tagItems(scene, lookup)
  const ghost = kind !== 'floor' && kind !== 'furniture'

  const overlay =
    kind === 'demolition' ? demolitionOverlay(scene, p)
    : kind === 'furniture' ? furnitureOverlay(tagged, p)
    : kind === 'power' ? powerOverlay(scene, p, shown)
    : kind === 'ceiling' ? ceilingOverlay(scene, p, shown)
    : kind === 'plumbing' ? plumbingOverlay(scene, p, shown)
    : ''

  // Data column, stacked top-down: legend, schedule, notes. The title block is pinned to
  // the bottom, so the notes get whatever is left.
  let cy = MARGIN.top + 62
  const visibleKinds = meta.shows.filter((k) => shown.some((a) => a.kind === k))
  const legendSvg = legend(visibleKinds, quantityByKind(scene, shown), colX, cy, COL.w)
  cy += legendHeight(visibleKinds)

  const schedule = scheduleFor(kind, scene, shown, tagged, colX, cy)
  if (schedule) cy += schedule.height

  const notes = NOTES[kind]
  const notesFits = cy + notesHeight(notes, COL.w) < SHEET.h - MARGIN.bottom - TITLE_BLOCK_H - 10
  const notesSvg = notesFits ? notesBlock('General Notes', notes, colX, cy, COL.w) : ''

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${SHEET.w}" height="${SHEET.h}" viewBox="0 0 ${SHEET.w} ${SHEET.h}">
  <defs>
    <pattern id="demoHatch" width="7" height="7" patternTransform="rotate(45)" patternUnits="userSpaceOnUse">
      <line x1="0" y1="0" x2="0" y2="7" stroke="${DEMO_RED}" stroke-width="1.6" stroke-opacity="0.5"/>
    </pattern>
  </defs>
  <rect width="${SHEET.w}" height="${SHEET.h}" fill="#FFFFFF"/>
  <rect x="${MARGIN.left}" y="${MARGIN.top}" width="${SHEET.w - MARGIN.left - MARGIN.right}" height="${SHEET.h - MARGIN.top - MARGIN.bottom}" fill="none" stroke="${INK}" stroke-width="1.2"/>
  <line x1="${n(colX - COL.gap / 2)}" y1="${MARGIN.top}" x2="${n(colX - COL.gap / 2)}" y2="${SHEET.h - MARGIN.bottom}" stroke="${HAIRLINE}" stroke-width="0.8"/>

  <text x="${MARGIN.left + 16}" y="${MARGIN.top + 32}" font-family="IBM Plex Sans, sans-serif" font-size="16" font-weight="500" fill="${INK}">${esc(meta.title)}</text>
  <text x="${MARGIN.left + 16}" y="${MARGIN.top + 48}" font-family="IBM Plex Mono, monospace" font-size="9" fill="${MUTE}">${esc(scene.name)} · ${meta.number} · 1:50</text>

  ${basePlan(scene, p, ghost)}
  ${dimensions(scene, p)}
  ${overlay}
  ${roomLabels(scene, p, ghost, kind === 'floor')}
  ${northArrow(colX - COL.gap - 26, MARGIN.top + 44)}
  ${legendSvg}
  ${schedule?.svg ?? ''}
  ${notesSvg}
  ${titleBlock(scene, meta, index, total)}
</svg>`
}

/** Which sheets this scene warrants — the drawing register, without drawing anything.
 *  Split out so chrome that only needs the count (the tab badge) doesn't pay to rasterise
 *  six A3 sheets on every scene mutation. */
export function sheetKindsFor(scene: Scene): SheetKind[] {
  const anns = scene.annotations ?? []
  return SHEET_ORDER.filter((k) => {
    if (k === 'floor') return true
    if (k === 'furniture') return scene.items.length > 0
    return anns.some((a) => SHEETS[k].shows.includes(a.kind))
  })
}

export function renderSet(scene: Scene, lookup?: ProductLookup): { meta: SheetMeta; svg: string }[] {
  const wanted = sheetKindsFor(scene)
  return wanted.map((k, i) => ({ meta: SHEETS[k], svg: renderSheet(scene, k, i + 1, wanted.length, lookup) }))
}
