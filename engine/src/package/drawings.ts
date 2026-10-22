/**
 * Trade drawings (docs/archive/REWORK.md §5.3) as data: the app draws them as A3 sheets (and prints to PDF).
 * Only what trades use: a dimensioned plan, the electrical points plan (where most disputes
 * happen), the plumbing points plan, the gypsum ceiling plan, tiling layouts for wet rooms (which
 * also make tile waste real) and the kitchen elevation for the carpenter.
 */
import { planGeometry, roomArea } from '../geometry'
import type { ResolvedDesign } from '../resolve'
import { WET_ROOMS, type Vec2 } from '../types'
import { tagsOf } from '../taste/pool'
import { POINT_LABEL, type PointKind, type ServicePoint } from './services'

export type SheetKind = 'plan' | 'electrical' | 'plumbing' | 'ceiling' | 'tiling' | 'kitchen'

export interface DimLine { from: Vec2; to: Vec2; offset: number; text: string }
export interface Label { at: Vec2; text: string; sub?: string }
export interface Sym { at: Vec2; kind: PointKind; note?: string }
export interface Rect { x: number; y: number; w: number; h: number; label?: string; fill?: 'base' | 'upper' | 'tile' | 'cove' | 'appliance' }
export interface Line { from: Vec2; to: Vec2; style: 'wall' | 'wall-ext' | 'cove' | 'grid' | 'door' | 'window' }

export interface Sheet {
  kind: SheetKind
  title: string
  /** Metres: the drawing's extent (plan sheets share the plan's bounds). */
  bounds: { x0: number; y0: number; x1: number; y1: number }
  lines: Line[]
  rects: Rect[]
  dims: DimLine[]
  labels: Label[]
  symbols: Sym[]
  legend: { kind: PointKind | string; label: string; count: number }[]
  notes: string[]
}

const STAMP = 'Schematic — positions to be confirmed on site and certified by a licensed engineer.'
const r2 = (n: number) => Math.round(n * 100) / 100

/** Walls and openings shared by every plan-based sheet. */
function base(r: ResolvedDesign): Pick<Sheet, 'bounds' | 'lines' | 'labels'> {
  const { walls, openings } = planGeometry(r.plan)
  const xs = r.plan.rooms.flatMap((x) => [x.x, x.x + x.w])
  const ys = r.plan.rooms.flatMap((x) => [x.y, x.y + x.h])
  const lines: Line[] = walls.map((w) => ({ from: w.start, to: w.end, style: w.exterior ? 'wall-ext' : 'wall' }))
  for (const o of openings) {
    const w = walls.find((x) => x.id === o.wallId)!
    const h = w.start[1] === w.end[1]
    const a: Vec2 = h ? [o.at[0] - o.width / 2, o.at[1]] : [o.at[0], o.at[1] - o.width / 2]
    const b: Vec2 = h ? [o.at[0] + o.width / 2, o.at[1]] : [o.at[0], o.at[1] + o.width / 2]
    lines.push({ from: a, to: b, style: o.type })
  }
  const labels = r.plan.rooms.map((x) => ({ at: [x.x + x.w / 2, x.y + x.h / 2] as Vec2, text: x.name, sub: `${r2(roomArea(x))} m²` }))
  return { bounds: { x0: Math.min(...xs) - 1.2, y0: Math.min(...ys) - 1.2, x1: Math.max(...xs) + 1.2, y1: Math.max(...ys) + 1.2 }, lines, labels }
}

function legendOf(points: ServicePoint[]): Sheet['legend'] {
  const counts = new Map<PointKind, number>()
  for (const p of points) counts.set(p.kind, (counts.get(p.kind) ?? 0) + 1)
  return [...counts].map(([kind, count]) => ({ kind, label: POINT_LABEL[kind], count }))
}

/** Tile size (m) from a finish name ("60×120", "30x90"); 60×60 when not stated. */
export function tileSize(name: string): [number, number] {
  const m = name.match(/(\d{2,3})\s*[×x]\s*(\d{2,3})/)
  return m ? [Number(m[1]) / 100, Number(m[2]) / 100] : [0.6, 0.6]
}

