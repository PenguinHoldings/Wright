/**
 * Sheet rendering — the scene IR compiled to construction drawings.
 *
 * Each exported builder returns a complete standalone SVG string for one sheet. They share
 * a frame, a title block and a base plan; what changes is the overlay: demolition hatching,
 * power symbols, ceiling fixtures, plumbing points, or furniture footprints.
 *
 * Scope discipline: these are SCHEMATIC sheets. They carry real geometry, real quantities
 * and real product data, and they deliberately stop short of anything that needs an
 * engineer's judgement — no circuit design, no pipe sizing, no structural calls. The title
 * block says so on every sheet, matching the standing line that Wright quantifies and
 * specifies while humans certify.
 */
import type { AnnotationKind, AnnotationNode, Scene } from '../scene/types'
import { ANNOTATION_META, removalArea } from '../scene/construction'
import {
  fitProjection, openingGeometry, wallQuad, wallAxes, wallLength, zoneArea, zoneLabelPoint,
  type Projection,
} from './geometry'

// A3 landscape at ~4 units/mm, the ratio a printed set is checked at.
const SHEET = { w: 1190, h: 842 }
const MARGIN = { top: 28, right: 28, bottom: 28, left: 28 }
const TITLE_BLOCK = { w: 300, h: 132 }

const INK = '#1B1A17'
const HAIRLINE = '#B9B5AD'
const POCHE = '#2A2824'
const MUTE = '#8A867E'
const DEMO_RED = '#D64545'

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const pts = (ps: [number, number][]): string => ps.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')

/** Greedy word wrap to a character budget. SVG <text> has no wrapping of its own. */
function wrapText(s: string, chars: number): string[] {
  const out: string[] = []
  let line = ''
  for (const word of s.split(' ')) {
    if (line && (line + ' ' + word).length > chars) { out.push(line); line = word }
    else line = line ? `${line} ${word}` : word
  }
  if (line) out.push(line)
  return out
}

export type SheetKind = 'floor' | 'demolition' | 'power' | 'ceiling' | 'plumbing' | 'furniture'

export interface SheetMeta {
  kind: SheetKind
  /** Sheet title as printed in the title block. */
  title: string
  /** Sheet number, e.g. "A-101". */
  number: string
  /** Annotation kinds this sheet is responsible for showing. */
  shows: AnnotationKind[]
}

export const SHEETS: Record<SheetKind, SheetMeta> = {
  floor: { kind: 'floor', title: 'General Arrangement Plan', number: 'A-101', shows: [] },
  demolition: { kind: 'demolition', title: 'Demolition Plan', number: 'A-102', shows: ['remove_wall'] },
  furniture: { kind: 'furniture', title: 'Furniture Layout Plan', number: 'A-103', shows: [] },
  power: { kind: 'power', title: 'Power & Small Power Plan', number: 'E-201', shows: ['add_outlet', 'add_switch', 'ac_unit'] },
  ceiling: { kind: 'ceiling', title: 'Reflected Ceiling Plan', number: 'E-202', shows: ['light_point'] },
  plumbing: { kind: 'plumbing', title: 'Plumbing & Drainage Plan', number: 'P-301', shows: ['plumbing_point', 'drainage_point'] },
}

export const SHEET_ORDER: SheetKind[] = ['floor', 'demolition', 'furniture', 'power', 'ceiling', 'plumbing']

/* ------------------------------------------------------------------ base plan */

/** Walls as poché (solid section fill), with openings knocked out and door swings drawn.
 *  This is the substrate every sheet sits on; overlays draw on top of it. */
