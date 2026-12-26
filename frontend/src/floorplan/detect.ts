/**
 * Turn the lines of a CAD floor plan into walls, rooms, doors and windows.
 *
 * Deterministic geometry, no model. A drawn wall is two parallel lines, so:
 *   1. take the lines on the wall layers and pair the faces into wall centrelines;
 *   2. close the gaps between wall ends that a door, a window or a passage leaves;
 *   3. what the closed centrelines enclose is the rooms;
 *   4. the text inside each room names it.
 * Whatever is inferred rather than read (a gap with no door drawn in it, a room with no label)
 * is marked `guessed`, so the review screen can ask about exactly those.
 */
import type { Vec2 } from '../scene/types'
import type { CadArc, CadDrawing, CadSeg } from './cad-read'
import { boundsOf, dist, insidePolygon, pointToSegment, polygonArea, signedArea, type Plan, type PlanOpening, type PlanRoom, type PlanWall } from './plan'
import { categoryOf, looksLikeName, tidyName } from './room-names'

export interface DetectOptions {
  /** Layers whose lines are walls. Left out, they are worked out from names, then geometry. */
  wallLayers?: string[]
  /** Metres in one drawing unit. Left out, it is worked out from the file and checked. */
  metresPerUnit?: number
}

export interface DetectedPlan extends Plan {
  /** Doors read from the drawing plus rooms whose label we understood: how plan-like this is. */
  score: number
}

export interface Detection {
  /** A file often holds several floors or options side by side. Best first. */
  plans: DetectedPlan[]
  wallLayers: string[]
  /** Every layer with straight lines on it, longest total first. */
  layers: string[]
  metresPerUnit: number
}

const MIN_WALL = 0.05
const MAX_WALL = 0.55
/** How far a wall's drawn end can sit from the centreline it meets. */
const JOIN = 0.36
/** The widest gap taken as a passage when nothing is drawn in it. */
const MAX_BARE_GAP = 1.4
/** The widest gap a drawn door or window can close. */
const MAX_OPENING = 6
const MIN_ROOM = 0.9

// ── Layers and units ─────────────────────────────────────────────────────────────────────

const WALLISH = /wall|\bwal\b|\bmur|muro|wand|pared|parede|brick|masonry|column|\bcol\b|حائط|حوائط|جدار|جدران|مباني|اعمد|أعمد|عمود/i
const NOT_WALL = /hatch|patt|fill|dim|text|anno|tag|iden|note|furn|elev|sect|detl|finish|paint|tile|curtain|grid|beam|above/i
const DOORISH = /door|\bdr\b|باب|أبواب|ابواب|tür|porte|puerta/i
const WINDOWISH = /wind|glaz|\bwin\b|\bwd\b|شباك|شبابيك|نافذ|fenster|fenetre|ventana/i

const spaced = (s: string) => s.replace(/[_\-.|$/]+/g, ' ')
const isWallName = (l: string) => WALLISH.test(spaced(l)) && !NOT_WALL.test(spaced(l))

const UNIT_METRES: Record<number, number> = { 1: 0.0254, 2: 0.3048, 4: 0.001, 5: 0.01, 6: 1, 10: 0.9144, 14: 0.1 }

/** The file's own unit is often wrong or missing, so it has to survive a check: doors are about
 *  0.9 m wide, and an apartment or a floor of a building is metres across, not kilometres. */
function findUnit(d: CadDrawing, walls: CadSeg[]): number {
  const stated = UNIT_METRES[d.units]
  const order = [...(stated ? [stated] : []), 0.001, 0.01, 1, 0.0254, 0.3048]
  const radii = d.arcs
    .filter((a) => isDoorSwing(a) && (DOORISH.test(spaced(a.layer)) || DOORISH.test(spaced(a.block ?? ''))))
    .map((a) => a.r).sort((a, b) => a - b)
  if (radii.length) {
    const r = radii[Math.floor(radii.length / 2)]
    const fit = order.find((u) => r * u > 0.55 && r * u < 1.3)
    if (fit) return fit
  }
  const [x0, y0, x1, y1] = boundsOf(walls.flatMap((s) => [s.a, s.b]))
  const span = Math.max(x1 - x0, y1 - y0)
  return order.find((u) => span * u > 4 && span * u < 150) ?? stated ?? 0.001
}

const isDoorSwing = (a: CadArc) => a.sweep > 0.9 && a.sweep < 2.2

// ── Lines ────────────────────────────────────────────────────────────────────────────────

type Span = [number, number]
/** Lines sharing a direction: a point is offset `o` across it and `t` along it. */
interface Line1D { o: number; spans: Span[] }
interface Direction { angle: number; u: Vec2; n: Vec2 }

const dot = (a: Vec2, b: Vec2) => a[0] * b[0] + a[1] * b[1]
const at = (dir: Direction, o: number, t: number): Vec2 => [dir.u[0] * t + dir.n[0] * o, dir.u[1] * t + dir.n[1] * o]
const direction = (angle: number): Direction => ({ angle, u: [Math.cos(angle), Math.sin(angle)], n: [-Math.sin(angle), Math.cos(angle)] })
const halfTurn = (a: number) => ((a % Math.PI) + Math.PI) % Math.PI
const angleGap = (a: number, b: number) => { const d = Math.abs(halfTurn(a) - halfTurn(b)); return Math.min(d, Math.PI - d) }

