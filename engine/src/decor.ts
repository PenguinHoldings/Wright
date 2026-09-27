/**
 * Styling (REWORK.md §6): the layer that makes a furnished room read as lived-in — curtains at
 * every window of the habitable rooms, cushions on sofas, a throw on beds, lamps on nightstands
 * and side tables, a vase on dining tables and consoles, plants in the living spaces. Placed from
 * the design's own furniture and openings; coloured from the taste profile (or the look).
 * Density follows taste: layered profiles get more, minimal ones less.
 */
import { DECOR_RECIPES, type DecorRecipeId } from './decor-recipes'
import { footprint, planGeometry, type Box } from './geometry'
import type { ResolvedDesign } from './resolve'
import { profilePalette } from './taste/palette'
import { BEDROOMS, type ModelSpec, type Vec2 } from './types'

export interface SceneDecor {
  id: string
  roomId: string
  kind: DecorRecipeId
  model: ModelSpec
  at: Vec2
  rot: number
  elevation: number
}

/** A placed piece of furniture, as the scene knows it (for anchoring decor). */
interface Anchor { roomId: string; slot: string; at: Vec2; rot: number; dims: { w: number; d: number; h: number } }

const r2 = (n: number) => Math.round(n * 100) / 100
const HABITABLE = ['reception', 'living', 'master', 'bedroom']

type Level = 'minimal' | 'normal' | 'layered'

function level(r: ResolvedDesign): Level {
  const t = r.design.taste
  if (t) {
    const pattern = t.scales.pattern?.[0] ?? 0
    const ornament = t.scales.ornament?.[0] ?? 0
    const rattan = t.multi.textiles?.rattan ?? 0
    if (pattern > 0.25 || rattan > 0.5) return 'layered'
    if (ornament < -0.45 && pattern < 0) return 'minimal'
    return 'normal'
  }
  return r.look.id === 'boho' ? 'layered' : r.look.id === 'sand-linen' ? 'minimal' : 'normal'
}

/** Colours for styling: sheer curtains near the base, accents for cushions and throws. */
function palette(r: ResolvedDesign) {
  if (r.design.taste) {
    const p = profilePalette(r.design.taste)
    const warm = (r.design.taste.scales.temperature?.[0] ?? 0) > 0.3
    return { curtain: lighten(p.secondary, 0.12), rod: p.metal, accent: p.accent, second: p.secondary, pot: warm ? '#b8653f' : p.stone, stone: p.stone, wood: p.wood }
  }
  const role = (...names: string[]) => names.map((n) => r.look.palette.find((c) => c.role === n)?.hex).find(Boolean)
  const base = role('walls', 'textile') ?? '#ede6da'
  return {
    curtain: darken(role('textile', 'walls') ?? base, 0.07), rod: role('metal') ?? '#8a6a45', accent: role('accent', 'accent2', 'deep') ?? '#7a7a55',
    second: role('secondary', 'textile') ?? '#d9cbb4', pot: r.look.id === 'boho' ? '#b8653f' : role('stone', 'secondary') ?? '#d8c9b1',
    stone: role('stone', 'secondary') ?? '#d8c9b1', wood: role('wood', 'fibre') ?? '#c9a97e',
  }
}