function basePlan(scene: Scene, p: Projection, opts: { ghost?: boolean } = {}): string {
  const parts: string[] = []
  const fill = opts.ghost ? '#D8D5CF' : POCHE
  const stroke = opts.ghost ? '#D8D5CF' : POCHE

  for (const w of scene.walls) {
    parts.push(
      `<polygon points="${pts(wallQuad(w).map(p.project))}" fill="${fill}" stroke="${stroke}" stroke-width="0.5"/>`,
    )
  }

  // Knock the openings out of the poché, then draw what sits in the gap.
  const openings = openingGeometry(scene)
  for (const og of openings) {
    parts.push(`<polygon points="${pts(og.quad.map(p.project))}" fill="#FFFFFF"/>`)
  }

  for (const og of openings) {
    const [j0, j1] = og.jambs
    const t = (og.wall.exterior ? 0.25 : 0.12) / 2
    const off = (q: [number, number], k: number): [number, number] => [
      q[0] + og.normal[0] * k, q[1] + og.normal[1] * k,
    ]
    // Jamb returns — the short lines closing the wall either side of the gap.
    for (const j of [j0, j1]) {
      const a = p.project(off(j, t))
      const b = p.project(off(j, -t))
      parts.push(`<line x1="${a[0].toFixed(1)}" y1="${a[1].toFixed(1)}" x2="${b[0].toFixed(1)}" y2="${b[1].toFixed(1)}" stroke="${INK}" stroke-width="1"/>`)
    }

    if (og.opening.type === 'window') {
      // Two thin lines across the gap: the conventional window glyph in plan.
      for (const k of [t * 0.45, -t * 0.45]) {
        const a = p.project(off(j0, k))
        const b = p.project(off(j1, k))
        parts.push(`<line x1="${a[0].toFixed(1)}" y1="${a[1].toFixed(1)}" x2="${b[0].toFixed(1)}" y2="${b[1].toFixed(1)}" stroke="${INK}" stroke-width="0.8"/>`)
      }
    } else {
      // Door: leaf hinged at the first jamb, swung 90 degrees into the room, plus the arc.
      const width = og.opening.width
      const hinge = p.project(j0)
      const leafEnd = p.project([j0[0] + og.normal[0] * width, j0[1] + og.normal[1] * width])
      const openEdge = p.project(j1)
      const r = p.len(width)
      parts.push(`<line x1="${hinge[0].toFixed(1)}" y1="${hinge[1].toFixed(1)}" x2="${leafEnd[0].toFixed(1)}" y2="${leafEnd[1].toFixed(1)}" stroke="${INK}" stroke-width="1.2"/>`)
      parts.push(`<path d="M ${leafEnd[0].toFixed(1)} ${leafEnd[1].toFixed(1)} A ${r.toFixed(1)} ${r.toFixed(1)} 0 0 1 ${openEdge[0].toFixed(1)} ${openEdge[1].toFixed(1)}" fill="none" stroke="${HAIRLINE}" stroke-width="0.8"/>`)
    }
  }

  return parts.join('\n')
}

/** Room names, categories and areas. Areas are computed from the polygon, so they are the
 *  same numbers the Bill prices against. */
function roomLabels(scene: Scene, p: Projection, opts: { ghost?: boolean } = {}): string {
  const color = opts.ghost ? MUTE : INK
  return scene.zones.map((z) => {
    const [x, y] = p.project(zoneLabelPoint(z))
    const area = zoneArea(z)
    return `<g text-anchor="middle">
      <text x="${x.toFixed(1)}" y="${(y - 4).toFixed(1)}" font-family="IBM Plex Sans, sans-serif" font-size="12" font-weight="500" fill="${color}" letter-spacing="0.4">${esc(z.name.toUpperCase())}</text>
      <text x="${x.toFixed(1)}" y="${(y + 11).toFixed(1)}" font-family="IBM Plex Mono, monospace" font-size="10" fill="${MUTE}">${area.toFixed(1)} m²</text>
    </g>`
  }).join('\n')
}

/** Overall dimension strings below and left of the plan — witness lines, ticks, and the
 *  measurement in millimetres, which is what a contractor here works in. */