function mergeSpans(spans: Span[], gap: number): Span[] {
  const out: Span[] = []
  for (const s of [...spans].sort((a, b) => a[0] - b[0])) {
    const last = out[out.length - 1]
    if (last && s[0] <= last[1] + gap) last[1] = Math.max(last[1], s[1])
    else out.push([s[0], s[1]])
  }
  return out
}
function overlapSpans(a: Span[], b: Span[]): Span[] {
  const out: Span[] = []
  for (const [a0, a1] of a) for (const [b0, b1] of b) {
    const lo = Math.max(a0, b0), hi = Math.min(a1, b1)
    if (hi - lo > 0.02) out.push([lo, hi])
  }
  return out
}
function subtractSpans(a: Span[], cut: Span[]): Span[] {
  let out = a
  for (const [c0, c1] of cut) out = out.flatMap(([s0, s1]): Span[] =>
    c1 <= s0 || c0 >= s1 ? [[s0, s1]] : [[s0, Math.min(c0, s1)] as Span, [Math.max(c1, s0), s1] as Span].filter(([x, y]) => y - x > 0.005))
  return out
}
const total = (spans: Span[]) => spans.reduce((s, [a, b]) => s + b - a, 0)

/** Group segments by direction (within 1°), then by line (within 4 mm). */
function groupLines(segs: { a: Vec2; b: Vec2 }[]): { dir: Direction; lines: Line1D[] }[] {
  const bins: { angle: number; weight: number; segs: { a: Vec2; b: Vec2 }[] }[] = []
  for (const s of [...segs].sort((p, q) => dist(q.a, q.b) - dist(p.a, p.b))) {
    const len = dist(s.a, s.b)
    if (len < 0.01) continue
    const angle = halfTurn(Math.atan2(s.b[1] - s.a[1], s.b[0] - s.a[0]))
    const bin = bins.find((b) => angleGap(b.angle, angle) < 0.0175)
    if (bin) { bin.weight += len; bin.segs.push(s) } else bins.push({ angle, weight: len, segs: [s] })
  }
  return bins.map((bin) => {
    const dir = direction(bin.angle)
    const flat = bin.segs.map((s) => {
      const [t0, t1] = [dot(s.a, dir.u), dot(s.b, dir.u)]
      return { o: (dot(s.a, dir.n) + dot(s.b, dir.n)) / 2, span: [Math.min(t0, t1), Math.max(t0, t1)] as Span }
    }).sort((a, b) => a.o - b.o)
    const lines: Line1D[] = []
    for (const f of flat) {
      const last = lines[lines.length - 1]
      if (last && f.o - last.o < 0.004) last.spans.push(f.span)
      else lines.push({ o: f.o, spans: [f.span] })
    }
    for (const l of lines) l.spans = mergeSpans(l.spans, 0.003)
    return { dir, lines }
  })
}

interface Body { o: number; span: Span; thickness: number }

/** Pair wall faces. Each stretch of a face belongs to one wall, and the thinnest pairing wins,
 *  so a narrow duct between two walls is not read as a wall itself. */
function pairFaces(lines: Line1D[]): { bodies: Body[]; loose: Line1D[] } {
  const free = lines.map((l) => l.spans)
  const pairs: { i: number; j: number; d: number }[] = []
  for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) {
    const d = lines[j].o - lines[i].o
    if (d > MAX_WALL) break
    if (d >= MIN_WALL) pairs.push({ i, j, d })
  }
  pairs.sort((a, b) => a.d - b.d)
  const bodies: Body[] = []
  for (const { i, j, d } of pairs) {
    // A face shorter than the wall is thick is a wall's end, not its side.
    const both = overlapSpans(free[i], free[j]).filter(([a, b]) => b - a >= Math.min(d * 0.7, 0.2))
    if (!both.length) continue
    for (const span of both) bodies.push({ o: (lines[i].o + lines[j].o) / 2, span, thickness: d })
    free[i] = subtractSpans(free[i], both)
    free[j] = subtractSpans(free[j], both)
  }
  return { bodies, loose: lines.map((l, i) => ({ o: l.o, spans: free[i] })) }
}

/** Put bodies that are one wall (a column, a change of thickness, either side of a window) on one
 *  centreline: the longest body's. */
function centrelines(bodies: Body[]): Line1D[] {
  const lines = [...bodies].sort((p, q) => (q.span[1] - q.span[0]) - (p.span[1] - p.span[0]))
    .map((b) => ({ o: b.o, spans: [[b.span[0], b.span[1]] as Span], half: b.thickness / 2 }))
  const sameWall = (a: (typeof lines)[number], b: (typeof lines)[number]) => {
    const off = Math.abs(a.o - b.o)
    // Across a wide window only a wall on nearly the same line is the same wall; close by, a
    // column or a thicker stretch may sit further to one side.
    const reach = off < 0.08 ? MAX_OPENING : off <= Math.min(0.16, a.half + 0.04) ? MAX_BARE_GAP : -1
    return reach > 0 && a.spans.some(([s0, s1]) => b.spans.some(([t0, t1]) => t0 < s1 + reach && t1 > s0 - reach))
  }
  // Joining two pieces can bring a third into reach, so go round until nothing moves.
  for (let again = true; again;) {
    again = false
    for (let i = 0; i < lines.length; i++) for (let j = lines.length - 1; j > i; j--) {
      if (!sameWall(lines[i], lines[j])) continue
      lines[i].spans.push(...lines[j].spans)
      lines.splice(j, 1)
      again = true
    }
  }
  return lines.map(({ o, spans }) => ({ o, spans: mergeSpans(spans, JOIN) }))
}

