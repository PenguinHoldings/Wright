/**
 * Read a DWG or DXF into flat geometry: straight segments, arcs and text, with every block
 * inserted where it sits. Nothing here knows what a wall is; detect.ts does that.
 *
 * Runs in the browser (in cad.worker.ts), so a client's drawing never leaves their device.
 */
import {
  Arc, Circle, DwgReader, DxfReader, Ellipse, Insert, Line, LwPolyline, MLine, MText, Polyline, Solid, Spline, TextEntity,
  type CadDocument, type Entity,
} from '@node-projects/acad-ts'
import type { Vec2 } from '../scene/types'

export interface CadSeg { a: Vec2; b: Vec2; layer: string; block?: string }
export interface CadArc { c: Vec2; r: number; start: Vec2; end: Vec2; sweep: number; layer: string; block?: string }
export interface CadText { p: Vec2; text: string; height: number; layer: string }

export interface CadDrawing {
  segs: CadSeg[]
  arcs: CadArc[]
  texts: CadText[]
  /** AutoCAD $INSUNITS: 1 in, 2 ft, 4 mm, 5 cm, 6 m; 0 when the file does not say. */
  units: number
  /** Layers the file has switched off or frozen: old options and notes, but sometimes the walls. */
  hidden: string[]
  /** Things in the file we could not read, by kind (e.g. AutoCAD Architecture walls). */
  unread: Record<string, number>
}

export class CadReadError extends Error {}

/** Row-major 2D affine: x' = a·x + b·y + c, y' = d·x + e·y + f. */
type Mat = [number, number, number, number, number, number]
const ID: Mat = [1, 0, 0, 0, 1, 0]
const mul = (m: Mat, n: Mat): Mat => [
  m[0] * n[0] + m[1] * n[3], m[0] * n[1] + m[1] * n[4], m[0] * n[2] + m[1] * n[5] + m[2],
  m[3] * n[0] + m[4] * n[3], m[3] * n[1] + m[4] * n[4], m[3] * n[2] + m[4] * n[5] + m[5],
]
const apply = (m: Mat, x: number, y: number): Vec2 => [m[0] * x + m[1] * y + m[2], m[3] * x + m[4] * y + m[5]]

const MAX_ENTITIES = 400_000
const MAX_DEPTH = 12
const TAU = Math.PI * 2

export function readCad(bytes: Uint8Array): CadDrawing {
  // The DXF reader finds its classes by name; see keepNames in vite.config.ts.
  if (LwPolyline.name !== 'LwPolyline') throw new Error('The AutoCAD reader was built without its class names.')
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 22))
  const isDwg = /^AC1\d{3}/.test(head)
  const isDxf = head.startsWith('AutoCAD Binary DXF') || /^\s*(0|999)\s*[\r\n]/.test(head.replace(/^\u00ef\u00bb\u00bf/, ''))
  if (!isDwg && !isDxf) throw new CadReadError('This is not an AutoCAD file. Choose a .dwg or .dxf file.')
  let doc: CadDocument
  try {
    if (isDwg) {
      // The reader wants a buffer of exactly the file.
      const buf = bytes.slice().buffer
      doc = DwgReader.readFromStream(buf)
    } else {
      doc = DxfReader.readFromStream(bytes)
    }
  } catch (err) {
    throw new CadReadError(`We could not open this file. In AutoCAD, use Save As, choose “AutoCAD 2018 DXF”, and try that file. (${(err as Error).message})`)
  }
  return flatten(doc)
}