export function drawings(r: ResolvedDesign, points: ServicePoint[]): Sheet[] {
  const b = base(r)
  const sheets: Sheet[] = []

  // 1 · Dimensioned plan
  const dims: DimLine[] = []
  for (const x of r.plan.rooms) {
    dims.push({ from: [x.x, x.y], to: [x.x + x.w, x.y], offset: 0.35, text: `${x.w.toFixed(2)}` })
    dims.push({ from: [x.x, x.y], to: [x.x, x.y + x.h], offset: 0.35, text: `${x.h.toFixed(2)}` })
  }
  const { x0, y0, x1, y1 } = { x0: b.bounds.x0 + 1.2, y0: b.bounds.y0 + 1.2, x1: b.bounds.x1 - 1.2, y1: b.bounds.y1 - 1.2 }
  dims.push({ from: [x0, y0], to: [x1, y0], offset: -0.8, text: `${r2(x1 - x0).toFixed(2)} overall` })
  dims.push({ from: [x0, y0], to: [x0, y1], offset: -0.8, text: `${r2(y1 - y0).toFixed(2)} overall` })
  const { openings } = planGeometry(r.plan)
  sheets.push({
    kind: 'plan', title: 'Dimensioned plan', ...b, rects: [], dims, symbols: [],
    labels: [...b.labels, ...openings.map((o) => ({ at: o.at, text: `${o.type === 'door' ? 'D' : 'W'} ${Math.round(o.width * 100)}`, sub: o.type === 'window' ? `sill ${Math.round(o.sill * 100)}` : undefined }))],
    legend: [], notes: ['Dimensions in metres, internal faces of finished walls.', `Ceiling height ${r.plan.wallHeight} m before gypsum.`, STAMP],
  })

  // 2 · Electrical points plan
  const el = points.filter((p) => p.trade === 'electrical' || p.trade === 'ac')
  sheets.push({
    kind: 'electrical', title: 'Electrical points plan', ...b, rects: [], dims: [],
    symbols: el.filter((p) => p.kind !== 'cove').map((p) => ({ at: p.at, kind: p.kind, note: p.kind === 'ac' ? `${p.meta?.hp} HP` : p.height < 2.5 ? `${Math.round(p.height * 100)}` : undefined })),
    legend: legendOf(el),
    notes: ['Numbers beside symbols: height to centre above finished floor, cm.', 'Every circuit labelled at the distribution board; RCD on sockets and wet rooms.', STAMP],
  })

  // 3 · Plumbing points plan
  const pl = points.filter((p) => p.trade === 'plumbing' || p.kind === 'heater')
  sheets.push({
    kind: 'plumbing', title: 'Plumbing points plan', ...b, rects: [], dims: [],
    symbols: pl.map((p) => ({ at: p.at, kind: p.kind, note: p.height > 0 ? `${Math.round(p.height * 100)}` : undefined })),
    legend: legendOf(pl),
    notes: ['Supply in PPR, drainage in uPVC; falls 1:100 to floor drains.', 'Pressure-test at 10 bar for 24 h before closing walls.', STAMP],
  })

  // 4 · Gypsum ceiling plan
  const rects: Rect[] = []
  const lines: Line[] = [...b.lines]
  const labels: Label[] = []
  for (const x of r.rooms) {
    const c = x.finishes.ceiling
    if (!c) continue
    const kind = String(tagsOf(c.id).ceiling?.v ?? 'flat')
    const { room } = x
    if (kind !== 'flat' && !WET_ROOMS.includes(room.type)) {
      const i = 0.45
      const corners: Vec2[] = [[room.x + i, room.y + i], [room.x + room.w - i, room.y + i], [room.x + room.w - i, room.y + room.h - i], [room.x + i, room.y + room.h - i]]
      for (let k = 0; k < 4; k++) lines.push({ from: corners[k]!, to: corners[(k + 1) % 4]!, style: 'cove' })
    }
    labels.push({ at: [room.x + room.w / 2, room.y + room.h / 2], text: room.name, sub: `${c.name} · ${kind === 'flat' ? `${r.plan.wallHeight - 0.1} m` : `drop to ${r.plan.wallHeight - 0.25} m at edges`}` })
  }
  sheets.push({
    kind: 'ceiling', title: 'Gypsum ceiling plan', bounds: b.bounds, lines, rects, dims: [], labels,
    symbols: points.filter((p) => ['spot', 'light', 'pendant', 'ac'].includes(p.kind)).map((p) => ({ at: p.at, kind: p.kind })),
    legend: [{ kind: 'cove', label: 'Cove / shadow-gap line (450 mm from wall)', count: lines.filter((l) => l.style === 'cove').length / 4 }, ...legendOf(points.filter((p) => ['spot', 'light', 'pendant'].includes(p.kind)))],
    notes: ['Moisture-resistant board in kitchens and bathrooms.', 'Access hatches at AC indoor units and LED drivers.', STAMP],
  })

  // 5 · Tiling layouts — each wet room's floor, tiles centred on the room, cuts at the edges.
  for (const x of r.rooms.filter((y) => WET_ROOMS.includes(y.room.type))) {
    const f = x.finishes.bath_floor
    if (!f) continue
    const [tw, th] = tileSize(f.name)
    const { room } = x
    const trs: Rect[] = []
    const cols = Math.ceil(room.w / tw) + 1
    const rows = Math.ceil(room.h / th) + 1
    const ox = room.x + (room.w - cols * tw) / 2
    const oy = room.y + (room.h - rows * th) / 2
    let whole = 0
    let cut = 0
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const tx0 = Math.max(room.x, ox + i * tw)
      const tx1 = Math.min(room.x + room.w, ox + (i + 1) * tw)
      const ty0 = Math.max(room.y, oy + j * th)
      const ty1 = Math.min(room.y + room.h, oy + (j + 1) * th)
      if (tx1 - tx0 < 0.005 || ty1 - ty0 < 0.005) continue
      const full = tx1 - tx0 > tw - 0.005 && ty1 - ty0 > th - 0.005
      if (full) whole++
      else cut++
      trs.push({ x: r2(tx0), y: r2(ty0), w: r2(tx1 - tx0), h: r2(ty1 - ty0), fill: full ? 'tile' : undefined })
    }
    sheets.push({
      kind: 'tiling', title: `Tiling — ${room.name} floor`,
      bounds: { x0: room.x - 0.5, y0: room.y - 0.5, x1: room.x + room.w + 0.5, y1: room.y + room.h + 0.5 },
      lines: [], rects: trs,
      dims: [{ from: [room.x, room.y], to: [room.x + room.w, room.y], offset: 0.3, text: room.w.toFixed(2) }, { from: [room.x, room.y], to: [room.x, room.y + room.h], offset: 0.3, text: room.h.toFixed(2) }],
      labels: [{ at: [room.x + room.w / 2, room.y + room.h + 0.25], text: `${f.name} · ${Math.round(tw * 100)}×${Math.round(th * 100)} cm` }],
      symbols: points.filter((p) => p.roomId === room.id && p.kind === 'floor_drain').map((p) => ({ at: p.at, kind: p.kind })),
      legend: [{ kind: 'tile', label: 'Whole tiles', count: whole }, { kind: 'cut', label: 'Cut tiles', count: cut }],
      notes: ['Layout centred on the room so edge cuts are equal and no sliver is under a third of a tile.', `Order ${whole + cut} tiles + 10% (${Math.ceil((whole + cut) * 1.1)}), same batch number.`, 'Falls 1:100 toward the drain.'],
    })
  }

  // 6 · Kitchen elevation — each base run unfolded, with wall units, appliances and sockets.
  for (const x of r.rooms.filter((y) => y.room.type === 'kitchen')) {
    const runs = x.layout.fixtures.filter((f) => f.kind === 'kitchen_base')
    const uppers = x.layout.fixtures.filter((f) => f.kind === 'kitchen_upper')
    let offset = 0
    const rs: Rect[] = []
    const ls: Label[] = []
    const syms: Sym[] = []
    runs.forEach((f, i) => {
      rs.push({ x: offset, y: 0.1, w: f.w, h: 0.8, fill: 'base', label: `Base run ${i + 1}` })
      rs.push({ x: offset, y: 0, w: f.w, h: 0.1, label: 'Plinth' })
      rs.push({ x: offset, y: 0.9, w: f.w, h: 0.04, label: 'Counter' })
      const u = uppers.find((q) => Math.abs(q.at[0] - f.at[0]) + Math.abs(q.at[1] - f.at[1]) < 0.5 || q.rot === f.rot)
      if (u) rs.push({ x: offset, y: 1.5, w: u.w, h: 0.75, fill: 'upper', label: 'Wall units' })
      // Appliances along the first run: sink centre, dishwasher beside it; hob on the second run.
      if (i === 0) {
        rs.push({ x: offset + f.w * 0.35 - 0.3, y: 0.1, w: 0.6, h: 0.8, fill: 'appliance', label: 'Sink base' })
        rs.push({ x: offset + f.w * 0.35 + 0.3, y: 0.1, w: 0.6, h: 0.8, fill: 'appliance', label: 'Dishwasher' })
      }
      if (i === 1 || runs.length === 1) rs.push({ x: offset + f.w * 0.7 - 0.3, y: 0.1, w: 0.6, h: 0.8, fill: 'appliance', label: 'Oven + hob' })
      const sockets = Math.max(1, Math.floor(f.w / 1.2))
      for (let k = 0; k < sockets; k++) syms.push({ at: [offset + (f.w * (k + 0.5)) / sockets, 1.1], kind: 'socket_counter', note: '110' })
      ls.push({ at: [offset + f.w / 2, -0.3], text: `${f.w.toFixed(2)} m` })
      offset += f.w + 0.6
    })
    if (!runs.length) continue
    sheets.push({
      kind: 'kitchen', title: `Kitchen elevation — ${x.room.name}`,
      bounds: { x0: -0.5, y0: -0.6, x1: offset, y1: r.plan.wallHeight + 0.2 },
      lines: [{ from: [-0.2, 0], to: [offset - 0.4, 0], style: 'wall' }], rects: rs, dims: [], labels: ls, symbols: syms,
      legend: [{ kind: 'socket_counter', label: POINT_LABEL.socket_counter, count: syms.length }],
      notes: [`Fronts: ${x.finishes.kitchen_fronts?.name ?? '—'}. Counter: ${x.finishes.kitchen_counter?.name ?? '—'}. Splash: ${x.finishes.kitchen_backsplash?.name ?? '—'}.`, 'Base 90 cm to counter (10 cm plinth), wall units from 150 cm, 70 cm high.', 'Site-measure after plaster; appliance cut-outs to the chosen models.'],
    })
  }
  return sheets
}