// ── Detection ────────────────────────────────────────────────────────────────────────────

/** One stretch of wall centreline, or one closed-up opening, on a directed line. */
interface Track { dir: Direction; o: number; spans: Span[]; gaps: Gap[] }
interface Gap {
  span: Span
  type: PlanOpening['type']
  guessed: boolean
  /** Wide, with nothing drawn in it. Kept only where the plan is open to the outside there (a
   *  garage door, a balcony); indoors it is one open-plan room, and stays one room. */
  wide?: boolean
}

export function detectPlans(drawing: CadDrawing, options: DetectOptions = {}): Detection {
  const lengths = new Map<string, number>()
  for (const s of drawing.segs) lengths.set(s.layer, (lengths.get(s.layer) ?? 0) + dist(s.a, s.b))
  const layers = [...lengths].sort((a, b) => b[1] - a[1]).map(([l]) => l)

  const shown = layers.filter((l) => !drawing.hidden.includes(l))
  const visible = shown.filter(isWallName)
  // Hidden layers are left out, unless that is where the walls are.
  const named = options.wallLayers ?? (visible.length ? visible : layers.filter(isWallName))
  const wallSegs = (chosen: string[]) => drawing.segs.filter((s) => chosen.includes(s.layer))
  const unitFor = (chosen: string[]) => options.metresPerUnit ?? findUnit(drawing, wallSegs(chosen))

  if (options.wallLayers || named.length) {
    const metresPerUnit = unitFor(named)
    const plans = detectWith(drawing, named, metresPerUnit)
    if (options.wallLayers || plans.length) return { plans, wallLayers: named, layers, metresPerUnit }
  }
  // No layer is called "wall": try the busiest few on their own and keep the most plan-like.
  let best: Detection = { plans: [], wallLayers: layers.slice(0, 1), layers, metresPerUnit: unitFor(layers.slice(0, 1)) }
  for (const l of shown.filter((x) => !NOT_WALL.test(spaced(x))).slice(0, 6)) {
    const metresPerUnit = unitFor([l])
    const plans = detectWith(drawing, [l], metresPerUnit)
    if ((plans[0]?.score ?? 0) > (best.plans[0]?.score ?? 0)) best = { plans, wallLayers: [l], layers, metresPerUnit }
  }
  return best
}

function detectWith(drawing: CadDrawing, wallLayers: string[], unit: number): DetectedPlan[] {
  const isWall = new Set(wallLayers)
  let wallSegs = drawing.segs.filter((s) => isWall.has(s.layer))
  if (!wallSegs.length) return []

  // Work in metres, near the origin (survey coordinates lose precision), with the building's main
  // axis level: the workspace places furniture against north, south, east and west walls.
  const [ox, oy] = boundsOf(wallSegs.flatMap((s) => [s.a, s.b]))
  const spin = -mainAxis(wallSegs)
  const cos = Math.cos(spin), sin = Math.sin(spin)
  const m = ([x, y]: Vec2): Vec2 => {
    const px = (x - ox) * unit, py = (y - oy) * unit
    return [px * cos - py * sin, px * sin + py * cos]
  }
  wallSegs = wallSegs.map((s) => ({ ...s, a: m(s.a), b: m(s.b) }))
  const curved = drawing.arcs.filter((a) => isWall.has(a.layer) && a.r * unit > 0.3)
    .flatMap((a) => chords({ ...a, c: m(a.c), start: m(a.start), end: m(a.end), r: a.r * unit }))
  const hidden = new Set(drawing.hidden)
  const others = drawing.segs.filter((s) => !isWall.has(s.layer) && !hidden.has(s.layer)).map((s) => ({ ...s, a: m(s.a), b: m(s.b) }))
  const swings = drawing.arcs.filter((a) => isDoorSwing(a) && !hidden.has(a.layer)).map((a) => ({ ...a, c: m(a.c), start: m(a.start), end: m(a.end), r: a.r * unit }))
    .filter((a) => a.r > 0.45 && a.r < 1.6)
  const panes = others.filter((s) => (WINDOWISH.test(spaced(s.layer)) || WINDOWISH.test(spaced(s.block ?? ''))) && dist(s.a, s.b) > 0.35)
  // A leaf drawn open stands at its hinge, beside a wall it has nothing to do with; its swing says
  // where the door is. Leaves without one (sliding, or drawn shut) are the evidence themselves.
  const hinged = (s: CadSeg) => swings.some((a) => dist(s.a, a.c) < 0.12 || dist(s.b, a.c) < 0.12)
  const leaves = others.filter((s) => (DOORISH.test(spaced(s.layer)) || DOORISH.test(spaced(s.block ?? ''))) && dist(s.a, s.b) > 0.35 && !hinged(s))

  const tracks = wallTracks([...wallSegs, ...curved])
  const spare = closeGaps(tracks, swings, panes, leaves)
  // A drafter either cuts the walls at doors or draws doors over them, and does it throughout.
  const cutsWalls = spare.length <= swings.length / 2
  const left = cutsWalls ? addFullWidthOpenings(tracks, spare, []) : spare
  addFullWidthOpenings(tracks, addOverlaidOpenings(tracks, left, panes), panes)

  const plans = traceRooms(openPlan(tracks))
  const texts = drawing.texts.map((t) => ({ ...t, p: m(t.p), height: t.height * unit }))
  return plans.map((p) => {
    nameRooms(p.rooms, texts)
    const read = p.rooms.filter((r) => !r.guessed).length
    const score = read * 3 + p.openings.filter((o) => !o.guessed).length + Math.min(p.rooms.length, 10) * 0.2
    return { ...toOrigin(p), score }
  }).sort((a, b) => b.score - a.score)
}