function dimensions(p: Projection): string {
  const [minX, minY] = p.min
  const [maxX, maxY] = p.max
  const OFF = 34
  const parts: string[] = []

  const tick = (x: number, y: number, vertical: boolean): string => {
    const d = 4
    return vertical
      ? `<line x1="${(x - d).toFixed(1)}" y1="${(y - d).toFixed(1)}" x2="${(x + d).toFixed(1)}" y2="${(y + d).toFixed(1)}" stroke="${INK}" stroke-width="1"/>`
      : `<line x1="${(x - d).toFixed(1)}" y1="${(y + d).toFixed(1)}" x2="${(x + d).toFixed(1)}" y2="${(y - d).toFixed(1)}" stroke="${INK}" stroke-width="1"/>`
  }

  // Horizontal overall, under the plan.
  const bl = p.project([minX, minY])
  const br = p.project([maxX, minY])
  const hy = bl[1] + OFF
  parts.push(`<line x1="${bl[0].toFixed(1)}" y1="${hy.toFixed(1)}" x2="${br[0].toFixed(1)}" y2="${hy.toFixed(1)}" stroke="${INK}" stroke-width="0.7"/>`)
  parts.push(tick(bl[0], hy, false), tick(br[0], hy, false))
  parts.push(`<line x1="${bl[0].toFixed(1)}" y1="${(bl[1] + 6).toFixed(1)}" x2="${bl[0].toFixed(1)}" y2="${(hy + 6).toFixed(1)}" stroke="${HAIRLINE}" stroke-width="0.5"/>`)
  parts.push(`<line x1="${br[0].toFixed(1)}" y1="${(br[1] + 6).toFixed(1)}" x2="${br[0].toFixed(1)}" y2="${(hy + 6).toFixed(1)}" stroke="${HAIRLINE}" stroke-width="0.5"/>`)
  parts.push(`<text x="${((bl[0] + br[0]) / 2).toFixed(1)}" y="${(hy - 7).toFixed(1)}" text-anchor="middle" font-family="IBM Plex Mono, monospace" font-size="11" fill="${INK}">${Math.round((maxX - minX) * 1000)}</text>`)

  // Vertical overall, left of the plan.
  const tl = p.project([minX, maxY])
  const vx = tl[0] - OFF
  parts.push(`<line x1="${vx.toFixed(1)}" y1="${tl[1].toFixed(1)}" x2="${vx.toFixed(1)}" y2="${bl[1].toFixed(1)}" stroke="${INK}" stroke-width="0.7"/>`)
  parts.push(tick(vx, tl[1], true), tick(vx, bl[1], true))
  parts.push(`<line x1="${(tl[0] - 6).toFixed(1)}" y1="${tl[1].toFixed(1)}" x2="${(vx - 6).toFixed(1)}" y2="${tl[1].toFixed(1)}" stroke="${HAIRLINE}" stroke-width="0.5"/>`)
  parts.push(`<line x1="${(bl[0] - 6).toFixed(1)}" y1="${bl[1].toFixed(1)}" x2="${(vx - 6).toFixed(1)}" y2="${bl[1].toFixed(1)}" stroke="${HAIRLINE}" stroke-width="0.5"/>`)
  const my = (tl[1] + bl[1]) / 2
  parts.push(`<text x="${(vx - 7).toFixed(1)}" y="${my.toFixed(1)}" text-anchor="middle" font-family="IBM Plex Mono, monospace" font-size="11" fill="${INK}" transform="rotate(-90 ${(vx - 7).toFixed(1)} ${my.toFixed(1)})">${Math.round((maxY - minY) * 1000)}</text>`)

  return parts.join('\n')
}

/* ------------------------------------------------------------------ symbols */

/** Standard plan symbols for the annotation kinds. Drawn at a fixed sheet size (not scaled
 *  with the plan) because symbols are conventional glyphs, not scaled objects. */