function flatten(doc: CadDocument): CadDrawing {
  const out: CadDrawing = { segs: [], arcs: [], texts: [], units: Number(doc.header?.insUnits) || 0, hidden: [], unread: {} }
  const hidden = new Set<string>()
  let seen = 0

  const visit = (e: Entity, m: Mat, layerOf: string, block: string | undefined, depth: number): void => {
    if (++seen > MAX_ENTITIES) throw new CadReadError('This drawing is too large. Save just the floor plan to its own file and try again.')
    if (e.isInvisible) return
    const own = e.layer
    // Layer 0 inside a block takes the layer the block was inserted on.
    const layer = own && !(own.name === '0' && depth > 0) ? own.name : layerOf
    if (own && (!own.isOn || (Number(own.layerFlags) & 1))) hidden.add(own.name) // 1 = frozen

    // A flat entity drawn on the back of the plane (normal -Z) is mirrored in X.
    const nz = (e as { normal?: { z: number } }).normal?.z ?? 1
    const ocs: Mat = nz < 0 && !(e instanceof Line) ? mul(m, [-1, 0, 0, 0, 1, 0]) : m

    const seg = (a: Vec2, b: Vec2) => { if (a[0] !== b[0] || a[1] !== b[1]) out.segs.push({ a, b, layer, block }) }
    const arc = (cx: number, cy: number, r: number, a0: number, sweep: number) => {
      const at = (t: number) => apply(ocs, cx + r * Math.cos(t), cy + r * Math.sin(t))
      const c = apply(ocs, cx, cy)
      const start = at(a0)
      const end = at(a0 + sweep)
      out.arcs.push({ c, r: Math.hypot(start[0] - c[0], start[1] - c[1]), start, end, sweep: Math.abs(sweep), layer, block })
    }
    const path = (pts: { x: number; y: number; bulge: number }[], closed: boolean) => {
      const n = pts.length
      for (let i = 0; i < (closed ? n : n - 1); i++) {
        const p = pts[i]
        const q = pts[(i + 1) % n]
        if (Math.abs(p.bulge) < 1e-6) { seg(apply(ocs, p.x, p.y), apply(ocs, q.x, q.y)); continue }
        const sweep = 4 * Math.atan(p.bulge)
        const chord = Math.hypot(q.x - p.x, q.y - p.y)
        if (!chord) continue
        const r = chord / (2 * Math.sin(sweep / 2)) // signed with the bulge
        const h = r * Math.cos(sweep / 2)
        const cx = (p.x + q.x) / 2 - ((q.y - p.y) / chord) * h
        const cy = (p.y + q.y) / 2 + ((q.x - p.x) / chord) * h
        arc(cx, cy, Math.abs(r), Math.atan2(p.y - cy, p.x - cx), sweep)
      }
    }
    const poly = (pts: { x: number; y: number }[]) => path(pts.map((p) => ({ x: p.x, y: p.y, bulge: 0 })), false)
    const text = (value: string, x: number, y: number, height: number) => {
      const clean = value.replace(/%%[uUoOkK]/g, '').replace(/%%[cC]/g, 'Ø').replace(/\s+/g, ' ').trim()
      if (clean) out.texts.push({ p: apply(ocs, x, y), text: clean, height: height * Math.hypot(ocs[1], ocs[4]), layer })
    }

    // Order matters: Arc extends Circle.
    if (e instanceof Line) seg(apply(m, e.startPoint.x, e.startPoint.y), apply(m, e.endPoint.x, e.endPoint.y))
    else if (e instanceof LwPolyline) path(e.vertices.map((v) => ({ x: v.location.x, y: v.location.y, bulge: v.bulge })), e.isClosed)
    else if (e instanceof Polyline) path([...e.vertices].map((v) => {
      const { location, bulge } = v as unknown as { location: { x: number; y: number }; bulge: number }
      return { x: location.x, y: location.y, bulge: bulge || 0 }
    }), e.isClosed)
    else if (e instanceof Arc) {
      let sweep = e.endAngle - e.startAngle
      while (sweep <= 0) sweep += TAU
      arc(e.center.x, e.center.y, e.radius, e.startAngle, sweep)
    } else if (e instanceof Circle) return // columns, taps, grid bubbles: nothing we read
    else if (e instanceof Ellipse || e instanceof Spline) poly(e.polygonalVertexes(24))
    else if (e instanceof Solid) {
      const [p, q, r, s] = [e.firstCorner, e.secondCorner, e.fourthCorner, e.thirdCorner] // DXF stores 3 and 4 crossed
      poly([p, q, r, s, p])
    } else if (e instanceof MLine) {
      // Each vertex carries the direction to step in, and how far, for every line of the style.
      const lines = Math.max(0, ...e.vertices.map((v) => v.segments.length))
      const closed = (Number(e.flags) & 2) !== 0
      for (let k = 0; k < lines; k++) {
        const pts = e.vertices.map((v) => {
          const d = v.segments[k]?.parameters[0] ?? 0
          return { x: v.position.x + v.miter.x * d, y: v.position.y + v.miter.y * d, bulge: 0 }
        })
        path(pts, closed)
      }
    } else if (e instanceof MText) text(e.plainText, e.insertPoint.x, e.insertPoint.y, e.height)
    else if (e instanceof TextEntity) {
      const a = Number(e.horizontalAlignment) || Number(e.verticalAlignment) ? e.alignmentPoint : e.insertPoint
      text(e.value, a.x, a.y, e.height)
    } else if (e instanceof Insert) {
      if (!e.block || depth >= MAX_DEPTH) return
      const base = e.block.blockEntity?.basePoint ?? { x: 0, y: 0 }
      const cos = Math.cos(e.rotation), sin = Math.sin(e.rotation)
      for (let row = 0; row < Math.max(1, e.rowCount); row++) for (let col = 0; col < Math.max(1, e.columnCount); col++) {
        const ox = col * e.columnSpacing, oy = row * e.rowSpacing
        const place: Mat = [
          cos * e.xScale, -sin * e.yScale, e.insertPoint.x + ox * cos - oy * sin,
          sin * e.xScale, cos * e.yScale, e.insertPoint.y + ox * sin + oy * cos,
        ]
        const next = mul(ocs, mul(place, [1, 0, -base.x, 0, 1, -base.y]))
        for (const child of e.block.entities) visit(child, next, layer, e.block.name || block, depth + 1)
      }
      for (const a of e.attributes) visit(a, m, layer, block, depth)
    } else {
      const kind = e.objectName || 'UNKNOWN'
      out.unread[kind] = (out.unread[kind] ?? 0) + 1
    }
  }
  for (const e of doc.modelSpace?.entities ?? []) visit(e, ID, '0', undefined, 0)
  out.hidden = [...hidden]
  return out
}