/** The direction most of the wall length runs in, folded into ±45°. */
function mainAxis(segs: { a: Vec2; b: Vec2 }[]): number {
  const bins = new Map<number, { w: number; sum: number }>()
  for (const s of segs) {
    const len = dist(s.a, s.b)
    if (!len) continue
    let a = Math.atan2(s.b[1] - s.a[1], s.b[0] - s.a[0]) % (Math.PI / 2)
    if (a > Math.PI / 4) a -= Math.PI / 2
    if (a <= -Math.PI / 4) a += Math.PI / 2
    const key = Math.round(a / 0.0175)
    const bin = bins.get(key) ?? { w: 0, sum: 0 }
    bin.w += len; bin.sum += a * len
    bins.set(key, bin)
  }
  const top = [...bins.values()].sort((a, b) => b.w - a.w)[0]
  const angle = top ? top.sum / top.w : 0
  return Math.abs(angle) < 0.002 ? 0 : angle
}

function chords(a: CadArc): CadSeg[] {
  const steps = Math.max(2, Math.ceil(a.sweep / 0.35))
  const from = Math.atan2(a.start[1] - a.c[1], a.start[0] - a.c[0])
  const to = Math.atan2(a.end[1] - a.c[1], a.end[0] - a.c[0])
  // The sweep has lost its sign; take the way round that lands on the end point.
  const ccw = Math.abs(Math.cos(from + a.sweep) - Math.cos(to)) + Math.abs(Math.sin(from + a.sweep) - Math.sin(to))
  const cw = Math.abs(Math.cos(from - a.sweep) - Math.cos(to)) + Math.abs(Math.sin(from - a.sweep) - Math.sin(to))
  const step = ((ccw <= cw ? 1 : -1) * a.sweep) / steps
  const p = (i: number): Vec2 => [a.c[0] + a.r * Math.cos(from + step * i), a.c[1] + a.r * Math.sin(from + step * i)]
  return Array.from({ length: steps }, (_, i) => ({ a: p(i), b: p(i + 1), layer: a.layer }))
}

function wallTracks(segs: { a: Vec2; b: Vec2 }[]): Track[] {
  const groups = groupLines(segs)
  const paired = groups.map((g) => ({ ...g, ...pairFaces(g.lines) }))
  const all = groups.reduce((s, g) => s + g.lines.reduce((x, l) => x + total(l.spans), 0), 0)
  const inPairs = paired.reduce((s, g) => s + g.bodies.reduce((x, b) => x + 2 * (b.span[1] - b.span[0]), 0), 0)

  // Some plans draw each wall as one line. Then the lines are the centrelines.
  if (inPairs < all * 0.4) {
    return groups.flatMap((g) => g.lines.map((l) => ({ dir: g.dir, o: l.o, spans: mergeSpans(l.spans, 0.02), gaps: [] })))
  }
  const tracks: Track[] = paired.flatMap((g) => centrelines(g.bodies).map((l) => ({ dir: g.dir, o: l.o, spans: l.spans, gaps: [] })))
  // A thin partition drawn as one line among double-line walls: keep it if both ends reach a wall.
  const near = (p: Vec2) => tracks.some((t) => t.spans.some((s) => pointToSegment(p, at(t.dir, t.o, s[0]), at(t.dir, t.o, s[1])) < JOIN))
  const thin: Track[] = []
  for (const g of paired) for (const l of g.loose) for (const span of l.spans) {
    if (span[1] - span[0] < 0.7) continue
    const [p, q] = [at(g.dir, l.o, span[0]), at(g.dir, l.o, span[1])]
    const beside = tracks.some((t) => angleGap(t.dir.angle, g.dir.angle) < 0.02 && Math.abs(dot(p, t.dir.n) - t.o) < JOIN)
    if (!beside && near(p) && near(q)) thin.push({ dir: g.dir, o: l.o, spans: [span], gaps: [] })
  }
  return [...tracks, ...thin]
}

/** Where line `t` crosses `other` (its walls and closed gaps, stretched by `reach`), along `t`. */
function crossing(t: Track, other: Track, reach: number): number | null {
  const det = t.dir.u[0] * other.dir.u[1] - t.dir.u[1] * other.dir.u[0]
  if (Math.abs(det) < 0.05) return null
  const p = at(t.dir, t.o, 0), q = at(other.dir, other.o, 0)
  const dx = q[0] - p[0], dy = q[1] - p[1]
  const along = (dx * other.dir.u[1] - dy * other.dir.u[0]) / det
  const cross = at(t.dir, t.o, along)
  const pos = dot(cross, other.dir.u)
  const hit = [...other.spans, ...other.gaps.map((g) => g.span)].some(([a, b]) => pos > a - reach && pos < b + reach)
  return hit ? along : null
}