function annotationSymbol(kind: AnnotationKind, x: number, y: number): string {
  const c = ANNOTATION_META[kind].color
  const g = (inner: string) => `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)})">${inner}</g>`

  switch (kind) {
    case 'add_outlet':
      // Duplex socket: a half-disc on the wall with two contact ticks.
      return g(`<path d="M -7 0 A 7 7 0 0 1 7 0 Z" fill="#fff" stroke="${c}" stroke-width="1.4"/>
        <line x1="-2.6" y1="0" x2="-2.6" y2="-4.4" stroke="${c}" stroke-width="1.4"/>
        <line x1="2.6" y1="0" x2="2.6" y2="-4.4" stroke="${c}" stroke-width="1.4"/>
        <line x1="-7" y1="0" x2="7" y2="0" stroke="${c}" stroke-width="1.4"/>`)
    case 'add_switch':
      // Single-pole switch: the conventional lever glyph.
      return g(`<circle r="3" fill="#fff" stroke="${c}" stroke-width="1.4"/>
        <line x1="2" y1="-2" x2="8" y2="-7" stroke="${c}" stroke-width="1.4"/>
        <text x="10" y="-6" font-family="IBM Plex Mono, monospace" font-size="8" fill="${c}">S</text>`)
    case 'light_point':
      return g(`<circle r="6.5" fill="#fff" stroke="${c}" stroke-width="1.4"/>
        <line x1="-4.6" y1="-4.6" x2="4.6" y2="4.6" stroke="${c}" stroke-width="1.2"/>
        <line x1="4.6" y1="-4.6" x2="-4.6" y2="4.6" stroke="${c}" stroke-width="1.2"/>`)
    case 'ac_unit':
      return g(`<rect x="-11" y="-5" width="22" height="10" rx="1.5" fill="#fff" stroke="${c}" stroke-width="1.4"/>
        <line x1="-6" y1="-1.5" x2="6" y2="-1.5" stroke="${c}" stroke-width="1"/>
        <line x1="-6" y1="1.5" x2="6" y2="1.5" stroke="${c}" stroke-width="1"/>`)
    case 'plumbing_point':
      return g(`<circle r="6" fill="#fff" stroke="${c}" stroke-width="1.4"/>
        <text x="0" y="3.2" text-anchor="middle" font-family="IBM Plex Mono, monospace" font-size="8.5" font-weight="600" fill="${c}">W</text>`)
    case 'drainage_point':
      return g(`<circle r="6" fill="#fff" stroke="${c}" stroke-width="1.4"/>
        <circle r="2.4" fill="none" stroke="${c}" stroke-width="1.2"/>
        <text x="9" y="3" font-family="IBM Plex Mono, monospace" font-size="8" fill="${c}">FD</text>`)
    case 'remove_wall':
      return ''
  }
}

/** Walls flagged for removal: hatched, dashed outline, and a tag with the demolition area. */
function demolitionOverlay(scene: Scene, p: Projection): string {
  const anns = (scene.annotations ?? []).filter((a) => a.kind === 'remove_wall')
  return anns.map((a) => {
    const wall = scene.walls.find((w) => w.id === a.wallId)
    if (!wall) return ''
    const quad = wallQuad(wall).map(p.project)
    const area = (wallLength(wall) * wall.height).toFixed(1)
    const [cx, cy] = p.project(a.position)
    const { normal } = wallAxes(wall)
    const tag = p.project([a.position[0] + normal[0] * 0.9, a.position[1] + normal[1] * 0.9])
    return `<polygon points="${pts(quad)}" fill="url(#demoHatch)" stroke="${DEMO_RED}" stroke-width="1.4" stroke-dasharray="6 3"/>
      <line x1="${cx.toFixed(1)}" y1="${cy.toFixed(1)}" x2="${tag[0].toFixed(1)}" y2="${tag[1].toFixed(1)}" stroke="${DEMO_RED}" stroke-width="0.7"/>
      <g transform="translate(${tag[0].toFixed(1)} ${tag[1].toFixed(1)})">
        <rect x="-30" y="-19" width="60" height="19" fill="#fff" stroke="${DEMO_RED}" stroke-width="0.8"/>
        <text x="0" y="-11.5" text-anchor="middle" font-family="IBM Plex Sans, sans-serif" font-size="7.5" font-weight="600" fill="${DEMO_RED}">REMOVE</text>
        <text x="0" y="-3.5" text-anchor="middle" font-family="IBM Plex Mono, monospace" font-size="7.5" fill="${DEMO_RED}">${area} m²</text>
      </g>`
  }).join('\n')
}