function lighten(hex: string, t: number): string {
  const n = parseInt(hex.slice(1), 16)
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => Math.round(c + (255 - c) * t).toString(16).padStart(2, '0')).join('')}`
}

/** Facing direction of a heading (0 = north) and the item's width axis. */
const facing = (rot: number): Vec2 => [Math.sin((rot * Math.PI) / 180), Math.cos((rot * Math.PI) / 180)]
const across = (rot: number): Vec2 => [Math.cos((rot * Math.PI) / 180), -Math.sin((rot * Math.PI) / 180)]

function model(kind: DecorRecipeId, params: Record<string, number>, colors: Record<string, string>): ModelSpec {
  const recipe = DECOR_RECIPES[kind]
  const defaults = Object.fromEntries(recipe.parameters.map((q) => [q.id, q.default]))
  const merged: Record<string, number> = { ...defaults, ...params }
  for (const q of recipe.parameters) merged[q.id] = Math.min(q.max, Math.max(q.min, merged[q.id]!))
  return { recipe: kind, params: merged, colors }
}

export function styleRooms(r: ResolvedDesign, anchors: Anchor[]): SceneDecor[] {
  const out: SceneDecor[] = []
  const lv = level(r)
  const pal = palette(r)
  const add = (roomId: string, kind: DecorRecipeId, m: ModelSpec, at: Vec2, rot: number, elevation: number) =>
    out.push({ id: `${roomId}.${kind}.${out.filter((d) => d.roomId === roomId && d.kind === kind).length + 1}`, roomId, kind, model: m, at: [r2(at[0]), r2(at[1])], rot, elevation: r2(elevation) })
  const { walls, openings } = planGeometry(r.plan)

  // Curtains: floor to ceiling, wider than the window, hung just inside the wall.
  for (const o of openings.filter((x) => x.type === 'window')) {
    const wall = walls.find((w) => w.id === o.wallId)!
    const roomId = wall.rooms[0]!
    const room = r.plan.rooms.find((x) => x.id === roomId)!
    if (!HABITABLE.includes(room.type)) continue
    const horizontal = wall.start[1] === wall.end[1]
    const side = horizontal ? (Math.abs(o.at[1] - room.y) < 0.01 ? 'S' : 'N') : (Math.abs(o.at[0] - room.x) < 0.01 ? 'W' : 'E')
    const rot = { S: 0, N: 180, W: 90, E: 270 }[side]
    // Clear of the wall: exterior walls are 25 cm thick, centred on the plan line.
    const inset = wall.thickness / 2 + 0.08
    const at: Vec2 = side === 'S' ? [o.at[0], o.at[1] + inset] : side === 'N' ? [o.at[0], o.at[1] - inset] : side === 'W' ? [o.at[0] + inset, o.at[1]] : [o.at[0] - inset, o.at[1]]
    const wallLen = horizontal ? room.w : room.h
    const width = Math.min(o.width + 0.8, wallLen - 0.1)
    add(roomId, 'curtain', model('curtain', { width, height: r.plan.wallHeight - 0.08, panel: Math.min(0.55, width / 2 - 0.05), depth: 0.12 }, { fabric: pal.curtain, rod: pal.rod }), at, rot, 0)
  }

  const cushions = lv === 'layered' ? 4 : lv === 'normal' ? 3 : 2
  for (const a of anchors) {
    const f = facing(a.rot)
    const w = across(a.rot)
    if (a.slot === 'sofa') {
      // Along the back of the seat, facing into the room.
      // Real sofas have deep backs: sit the cushions well forward of the back edge.
      const back: Vec2 = [a.at[0] - f[0] * (a.dims.d / 2 - 0.4), a.at[1] - f[1] * (a.dims.d / 2 - 0.4)]
      const span = Math.min(a.dims.w - 0.7, 0.55 * (cushions - 1))
      for (let i = 0; i < cushions; i++) {
        const t = -span / 2 + (span * i) / (cushions - 1)
        const colour = i % 2 === 0 ? pal.accent : pal.second
        add(a.roomId, 'cushion', model('cushion', { width: 0.45, height: 0.45, depth: 0.14 }, { fabric: colour }), [back[0] + w[0] * t, back[1] + w[1] * t], a.rot, 0.42)
      }
    }
    if (a.slot === 'bed') {
      // A throw across the foot; the bed faces away from its headboard.
      const foot: Vec2 = [a.at[0] + f[0] * (a.dims.d / 2 - 0.4), a.at[1] + f[1] * (a.dims.d / 2 - 0.4)]
      add(a.roomId, 'throw', model('throw', { width: Math.min(2.1, a.dims.w + 0.1), depth: 0.5, height: 0.04 }, { fabric: pal.accent }), foot, a.rot, 0.54)
    }
    if (a.slot === 'nightstand' || a.slot === 'side_table') {
      add(a.roomId, 'table_lamp', model('table_lamp', { width: 0.3, depth: 0.3, height: a.slot === 'nightstand' ? 0.5 : 0.45 }, { base: pal.stone, shade: '#f3eee6' }), a.at, a.rot, a.dims.h)
    }
    if (a.slot === 'dining_table' || a.slot === 'console') {
      add(a.roomId, 'vase', model('vase', { width: 0.2, depth: 0.2, height: a.slot === 'console' ? 0.6 : 0.5 }, { vase: pal.stone, stems: '#6f7a4f' }), a.at, a.rot, a.dims.h)
    }
  }

  // Plants in the free corners of the living spaces (none in doorways or on furniture).
  const perRoom = lv === 'layered' ? 2 : 1
  for (const x of r.rooms.filter((y) => ['reception', 'living'].includes(y.room.type) || (lv === 'layered' && BEDROOMS.includes(y.room.type)))) {
    const room = x.room
    const boxes: Box[] = anchors.filter((a) => a.roomId === room.id).map((a) => footprint(a.at, a.rot, a.dims.w + 0.2, a.dims.d + 0.2))
    const doors = openings.filter((o) => o.type === 'door' && walls.find((w) => w.id === o.wallId)?.rooms.includes(room.id))
    const corners: Vec2[] = [[room.x + 0.4, room.y + 0.4], [room.x + room.w - 0.4, room.y + 0.4], [room.x + 0.4, room.y + room.h - 0.4], [room.x + room.w - 0.4, room.y + room.h - 0.4]]
    let placed = 0
    for (const c of corners) {
      if (placed >= (BEDROOMS.includes(room.type) ? 1 : perRoom)) break
      const box = footprint(c, 0, 0.6, 0.6)
      const blocked = boxes.some((b) => Math.min(b.x1, box.x1) - Math.max(b.x0, box.x0) > 0 && Math.min(b.y1, box.y1) - Math.max(b.y0, box.y0) > 0)
      const nearDoor = doors.some((o) => Math.hypot(o.at[0] - c[0], o.at[1] - c[1]) < 1.3)
      if (blocked || nearDoor) continue
      add(room.id, 'plant', model('plant', { width: 0.6, depth: 0.6, height: 1.4 + (placed % 2) * 0.3 }, { pot: pal.pot, leaves: '#56663f' }), c, 0, 0)
      placed++
    }
  }
  out.push(...backdrop(r))
  return out
}

/** Floors below the apartment: the view out of the windows is from the third floor. */
export const FLOOR_BELOW = 9

/**
 * The view out (REWORK.md §6 — "a grey void outside windows"): a Cairo compound seen from the
 * third floor — ground below, a row of palms, and neighbouring blocks across from every glazed
 * facade. Deterministic, a few boxes, hidden in the dollhouse view.
 */
function backdrop(r: ResolvedDesign): SceneDecor[] {
  const out: SceneDecor[] = []
  const xs = r.plan.rooms.flatMap((x) => [x.x, x.x + x.w])
  const ys = r.plan.rooms.flatMap((x) => [x.y, x.y + x.h])
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const add = (kind: DecorRecipeId, params: Record<string, number>, colors: Record<string, string>, at: Vec2, rot: number, elevation: number) =>
    out.push({ id: `outside.${kind}.${out.filter((d) => d.kind === kind).length + 1}`, roomId: 'outside', kind, model: model(kind, params, colors), at: [r2(at[0]), r2(at[1])], rot, elevation })
  // Ground: 30 m tiles around the plan.
  for (let gx = -1; gx <= 1; gx++) for (let gy = -1; gy <= 1; gy++) {
    add('ground', { width: 30, depth: 30, height: 0.2 }, { ground: '#b9b08f' }, [(x0 + x1) / 2 + gx * 30, (y0 + y1) / 2 + gy * 30], 0, -FLOOR_BELOW - 0.2)
  }
  const { walls, openings } = planGeometry(r.plan)
  const glazed = new Set(openings.filter((o) => o.type === 'window').map((o) => {
    const w = walls.find((x) => x.id === o.wallId)!
    return w.start[1] === w.end[1] ? (Math.abs(o.at[1] - y0) < 0.01 ? 'S' : 'N') : (Math.abs(o.at[0] - x0) < 0.01 ? 'W' : 'E')
  }))
  const tones = ['#e3d7c3', '#ddd0bb', '#e8dfd0', '#d8cab2']
  let k = 0
  for (const side of ['S', 'N', 'W', 'E'] as const) {
    if (!glazed.has(side)) continue
    const horizontal = side === 'S' || side === 'N'
    const [lo, hi] = horizontal ? [x0 - 6, x1 + 6] : [y0 - 6, y1 + 6]
    // Facing buildings ~22 m across the compound street, palms along it ~7 m out.
    const off = (d: number): number => (side === 'S' ? y0 - d : side === 'N' ? y1 + d : side === 'W' ? x0 - d : x1 + d)
    const rot = { S: 0, N: 180, W: 90, E: 270 }[side]
    for (let t = lo; t < hi; t += 14) {
      const height = 15 + ((k * 7) % 4) * 3
      const at: Vec2 = horizontal ? [t + 6, off(27)] : [off(27), t + 6]
      add('block', { width: 12, depth: 10, height, floors: Math.round(height / 3) }, { facade: tones[k % tones.length]!, glass: '#6f7d86' }, at, rot, -FLOOR_BELOW)
      k++
    }
    for (let t = lo + 2; t < hi; t += 7) {
      const at: Vec2 = horizontal ? [t, off(8)] : [off(8), t]
      add('palm', { width: 3.2, depth: 3.2, height: 11.5 + (k % 3) * 1.2 }, { trunk: '#7a6248', fronds: '#6f7a34' }, at, (k * 37) % 360, -FLOOR_BELOW)
      k++
    }
  }
  return out
}

function darken(hex: string, t: number): string {
  const n = parseInt(hex.slice(1), 16)
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => Math.round(c * (1 - t)).toString(16).padStart(2, '0')).join('')}`
}