/** Returns the door swings that fitted no gap. */
function closeGaps(tracks: Track[], swings: CadArc[], panes: CadSeg[], leaves: CadSeg[]): CadArc[] {
  // Every stretch between a wall end and the next thing it runs into could be an opening.
  const found: { t: Track; span: Span; corner: boolean; swings: number }[] = []
  for (const t of tracks) {
    t.spans.sort((a, b) => a[0] - b[0])
    const crossings = tracks.filter((o) => o !== t).map((o) => crossing(t, o, JOIN)).filter((c): c is number => c !== null)
    for (const e of t.spans.flatMap((s, i) => [{ i, side: -1, t: s[0] }, { i, side: 1, t: s[1] }])) {
      const next = e.side > 0 ? t.spans[e.i + 1]?.[0] : t.spans[e.i - 1]?.[1]
      let to = next === undefined ? Infinity : Math.abs(next - e.t)
      for (const c of crossings) { const d = (c - e.t) * e.side; if (d > JOIN && d < to) to = d }
      if (to > MAX_OPENING || to < 0.3) continue
      const span: Span = e.side > 0 ? [e.t, e.t + to] : [e.t - to, e.t]
      if (found.some((f) => f.t === t && Math.min(f.span[1], span[1]) - Math.max(f.span[0], span[0]) > 0.05)) continue
      // This end already meets a wall, so carrying on past it needs something drawn there.
      const corner = crossings.some((c) => Math.abs(c - e.t) <= JOIN)
      found.push({ t, span, corner, swings: 0 })
    }
  }
  // A door swing belongs to the one gap it fits best: an open leaf also lies along other walls.
  const spare: CadArc[] = []
  for (const a of swings) {
    const best = found.map((f) => ({ f, cost: swingCost(f.t, f.span, a) })).sort((p, q) => p.cost - q.cost)[0]
    if (best && best.cost < (best.f.corner ? 0.5 : 0.9)) best.f.swings++
    else spare.push(a)
  }
  for (const { t, span, corner, swings: doors } of found) {
    const width = span[1] - span[0]
    const type = doors ? 'door' : drawnIn(t, span, panes, 0.45) ? 'window' : drawnIn(t, span, leaves, 0.4) ? 'door' : null
    if (type) t.gaps.push({ span, type, guessed: false })
    else if (corner) continue
    else if (width <= MAX_BARE_GAP) t.gaps.push({ span, type: 'open', guessed: true })
    else t.gaps.push({ span, type: 'open', guessed: true, wide: true })
  }
  return spare
}

/** How badly a door swing fits a gap: 0 is a hinge at one end and the closed leaf along it. */
function swingCost(t: Track, [t0, t1]: Span, a: CadArc): number {
  const local = (p: Vec2): Vec2 => [dot(p, t.dir.u), Math.abs(dot(p, t.dir.n) - t.o)]
  const [hinge, across] = local(a.c)
  if (across > 0.4 || hinge < t0 - 0.35 || hinge > t1 + 0.35 || t1 - t0 > a.r * 3.2) return Infinity
  const closed = [a.start, a.end].map(local).filter(([x, y]) => y < 0.4 && x > t0 - 0.35 && x < t1 + 0.35).sort((p, q) => p[1] - q[1])[0]
  if (!closed) return Infinity
  const jamb = Math.min(Math.abs(hinge - t0), Math.abs(hinge - t1))
  // The leaf has to lie along the gap when closed, not across it.
  return across + closed[1] + Math.min(jamb, 0.5) + Math.abs(Math.abs(closed[0] - hinge) - a.r)
}

/** Does a line drawn along this gap cover at least `share` of it? */
function drawnIn(t: Track, [t0, t1]: Span, segs: CadSeg[], share: number): boolean {
  return segs.some((s) => {
    const along = lineOn(t, s, 0.35)
    return along !== null && Math.min(t1, along[1]) - Math.max(t0, along[0]) > (t1 - t0) * share
  })
}

/** The stretch of `t` a segment runs along, or null if it is not beside it. */
function lineOn(t: Track, s: { a: Vec2; b: Vec2 }, across: number): Span | null {
  const [ya, yb] = [dot(s.a, t.dir.n) - t.o, dot(s.b, t.dir.n) - t.o]
  if (Math.abs(ya) > across || Math.abs(yb) > across || Math.abs(ya - yb) > 0.1) return null
  const [xa, xb] = [dot(s.a, t.dir.u), dot(s.b, t.dir.u)]
  return [Math.min(xa, xb), Math.max(xa, xb)]
}

/** Some drafters leave the wall running through and draw the door or window on top of it. */
function addOverlaidOpenings(tracks: Track[], swings: CadArc[], panes: CadSeg[]): CadArc[] {
  const place = (t: Track, span: Span, type: 'door' | 'window') => {
    const host = t.spans.find((s) => span[0] > s[0] - 0.05 && span[1] < s[1] + 0.05)
    const clash = t.gaps.some((g) => Math.min(g.span[1], span[1]) - Math.max(g.span[0], span[0]) > 0.1)
    if (!host || clash) return false
    t.gaps.push({ span: [Math.max(span[0], host[0]), Math.min(span[1], host[1])], type, guessed: false })
    return true
  }
  const left = swings.filter((a) => ![a.start, a.end].some((p) => tracks.some((t) => {
    const along = lineOn(t, { a: a.c, b: p }, 0.25)
    return along !== null && along[1] - along[0] > a.r * 0.9 && place(t, along, 'door')
  })))
  for (const t of tracks) {
    const spans = panes.map((s) => lineOn(t, s, 0.3)).filter((s): s is Span => s !== null && s[1] - s[0] > 0.4 && s[1] - s[0] < MAX_OPENING)
    for (const span of mergeSpans(spans, 0.05)) place(t, span, 'window')
  }
  return left
}