/** Furniture footprints, rotated. Dimensions come from the catalog, so the plan agrees with
 *  what collision reasoned about and what the Bill charges for. */
function furnitureOverlay(scene: Scene, p: Projection): string {
  return scene.items.map((it) => {
    const [cx, cy] = p.project(it.position)
    const w = p.len(it.dimensions.width)
    const d = p.len(it.dimensions.depth)
    const label = it.assetKey.split('.').slice(-1)[0].replace(/_/g, ' ')
    return `<g transform="translate(${cx.toFixed(1)} ${cy.toFixed(1)}) rotate(${(-it.rotation).toFixed(1)})">
      <rect x="${(-w / 2).toFixed(1)}" y="${(-d / 2).toFixed(1)}" width="${w.toFixed(1)}" height="${d.toFixed(1)}" fill="#FFFFFF" fill-opacity="0.85" stroke="${INK}" stroke-width="0.9"/>
      <line x1="${(-w / 2).toFixed(1)}" y1="${(-d / 2).toFixed(1)}" x2="${(w / 2).toFixed(1)}" y2="${(-d / 2).toFixed(1)}" stroke="${INK}" stroke-width="1.8"/>
      <text y="3" text-anchor="middle" font-family="IBM Plex Sans, sans-serif" font-size="7" fill="${MUTE}">${esc(label)}</text>
    </g>`
  }).join('\n')
}

/* ------------------------------------------------------------------ legend + title block */

/** Legend rows carry the schedule quantity, which is what a contractor prices against.
 *  Point kinds count instances; remove_wall reports total demolition area instead, since
 *  "1 m²" for one wall would be plainly wrong. */
function legend(
  kinds: AnnotationKind[], quantities: Map<AnnotationKind, string>, x: number, y: number,
  note?: string,
): string {
  if (!kinds.length) return ''
  const noteH = note ? 18 + wrapText(note, 42).length * 9 : 0
  const rows = kinds.map((k, i) => {
    const yy = y + 28 + i * 26
    return `${annotationSymbol(k, x + 20, yy)}
      <text x="${x + 44}" y="${yy + 3.5}" font-family="IBM Plex Sans, sans-serif" font-size="10" fill="${INK}">${esc(ANNOTATION_META[k].label)}</text>
      <text x="${x + 186}" y="${yy + 3.5}" text-anchor="end" font-family="IBM Plex Mono, monospace" font-size="10" fill="${MUTE}">${esc(quantities.get(k) ?? '0')}</text>`
  }).join('\n')

  // Wrapped by hand — SVG <text> does not wrap, and the note must not run past the box.
  const noteLines = note ? wrapText(note, 42) : []
  const noteBlock = note
    ? `<line x1="${x}" y1="${y + 22 + kinds.length * 26}" x2="${x + 196}" y2="${y + 22 + kinds.length * 26}" stroke="${HAIRLINE}" stroke-width="0.7"/>
       ${noteLines.map((ln, i) => `<text x="${x + 12}" y="${y + 37 + kinds.length * 26 + i * 9}" font-family="IBM Plex Sans, sans-serif" font-size="7.5" fill="${DEMO_RED}">${esc(ln)}</text>`).join('\n')}`
    : ''

  return `<g>
    <rect x="${x}" y="${y}" width="196" height="${28 + kinds.length * 26 + noteH}" fill="#FFFFFF" stroke="${HAIRLINE}" stroke-width="0.8"/>
    <text x="${x + 12}" y="${y + 17}" font-family="IBM Plex Sans, sans-serif" font-size="9" font-weight="600" fill="${MUTE}" letter-spacing="1">LEGEND</text>
    ${rows}
    ${noteBlock}
  </g>`
}

function titleBlock(scene: Scene, meta: SheetMeta, index: number, total: number): string {
  const x = SHEET.w - MARGIN.right - TITLE_BLOCK.w
  const y = SHEET.h - MARGIN.bottom - TITLE_BLOCK.h
  const date = new Date().toISOString().slice(0, 10)
  const line = (yy: number) => `<line x1="${x}" y1="${yy}" x2="${x + TITLE_BLOCK.w}" y2="${yy}" stroke="${HAIRLINE}" stroke-width="0.7"/>`

  return `<g>
    <rect x="${x}" y="${y}" width="${TITLE_BLOCK.w}" height="${TITLE_BLOCK.h}" fill="#FFFFFF" stroke="${INK}" stroke-width="1.2"/>
    ${line(y + 30)}${line(y + 62)}${line(y + 92)}
    <text x="${x + 12}" y="${y + 20}" font-family="IBM Plex Sans, sans-serif" font-size="14" font-weight="600" fill="${INK}" letter-spacing="0.3">Wright</text>
    <text x="${x + TITLE_BLOCK.w - 12}" y="${y + 20}" text-anchor="end" font-family="IBM Plex Sans, sans-serif" font-size="8" fill="${MUTE}" letter-spacing="0.6">SCHEMATIC — NOT FOR CONSTRUCTION</text>

    <text x="${x + 12}" y="${y + 46}" font-family="IBM Plex Sans, sans-serif" font-size="8" fill="${MUTE}" letter-spacing="0.6">PROJECT</text>
    <text x="${x + 78}" y="${y + 46}" font-family="IBM Plex Sans, sans-serif" font-size="11" fill="${INK}">${esc(scene.name)}</text>
    <text x="${x + 12}" y="${y + 56}" font-family="IBM Plex Sans, sans-serif" font-size="7.5" fill="${MUTE}">New Cairo, Egypt</text>

    <text x="${x + 12}" y="${y + 78}" font-family="IBM Plex Sans, sans-serif" font-size="8" fill="${MUTE}" letter-spacing="0.6">SHEET</text>
    <text x="${x + 78}" y="${y + 78}" font-family="IBM Plex Sans, sans-serif" font-size="11" font-weight="500" fill="${INK}">${esc(meta.title)}</text>

    <text x="${x + 12}" y="${y + 108}" font-family="IBM Plex Mono, monospace" font-size="13" font-weight="600" fill="${INK}">${meta.number}</text>
    <text x="${x + 78}" y="${y + 108}" font-family="IBM Plex Mono, monospace" font-size="9" fill="${MUTE}">${date}   1:50 @ A3   ${index}/${total}</text>
    <text x="${x + 12}" y="${y + 120}" font-family="IBM Plex Sans, sans-serif" font-size="7" fill="${MUTE}">Quantities and specification by Wright.</text>
    <text x="${x + 12}" y="${y + 128}" font-family="IBM Plex Sans, sans-serif" font-size="7" fill="${MUTE}">Structural and MEP work to be certified by a licensed engineer.</text>
  </g>`
}

function northArrow(x: number, y: number): string {
  return `<g transform="translate(${x} ${y})">
    <circle r="16" fill="none" stroke="${HAIRLINE}" stroke-width="0.8"/>
    <polygon points="0,-13 5,6 0,1.5 -5,6" fill="${INK}"/>
    <text y="-19" text-anchor="middle" font-family="IBM Plex Sans, sans-serif" font-size="9" font-weight="600" fill="${INK}">N</text>
  </g>`
}

/* ------------------------------------------------------------------ the builder */

/** Schedule quantity per kind, already formatted for the legend. Wall removals total their
 *  face area (the number a demolition crew quotes); everything else is a pluralised count. */
function quantityByKind(scene: Scene, anns: AnnotationNode[]): Map<AnnotationKind, string> {
  const out = new Map<AnnotationKind, string>()
  const counts = new Map<AnnotationKind, number>()
  for (const a of anns) counts.set(a.kind, (counts.get(a.kind) ?? 0) + 1)

  for (const [kind, n] of counts) {
    if (kind === 'remove_wall') {
      const area = anns
        .filter((a) => a.kind === 'remove_wall')
        .reduce((sum, a) => sum + removalArea(scene, a), 0)
      out.set(kind, `${area.toFixed(1)} m²`)
    } else {
      const unit = ANNOTATION_META[kind].unit
      out.set(kind, `${n} ${unit}${n === 1 ? '' : 's'}`)
    }
  }
  return out
}