/** A door or window that takes up the whole wall leaves no wall ends to join up. Read those from
 *  the door or window itself: the line it closes onto, run out to the walls either side. */
function addFullWidthOpenings(tracks: Track[], swings: CadArc[], panes: CadSeg[]): CadArc[] {
  const under = (p: Vec2, spansOf: (t: Track) => Span[]) => tracks.some((t) =>
    spansOf(t).some((s) => pointToSegment(p, at(t.dir, t.o, s[0]), at(t.dir, t.o, s[1])) < 0.3))
  const inGap = (p: Vec2) => under(p, (t) => t.gaps.map((g) => g.span))
  const covered = (p: Vec2) => inGap(p) || under(p, (t) => t.spans)
  const tryLine = (a: Vec2, b: Vec2, type: 'door' | 'window', slack: number): boolean => {
    let angle = halfTurn(Math.atan2(b[1] - a[1], b[0] - a[0]))
    const like = tracks.find((t) => angleGap(t.dir.angle, angle) < 0.05)
    if (like) angle = like.dir.angle
    const dir = like?.dir ?? direction(angle)
    const o = (dot(a, dir.n) + dot(b, dir.n)) / 2
    const [t0, t1] = [dot(a, dir.u), dot(b, dir.u)].sort((x, y) => x - y)
    const probe: Track = { dir, o, spans: [[t0, t1]], gaps: [] }
    let lo = -Infinity, hi = Infinity
    for (const other of tracks) {
      const c = crossing(probe, other, 0.15)
      if (c === null) continue
      if (c <= t0 + 0.2) lo = Math.max(lo, c)
      if (c >= t1 - 0.2) hi = Math.min(hi, c)
    }
    if (t0 - lo > slack || hi - t1 > slack || hi - lo < 0.5) return false
    tracks.push({ dir, o, spans: [], gaps: [{ span: [lo, hi], type, guessed: false }] })
    return true
  }
  for (const s of [...panes].sort((p, q) => dist(q.a, q.b) - dist(p.a, p.b))) {
    const mid: Vec2 = [(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2]
    if (dist(s.a, s.b) > 0.5 && !covered(mid)) tryLine(s.a, s.b, 'window', 0.6)
  }
  return swings.filter((a) => {
    // One end of the swing is the leaf shut, the other is it standing open, often against a wall.
    const ways = [a.start, a.end].map((p) => ({ p, mid: [(a.c[0] + p[0]) / 2, (a.c[1] + p[1]) / 2] as Vec2 }))
    return !ways.some((w) => inGap(w.mid)) && !ways.some((w) => !covered(w.mid) && tryLine(a.c, w.p, 'door', 0.5))
  })
}

// ── Rooms ────────────────────────────────────────────────────────────────────────────────

interface Edge { a: number; b: number; opening?: Gap }

/** Drop the wide gaps that turned out to have rooms on both sides: that is one open-plan room. */
function openPlan(tracks: Track[]): Track[] {
  if (!tracks.some((t) => t.gaps.some((g) => g.wide))) return tracks
  const indoors = new Set<Gap>()
  walkLoops(tracks, (gap, rooms) => { if (gap.wide && rooms === 2) indoors.add(gap) })
  return tracks.map((t) => ({ ...t, gaps: t.gaps.filter((g) => !indoors.has(g)) }))
}

function traceRooms(tracks: Track[]): Plan[] {
  const { pts, edges, out, loopOf, loops, rings, isRoom } = walkLoops(tracks)

  // Walls that touch belong to one building.
  const group = new Map<number, number>()
  const paint = (n: number, g: number) => {
    const stack = [n]
    while (stack.length) { const x = stack.pop()!; if (group.has(x)) continue; group.set(x, g); for (const { to } of out.get(x) ?? []) stack.push(to) }
  }
  let groups = 0
  for (const n of out.keys()) if (!group.has(n)) paint(n, groups++)

  const plans: Plan[] = []
  for (let g = 0; g < groups; g++) {
    const roomIds = loops.map((_, i) => i).filter((i) => isRoom[i] && group.get(loops[i][0]) === g)
    if (!roomIds.length) continue
    const rooms: PlanRoom[] = roomIds.map((i, n) => ({ id: `room-${n + 1}`, name: `Room ${n + 1}`, category: 'living', polygon: rings[i], guessed: true }))
    if (rooms.reduce((s, r) => s + polygonArea(r.polygon), 0) < 8) continue
    const own = [...edges.values()].filter((e) => group.get(e.a) === g)
    plans.push({ rooms, ...joinWalls(own, pts, (n, m) => { const l = loopOf.get(`${n}>${m}`)!; return isRoom[l] ? l : -1 }) })
  }
  // A loop of walls standing inside another plan's room (a duct, a column) is not a second plan.
  return plans.filter((p) => !plans.some((q) => q !== p && q.rooms.some((r) => insidePolygon(p.rooms[0].polygon[0], r.polygon) && polygonArea(r.polygon) > polygonArea(p.rooms[0].polygon))))
}

/** Lay the wall lines out as a graph and find every loop in it. `onGap` hears how many rooms
 *  (0 to 2) each opening sits between. */
function walkLoops(tracks: Track[], onGap?: (gap: Gap, rooms: number) => void) {
  const pts: Vec2[] = []
  const nodeAt = (p: Vec2): number => {
    const i = pts.findIndex((q) => Math.abs(q[0] - p[0]) < 0.03 && Math.abs(q[1] - p[1]) < 0.03)
    if (i >= 0) return i
    pts.push(p)
    return pts.length - 1
  }

  // Split every line where another crosses it, and pull its ends onto the wall they meet.
  const edges = new Map<string, Edge>()
  for (const t of tracks) {
    const cuts = tracks.filter((o) => o !== t).map((o) => crossing(t, o, JOIN)).filter((c): c is number => c !== null)
    const solid = mergeSpans([...t.spans, ...t.gaps.map((g) => g.span)], 0.03).map(([a, b]): Span => {
      const near = (e: number) => cuts.filter((c) => Math.abs(c - e) <= JOIN)
      const [na, nb] = [near(a), near(b)]
      return [na.length ? Math.min(...na) : a, nb.length ? Math.max(...nb) : b]
    })
    for (const [a, b] of solid) {
      // Every opening keeps its own jambs, so its width survives into the plan.
      const jambs = t.gaps.flatMap((g) => g.span).filter((x) => x > a + 0.03 && x < b - 0.03)
      const inner = cuts.filter((c) => c > a && c < b)
      const stops = [a, ...inner, ...jambs.filter((j) => !inner.some((c) => Math.abs(c - j) < 0.03)), b].sort((x, y) => x - y)
      for (let i = 0; i + 1 < stops.length; i++) {
        const [n, m] = [nodeAt(at(t.dir, t.o, stops[i])), nodeAt(at(t.dir, t.o, stops[i + 1]))]
        if (n === m) continue
        const mid = (stops[i] + stops[i + 1]) / 2
        const gap = t.gaps.find((g) => mid > g.span[0] && mid < g.span[1])
        const key = n < m ? `${n}-${m}` : `${m}-${n}`
        if (!edges.has(key)) edges.set(key, { a: n, b: m, opening: gap })
      }
    }
  }

  // Wall stubs shorter than a wall is thick are corners overshooting.
  const degree = () => { const d = new Map<number, number>(); for (const e of edges.values()) { d.set(e.a, (d.get(e.a) ?? 0) + 1); d.set(e.b, (d.get(e.b) ?? 0) + 1) } return d }
  for (let again = true; again;) {
    again = false
    const d = degree()
    for (const [k, e] of edges) if ((d.get(e.a) === 1 || d.get(e.b) === 1) && (e.opening || dist(pts[e.a], pts[e.b]) < 0.4)) { edges.delete(k); again = true }
  }

  // Walk each side of each wall, always taking the tightest turn: every loop is one room.
  const out = new Map<number, { to: number; edge: Edge }[]>()
  for (const e of edges.values()) {
    out.set(e.a, [...(out.get(e.a) ?? []), { to: e.b, edge: e }])
    out.set(e.b, [...(out.get(e.b) ?? []), { to: e.a, edge: e }])
  }
  const bearing = (n: number, m: number) => Math.atan2(pts[m][1] - pts[n][1], pts[m][0] - pts[n][0])
  for (const [n, list] of out) list.sort((p, q) => bearing(n, p.to) - bearing(n, q.to))
  const loopOf = new Map<string, number>()
  const loops: number[][] = []
  for (const e of edges.values()) for (const [s, f] of [[e.a, e.b], [e.b, e.a]]) {
    if (loopOf.has(`${s}>${f}`)) continue
    const ring: number[] = []
    let [n, m] = [s, f]
    while (!loopOf.has(`${n}>${m}`)) {
      loopOf.set(`${n}>${m}`, loops.length)
      ring.push(n)
      const list = out.get(m)!
      const back = list.findIndex((x) => x.to === n)
      const next = list[(back - 1 + list.length) % list.length].to
      ;[n, m] = [m, next]
    }
    loops.push(ring)
  }

  const rings = loops.map((ring) => cleanRing(ring.map((n) => pts[n])))
  const isRoom = rings.map((r) => r.length >= 3 && signedArea(r) >= MIN_ROOM && !isSliver(r))
  if (onGap) for (const e of edges.values()) {
    const sides = [loopOf.get(`${e.a}>${e.b}`)!, loopOf.get(`${e.b}>${e.a}`)!]
    if (e.opening) onGap(e.opening, sides[0] === sides[1] ? 0 : sides.filter((l) => isRoom[l]).length)
  }
  return { pts, edges, out, loopOf, loops, rings, isRoom }
}

/** Drop points that turn no corner, and spurs the walk went up and back down. */
function cleanRing(ring: Vec2[]): Vec2[] {
  let r = ring
  for (let again = true; again && r.length >= 3;) {
    again = false
    for (let i = 0; i < r.length; i++) {
      const p = r[(i + r.length - 1) % r.length], c = r[i], n = r[(i + 1) % r.length]
      const cross = (c[0] - p[0]) * (n[1] - c[1]) - (c[1] - p[1]) * (n[0] - c[0])
      if (Math.abs(cross) < 0.01 * Math.max(dist(p, n), 0.05) || dist(p, c) < 0.01) { r = r.filter((_, k) => k !== i); again = true; break }
    }
  }
  return r
}

const perimeter = (r: Vec2[]) => r.reduce((s, p, i) => s + dist(p, r[(i + 1) % r.length]), 0)
/** Ducts and the space inside a cavity wall are long and thin: nobody designs in them. */
const isSliver = (r: Vec2[]) => (2 * polygonArea(r)) / perimeter(r) < 0.28

/** Rebuild whole walls from the split-up edges: straight on, with the same room on each side. */
function joinWalls(edges: Edge[], pts: Vec2[], roomBeside: (from: number, to: number) => number): { walls: PlanWall[]; openings: PlanOpening[] } {
  const at2 = new Map<number, Edge[]>()
  for (const e of edges) { at2.set(e.a, [...(at2.get(e.a) ?? []), e]); at2.set(e.b, [...(at2.get(e.b) ?? []), e]) }
  const walls: PlanWall[] = []
  const openings: PlanOpening[] = []
  const used = new Set<Edge>()
  for (const first of edges) {
    if (used.has(first)) continue
    used.add(first)
    const chain: { from: number; to: number; e: Edge }[] = [{ from: first.a, to: first.b, e: first }]
    const extend = (forward: boolean) => {
      for (;;) {
        const tip = forward ? chain[chain.length - 1] : chain[0]
        const [n, prev] = forward ? [tip.to, tip.from] : [tip.from, tip.to]
        const here = at2.get(n)!
        const next = here.length === 2 ? here.find((x) => x !== tip.e) : undefined
        if (!next || used.has(next)) return
        const far = next.a === n ? next.b : next.a
        const a = bearingOf(pts[prev], pts[n]), b = bearingOf(pts[n], pts[far])
        if (Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) > 0.02) return
        used.add(next)
        if (forward) chain.push({ from: n, to: far, e: next })
        else chain.unshift({ from: far, to: n, e: next })
      }
    }
    extend(true)
    extend(false)
    const [s, f] = [chain[0].from, chain[chain.length - 1].to]
    const [left, right] = [roomBeside(chain[0].from, chain[0].to), roomBeside(chain[0].to, chain[0].from)]
    // Inside a room with the same room both sides, it is a free-standing stretch of wall.
    const wall: PlanWall = { id: `wall-${walls.length + 1}`, a: pts[s], b: pts[f], exterior: (left < 0) !== (right < 0) }
    walls.push(wall)
    const len = dist(wall.a, wall.b)
    // Neighbouring pieces of one opening (a wide window split at a mullion) are one opening.
    let run: { lo: number; hi: number; type: PlanOpening['type']; guessed: boolean } | null = null
    const flush = () => {
      if (run && run.hi - run.lo > 0.3) openings.push({
        id: `opening-${openings.length + 1}`, wallId: wall.id, type: run.type,
        width: Math.round((run.hi - run.lo) * 100) / 100, position: (run.lo + run.hi) / 2 / len,
      ...(run.guessed ? { guessed: true } : {}) })
      run = null
    }
    for (const c of chain) {
      const [lo, hi] = [dist(wall.a, pts[c.from]), dist(wall.a, pts[c.to])]
      if (!c.e.opening) { flush(); continue }
      const cur = run as { lo: number; hi: number; type: PlanOpening['type']; guessed: boolean } | null
      if (cur && cur.type === c.e.opening.type) cur.hi = hi
      else { flush(); run = { lo, hi, type: c.e.opening.type, guessed: c.e.opening.guessed } }
    }
    flush()
  }
  return { walls, openings }
}