/** Render one sheet to a standalone SVG string. */
export function renderSheet(scene: Scene, kind: SheetKind, index = 1, total = 1): string {
  const meta = SHEETS[kind]
  // Leave room for the dimension strings on the left/bottom and the legend on the right.
  const area = {
    x: MARGIN.left + 76,
    y: MARGIN.top + 46,
    w: SHEET.w - MARGIN.left - MARGIN.right - 76 - 232,
    h: SHEET.h - MARGIN.top - MARGIN.bottom - 46 - 96,
  }
  const p = fitProjection(scene, area)
  const anns = scene.annotations ?? []
  const shown = anns.filter((a) => meta.shows.includes(a.kind))

  // On the MEP and demolition sheets the architecture drops back to a ghost so the overlay
  // reads first — the same convention a consultant's drawing uses.
  const ghost = kind !== 'floor' && kind !== 'furniture'

  const overlay =
    kind === 'demolition' ? demolitionOverlay(scene, p)
    : kind === 'furniture' ? furnitureOverlay(scene, p)
    : shown.map((a) => {
        const [x, y] = p.project(a.position)
        return annotationSymbol(a.kind, x, y)
      }).join('\n')

  const legendX = SHEET.w - MARGIN.right - 196

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${SHEET.w}" height="${SHEET.h}" viewBox="0 0 ${SHEET.w} ${SHEET.h}">
  <defs>
    <pattern id="demoHatch" width="7" height="7" patternTransform="rotate(45)" patternUnits="userSpaceOnUse">
      <line x1="0" y1="0" x2="0" y2="7" stroke="${DEMO_RED}" stroke-width="1.6" stroke-opacity="0.5"/>
    </pattern>
  </defs>
  <rect width="${SHEET.w}" height="${SHEET.h}" fill="#FFFFFF"/>
  <rect x="${MARGIN.left}" y="${MARGIN.top}" width="${SHEET.w - MARGIN.left - MARGIN.right}" height="${SHEET.h - MARGIN.top - MARGIN.bottom}" fill="none" stroke="${INK}" stroke-width="1.2"/>

  <text x="${MARGIN.left + 16}" y="${MARGIN.top + 30}" font-family="IBM Plex Sans, sans-serif" font-size="15" font-weight="500" fill="${INK}">${esc(meta.title)}</text>
  <text x="${MARGIN.left + 16}" y="${MARGIN.top + 45}" font-family="IBM Plex Mono, monospace" font-size="9" fill="${MUTE}">${esc(scene.name)} · ${meta.number}</text>

  ${basePlan(scene, p, { ghost })}
  ${roomLabels(scene, p, { ghost })}
  ${dimensions(p)}
  ${overlay}
  ${northArrow(SHEET.w - MARGIN.right - 254, MARGIN.top + 52)}
  ${legend(
    meta.shows.filter((k) => shown.some((a) => a.kind === k)),
    quantityByKind(scene, shown),
    legendX,
    MARGIN.top + 90,
    kind === 'demolition' ? 'Load-bearing status to be confirmed by a licensed structural engineer.' : undefined,
  )}
  ${titleBlock(scene, meta, index, total)}
</svg>`
}

/** The full set, in issue order. Sheets whose annotation kinds are all absent are skipped —
 *  an unfurnished, unannotated flat should not emit six near-empty drawings. */
export function renderSet(scene: Scene): { meta: SheetMeta; svg: string }[] {
  const anns = scene.annotations ?? []
  const wanted = SHEET_ORDER.filter((k) => {
    const meta = SHEETS[k]
    if (k === 'floor') return true
    if (k === 'furniture') return scene.items.length > 0
    return anns.some((a) => meta.shows.includes(a.kind))
  })
  return wanted.map((k, i) => ({ meta: SHEETS[k], svg: renderSheet(scene, k, i + 1, wanted.length) }))
}