const bearingOf = (p: Vec2, q: Vec2) => Math.atan2(q[1] - p[1], q[0] - p[0])

function nameRooms(rooms: PlanRoom[], texts: { p: Vec2; text: string; height: number }[]): void {
  for (const room of rooms) {
    const inside = texts.filter((t) => looksLikeName(t.text) && insidePolygon(t.p, room.polygon)).sort((a, b) => b.height - a.height)
    const known = inside.filter((t) => categoryOf(t.text))
    if (known.length) {
      // An open-plan space carries a label per use: keep them all, up to three.
      const names = [...new Set(known.map((t) => tidyName(t.text)))].slice(0, 3)
      room.name = names.join(' / ')
      const uses = known.map((t) => categoryOf(t.text)!)
      room.category = uses.includes('living') ? 'living' : uses[0]
      delete room.guessed
    } else {
      if (inside.length) room.name = tidyName(inside[0].text)
      room.category = polygonArea(room.polygon) < 5 ? 'hallway' : 'living'
    }
  }
  // Two rooms with one name cannot be told apart in chat.
  const count = new Map<string, number>()
  for (const r of rooms) {
    const n = (count.get(r.name) ?? 0) + 1
    count.set(r.name, n)
    if (n > 1) r.name = `${r.name} ${n}`
  }
}

/** Shift the plan so its south-west corner is the origin, at 1 mm. */
function toOrigin(p: Plan): Plan {
  const [x0, y0] = boundsOf(p.walls.flatMap((w) => [w.a, w.b]))
  const r = (n: number) => Math.round(n * 1000) / 1000
  const move = ([x, y]: Vec2): Vec2 => [r(x - x0), r(y - y0)]
  return {
    rooms: p.rooms.map((room) => ({ ...room, polygon: room.polygon.map(move) })),
    walls: p.walls.map((w) => ({ ...w, a: move(w.a), b: move(w.b) })),
    openings: p.openings,
  }
}
