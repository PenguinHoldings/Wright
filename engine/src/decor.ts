/**
 * Styling (docs/archive/REWORK.md §6): the layer that makes a furnished room read as lived-in — curtains at
 * every window of the habitable rooms, cushions on sofas, a throw on beds, lamps on nightstands
 * and side tables, a vase on dining tables and consoles, plants in the living spaces. Placed from
 * the design's own furniture and openings; coloured from the taste profile (or the look).
 * Density follows taste: layered profiles get more, minimal ones less.
 */
import { DECOR_RECIPES, type DecorRecipeId } from './decor-recipes'
import { footprint, planGeometry, type Box } from './geometry'
import { LAMPS, LIBRARY, STYLING, libraryAsset } from './library'
import type { ResolvedDesign } from './resolve'
import { profilePalette } from './taste/palette'
import { vetoed } from './taste/profile'
import { colourTags } from './taste/tagger'
import { BEDROOMS, type AssetRef, type ModelSpec, type Vec2 } from './types'

export interface SceneDecor {
  id: string
  roomId: string
  kind: DecorRecipeId
  model: ModelSpec
  at: Vec2
  rot: number
  elevation: number
  /** A real scan to show instead of the recipe (engine/src/library.ts), at this size. */
  asset?: AssetRef
  dims?: { w: number; d: number; h: number }
  /** The scan's own size and whether it stretches (scene.ts assetFit): how a viewer scales it to `dims`. */
  assetBox?: { w: number; d: number; h: number }
  stretch?: boolean
  /** Sheer fabric: light comes through (curtains). */
  sheer?: boolean
  /** The item this styling belongs to (bedding on a real frame): dropped if that model fails. */
  forItem?: string
}

/** A placed piece of furniture, as the scene knows it (for anchoring decor). */
interface Anchor { id?: string; roomId: string; slot: string; at: Vec2; rot: number; dims: { w: number; d: number; h: number }; model?: { params?: Record<string, number> }; asset?: AssetRef | null }

/** A real bed frame's slats sit about this high; the bedding layer rests on them. */
const SLATS = 0.22
const MATTRESS = 0.22

const r2 = (n: number) => Math.round(n * 100) / 100
/** A bathroom layout whose id ends so has a bathtub where the other has the walk-in shower (layout/auto.ts). */
export const TUB_LAYOUT = '-tub'
/** Screen widths of the common sizes, widest first: 75, 65, 55 and 43 inches. */
const TV_WIDTHS = [1.67, 1.45, 1.23, 0.96]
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
    const t = r.design.taste
    const p = profilePalette(t)
    const warm = (t.scales.temperature?.[0] ?? 0) > 0.3
    // Never a colour the client ruled out: a vetoed accent falls back to their secondary, then stone.
    const ok = (hex: string) => !vetoed(t, colourTags(hex, 'parsed'))
    const second = ok(p.secondary) ? p.secondary : p.stone
    const accent = ok(p.accent) ? p.accent : ok(second) ? lighten(second, 0.1) : '#e8e0d2'
    return { curtain: lighten(second, 0.12), rod: p.metal, accent, second, pot: warm ? '#b8653f' : p.stone, stone: p.stone, wood: p.wood }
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
  const add = (roomId: string, kind: DecorRecipeId, m: ModelSpec, at: Vec2, rot: number, elevation: number) => {
    const d: SceneDecor = { id: `${roomId}.${kind}.${out.filter((x) => x.roomId === roomId && x.kind === kind).length + 1}`, roomId, kind, model: m, at: [r2(at[0]), r2(at[1])], rot, elevation: r2(elevation) }
    out.push(d)
    return d
  }
  // Real scans for the styling where the look has them; the recipe stays as the fallback.
  const styling = STYLING[r.look.id]
  let pick = 0
  const scan = (d: SceneDecor, ids: string[] | undefined, height?: number) => {
    const id = ids?.[pick++ % ids.length]
    const m = id ? LIBRARY[id] : undefined
    if (!id || !m) return
    const s = height ? height / m.dims.h : 1
    d.asset = libraryAsset(id)
    d.dims = { w: r2(m.dims.w * s), d: r2(m.dims.d * s), h: r2(m.dims.h * s) }
  }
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
    add(roomId, 'curtain', model('curtain', { width, height: r.plan.wallHeight - 0.08, panel: Math.min(0.55, width / 2 - 0.05), depth: 0.12 }, { fabric: r.design.rooms[roomId]?.arrangement?.soft?.curtain ?? pal.curtain, rod: pal.rod }), at, rot, 0)
  }

  // Wall mouldings: a moulding or panelling finish is drawn as tall tonal frames in bays along each
  // wall, between the doors and windows, painted the wall colour (the rule of every classic scheme).
  for (const x of r.rooms) {
    const wf = x.finishes.walls
    if (!wf || !/moulding|panell|boiserie/i.test(`${wf.name} ${wf.description}`)) continue
    const room = x.room
    const colour = lighten(r.design.rooms[room.id]?.arrangement?.paint ?? wf.material?.color ?? '#f1ece3', 0.04)
    const H = r.plan.wallHeight
    const sides = [
      { side: 'S', len: room.w, at: (t: number): Vec2 => [room.x + t, room.y + 0.075], rot: 0, on: (o: Vec2) => Math.abs(o[1] - room.y) < 0.02, t: (o: Vec2) => o[0] - room.x },
      { side: 'N', len: room.w, at: (t: number): Vec2 => [room.x + t, room.y + room.h - 0.075], rot: 180, on: (o: Vec2) => Math.abs(o[1] - room.y - room.h) < 0.02, t: (o: Vec2) => o[0] - room.x },
      { side: 'W', len: room.h, at: (t: number): Vec2 => [room.x + 0.075, room.y + t], rot: 90, on: (o: Vec2) => Math.abs(o[0] - room.x) < 0.02, t: (o: Vec2) => o[1] - room.y },
      { side: 'E', len: room.h, at: (t: number): Vec2 => [room.x + room.w - 0.075, room.y + t], rot: 270, on: (o: Vec2) => Math.abs(o[0] - room.x - room.w) < 0.02, t: (o: Vec2) => o[1] - room.y },
    ]
    for (const s of sides) {
      // Free runs of wall between openings (and 25 cm off each corner and opening).
      const cuts = openings.filter((o) => s.on(o.at) && walls.find((w) => w.id === o.wallId)?.rooms.includes(room.id))
        .map((o) => [s.t(o.at) - o.width / 2 - 0.25, s.t(o.at) + o.width / 2 + 0.25] as const).sort((a, b) => a[0] - b[0])
      let from = 0.25
      const runs: [number, number][] = []
      for (const [a, b] of cuts) { if (a - from > 0.5) runs.push([from, a]); from = Math.max(from, b) }
      if (s.len - 0.25 - from > 0.5) runs.push([from, s.len - 0.25])
      for (const [a, b] of runs) {
        const L = b - a, n = Math.max(1, Math.round(L / 1.2)), gap = 0.18, w = (L - gap * (n - 1)) / n
        for (let i = 0; i < n; i++) {
          const c = a + w / 2 + i * (w + gap)
          add(room.id, 'moulding', model('moulding', { width: w, height: H - 0.75, depth: 0.02, rail: 0.035 }, { moulding: colour }), s.at(c), s.rot, 0.3)
        }
      }
    }
  }

  const cushions = lv === 'layered' ? 4 : lv === 'normal' ? 3 : 2
  for (const a of anchors) {
    const f = facing(a.rot)
    const w = across(a.rot)
    // A real sofa (its own 3D model) comes with its own cushions; ours are flat slabs that sit badly
    // on a shape they weren't made for. Only the drawn sofas get them.
    if (a.slot === 'sofa' && !a.asset) {
      // Along the back of the seat, facing into the room.
      // Real sofas have deep backs: sit the cushions well forward of the back edge.
      const back: Vec2 = [a.at[0] - f[0] * (a.dims.d / 2 - 0.4), a.at[1] - f[1] * (a.dims.d / 2 - 0.4)]
      // The designer's own cushions when they chose them, else the palette's accent and secondary.
      const chosen = r.design.rooms[a.roomId]?.arrangement?.soft?.cushions
      const n = chosen?.length ?? cushions
      const span = n > 1 ? Math.min(a.dims.w - 0.7, 0.55 * (n - 1)) : 0
      for (let i = 0; i < n; i++) {
        const t = n > 1 ? -span / 2 + (span * i) / (n - 1) : 0
        const colour = chosen?.[i] ?? (i % 2 === 0 ? pal.accent : pal.second)
        add(a.roomId, 'cushion', model('cushion', { width: 0.45, height: 0.45, depth: 0.14 }, { fabric: colour }), [back[0] + w[0] * t, back[1] + w[1] * t], a.rot, 0.42)
      }
    }
    if (a.slot === 'bed') {
      // A throw across the foot; the bed faces away from its headboard.
      const foot: Vec2 = [a.at[0] + f[0] * (a.dims.d / 2 - 0.4), a.at[1] + f[1] * (a.dims.d / 2 - 0.4)]
      // A real frame (IKEA) comes bare: make the bed on it.
      if (a.asset) {
        const d = add(a.roomId, 'bedding', model('bedding', { width: Math.max(0.8, a.dims.w - 0.1), depth: Math.max(1.8, a.dims.d - 0.12), height: 0.7, mattress: MATTRESS, pillows: a.dims.w >= 1.4 ? 2 : 1 },
          { linen: '#efe9df', pillows: '#f4f0e8', cushions: pal.second }), [a.at[0] + f[0] * 0.05, a.at[1] + f[1] * 0.05], a.rot, SLATS)
        if (a.id) d.forItem = a.id
      }
      // On the duvet: mattress top plus the duvet (the bed recipe, or the bedding on a real frame).
      const top = a.asset ? SLATS + MATTRESS + 0.06 : (a.model?.params?.frame ?? 0.32) + 0.3
      add(a.roomId, 'throw', model('throw', { width: Math.min(2.3, a.dims.w + 0.08), depth: 0.5, height: 0.03, drape: 0.26 }, { fabric: pal.accent }), foot, a.rot, top - 0.26)
    }
    if (a.slot === 'vanity' && LIBRARY.wright_basin) {
      // A vessel basin and mixer on the vanity top (the vanity recipe has no basin of its own).
      const b = add(a.roomId, 'vase', model('vase', { width: 0.4, depth: 0.4, height: 0.3 }, { vase: '#f4f2ee', stems: '#c8c8c6' }), a.at, a.rot, a.dims.h)
      b.asset = libraryAsset('wright_basin')
      b.dims = LIBRARY.wright_basin.dims
    }
    if (a.slot === 'media_unit') {
      // The television the unit is there for: on the wall above it, as wide a screen as the unit
      // carries (43, 55, 65 or 75 inches; a 16:9 picture and a finger of case around it).
      const w = TV_WIDTHS.find((x) => x <= a.dims.w + 0.02) ?? TV_WIDTHS[TV_WIDTHS.length - 1]!
      // On the face of the wall behind the unit (walls have thickness, centred on the plan line).
      const behind = walls.map((wl) => {
        const horizontal = wl.start[1] === wl.end[1]
        const [lo, hi] = horizontal ? [Math.min(wl.start[0], wl.end[0]), Math.max(wl.start[0], wl.end[0])] : [Math.min(wl.start[1], wl.end[1]), Math.max(wl.start[1], wl.end[1])]
        const along = horizontal ? a.at[0] : a.at[1]
        // How far back from the unit's centre the wall's line is, along the way the unit faces away from.
        const gap = horizontal ? (a.at[1] - wl.start[1]) * f[1] : (a.at[0] - wl.start[0]) * f[0]
        return { id: wl.id, horizontal, gap, thickness: wl.thickness, ok: Math.abs(horizontal ? f[1] : f[0]) > 0.9 && along >= lo && along <= hi && gap > 0 && gap < a.dims.d / 2 + 0.6 }
      }).filter((x) => x.ok).sort((x, y) => x.gap - y.gap)[0]
      // A window behind the unit: the set stands on the unit instead of hanging across the glass.
      const glazed = !!behind && openings.some((o) => o.type === 'window' && o.wallId === behind.id && Math.abs((behind.horizontal ? o.at[0] - a.at[0] : o.at[1] - a.at[1])) < (o.width + w) / 2)
      const out = glazed ? 0.05 : behind ? behind.gap - behind.thickness / 2 - 0.005 : a.dims.d / 2 - 0.02
      const back: Vec2 = [a.at[0] - f[0] * out, a.at[1] - f[1] * out]
      add(a.roomId, 'tv', model('tv', { width: w, height: r2(w * 0.5625 + 0.02), depth: 0.05 }, { frame: '#141416', screen: '#07080a' }), back, a.rot, r2(a.dims.h + (glazed ? 0.05 : 0.22)))
    }
    // Automatic lamps, unless the designer chose this room's lamps themselves.
    const ownLamps = r.design.rooms[a.roomId]?.arrangement?.styling?.some((st) => st.kind === 'table_lamp')
    if ((a.slot === 'nightstand' || a.slot === 'side_table') && !ownLamps) {
      const lampDecor = add(a.roomId, 'table_lamp', model('table_lamp', { width: 0.3, depth: 0.3, height: a.slot === 'nightstand' ? 0.5 : 0.45 }, { base: pal.stone, shade: '#f3eee6' }), a.at, a.rot, a.dims.h)
      // A real IKEA lamp where the look has one; the recipe stays as the fallback.
      const lamps = LAMPS[r.look.id]
      if (lamps?.length) {
        const l = lamps[(a.slot === 'nightstand' ? 0 : 1) % lamps.length]!
        lampDecor.asset = { kind: 'ikea', id: l.id }
        lampDecor.dims = l.dims
      }
    }
    // Only on a surface at table height (a "console" can be a pair of fixed doors 2.4 m tall).
    if ((a.slot === 'dining_table' || a.slot === 'console') && a.dims.h <= 1.2) {
      scan(add(a.roomId, 'vase', model('vase', { width: 0.2, depth: 0.2, height: a.slot === 'console' ? 0.6 : 0.5 }, { vase: pal.stone, stems: '#6f7a4f' }), a.at, a.rot, a.dims.h), styling?.vases)
    }
    if (a.slot === 'coffee_table' && styling?.tabletop.length) {
      // Something on the coffee table: a bowl, a small plant or books.
      scan(add(a.roomId, 'vase', model('vase', { width: 0.2, depth: 0.2, height: 0.3 }, { vase: pal.stone, stems: '#6f7a4f' }), a.at, a.rot, a.dims.h), styling.tabletop)
    }
  }

  // Styling a designer placed by hand (the designer agent's arrangement) replaces the automatic plants.
  const styled = new Set<string>()
  for (const x of r.rooms) {
    const items = r.design.rooms[x.room.id]?.arrangement?.styling
    if (!items?.length) continue
    styled.add(x.room.id)
    for (const s of items) {
      // Styling stands on things you can reach; anything set on a pendant or picture is dropped.
      if (s.elevation > 1.2) continue
      if (s.kind === 'table_lamp') {
        // A designer's lamp is also the room's light (scene.ts turns lamps into warm light points).
        const lamp = add(x.room.id, 'table_lamp', model('table_lamp', { width: 0.3, depth: 0.3, height: s.height ?? 0.55 }, { base: pal.stone, shade: '#f3eee6' }), s.at, s.rot, s.elevation)
        const l = LAMPS[r.look.id]?.[1] ?? LAMPS[r.look.id]?.[0]
        if (l) { lamp.asset = { kind: 'ikea', id: l.id }; lamp.dims = l.dims }
        continue
      }
      // A throw over a seat is left out until there is a cloth model for it: drawn as a slab it reads
      // as a tray on the sofa (the bed's throw, across a flat duvet, is drawn above).
      if (s.kind === 'throw' && s.elevation < 0.6) continue
      if (s.kind === 'throw') {
        // Folded flat on one end of the seat, in the room's cushion colour (the bed's draped throw
        // would stand on a seat like a little table).
        const colour = r.design.rooms[x.room.id]?.arrangement?.soft?.cushions?.[1] ?? pal.accent
        add(x.room.id, 'throw', model('throw', { width: 0.6, depth: 0.4, height: 0.06, drape: 0.02 }, { fabric: colour }), s.at, s.rot, s.elevation)
        continue
      }
      if (s.kind === 'flowers') {
        // Cut stems in a vase: pale blossom over green.
        scan(add(x.room.id, 'vase', model('vase', { width: 0.22, depth: 0.22, height: s.height ?? 0.5 }, { vase: pal.stone, stems: '#e8dccb' }), s.at, s.rot, s.elevation), styling?.vases)
        continue
      }
      const plant = s.kind === 'floor_plant' || s.kind === 'table_plant'
      const h = s.height ?? (s.kind === 'floor_plant' ? 1.6 : s.kind === 'table_plant' ? 0.4 : 0.3)
      const d = add(x.room.id, plant && s.kind === 'floor_plant' ? 'plant' : 'vase', plant && s.kind === 'floor_plant'
        ? model('plant', { width: 0.6, depth: 0.6, height: Math.min(1.9, h) }, { pot: pal.pot, leaves: '#56663f' })
        : model('vase', { width: 0.2, depth: 0.2, height: Math.min(0.6, h) }, { vase: pal.stone, stems: '#6f7a4f' }), s.at, s.rot, s.elevation)
      // A tall floor plant is a tree: the olive a designer stands by the window (scripts/hero.mjs).
      const tree = s.kind === 'floor_plant' && h >= 1.7 && LIBRARY.wright_olive_tree ? ['wright_olive_tree'] : undefined
      scan(d, tree ?? (s.kind === 'floor_plant' ? styling?.floorPlants : s.kind === 'vase' ? styling?.vases : styling?.tabletop), s.kind === 'floor_plant' ? h : undefined)
    }
  }

  // Plants in the free corners of the living spaces (none in doorways or on furniture).
  const perRoom = lv === 'layered' ? 2 : 1
  for (const x of r.rooms.filter((y) => !styled.has(y.room.id) && (['reception', 'living'].includes(y.room.type) || (lv === 'layered' && BEDROOMS.includes(y.room.type))))) {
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
      scan(add(room.id, 'plant', model('plant', { width: 0.6, depth: 0.6, height: 1.4 + (placed % 2) * 0.3 }, { pot: pal.pot, leaves: '#56663f' }), c, (placed * 70) % 360, 0), styling?.floorPlants)
      placed++
    }
  }
  // Sanitaryware: a bathroom with only a vanity reads as a toy. A wall-hung WC in every wet
  // room and a walk-in shower in the bathrooms, clear of doors and the vanity.
  for (const x of r.rooms.filter((y) => y.room.type === 'bath' || y.room.type === 'guest_wc')) {
    const room = x.room
    const boxes: Box[] = anchors.filter((a) => a.roomId === room.id).map((a) => footprint(a.at, a.rot, a.dims.w + 0.3, a.dims.d + 0.5))
    const doors = openings.filter((o) => o.type === 'door' && walls.find((w) => w.id === o.wallId)?.rooms.includes(room.id))
    const free = (c: Vec2, w: number, d: number, rot: number, clear: number) => {
      const box = footprint(c, rot, w, d)
      if (box.x0 < room.x - 0.01 || box.y0 < room.y - 0.01 || box.x1 > room.x + room.w + 0.01 || box.y1 > room.y + room.h + 0.01) return false
      return !boxes.some((b) => Math.min(b.x1, box.x1) - Math.max(b.x0, box.x0) > 0 && Math.min(b.y1, box.y1) - Math.max(b.y0, box.y0) > 0) &&
        !doors.some((o) => Math.hypot(o.at[0] - c[0], o.at[1] - c[1]) < clear)
    }
    // A bathtub where the client chose one (the room's "-tub" layout) and a wall takes it; else the shower.
    let tub = false
    if (room.type === 'bath' && x.layout.id.endsWith(TUB_LAYOUT)) {
      const runs: [Vec2, Vec2, number][] = [
        [[room.x, room.y + 0.4], [room.w, 0], 0], [[room.x, room.y + room.h - 0.4], [room.w, 0], 180],
        [[room.x + 0.4, room.y], [0, room.h], 90], [[room.x + room.w - 0.4, room.y], [0, room.h], 270],
      ]
      for (const [start, run, rot] of runs) {
        const len = run[0] || run[1]
        // Into a corner first: from either end of the wall.
        for (const t of [0.87, len - 0.87]) {
          const c: Vec2 = run[0] ? [start[0] + t, start[1]] : [start[0], start[1] + t]
          if (tub || len < 1.74 || !free(c, 1.7, 0.76, rot, 1.2)) continue
          add(room.id, 'bathtub', model('bathtub', { width: 1.7, depth: 0.75, height: 0.56 }, { ceramic: '#f4f2ee', metal: pal.rod }), c, rot, 0)
          boxes.push(footprint(c, rot, 1.8, 0.9))
          tub = true
        }
        if (tub) break
      }
    }
    if (room.type === 'bath' && !tub && Math.min(room.w, room.h) >= 1.6) {
      // Corners, as (centre offset, rotation): see decor-recipes.ts showerRecipe for the frame.
      const s = 0.45
      const corners: [Vec2, number][] = [
        [[room.x + s, room.y + s], 0], [[room.x + room.w - s, room.y + s], 270],
        [[room.x + room.w - s, room.y + room.h - s], 180], [[room.x + s, room.y + room.h - s], 90],
      ]
      const pick = corners.filter(([c]) => free(c, 0.9, 0.9, 0, 1.4))
        .sort((a, b) => Math.min(...doors.map((o) => -Math.hypot(o.at[0] - a[0][0], o.at[1] - a[0][1]))) - Math.min(...doors.map((o) => -Math.hypot(o.at[0] - b[0][0], o.at[1] - b[0][1]))))[0]
      if (pick) {
        add(room.id, 'shower', model('shower', { width: 0.9, depth: 0.9, height: 2.0 }, { ceramic: '#f1eee8', glazing: '#e6eef0', metal: pal.rod }), pick[0], pick[1], 0)
        boxes.push(footprint(pick[0], 0, 1.0, 1.0))
      }
    }
    // The WC against a wall, facing into the room, the first free spot along the walls.
    const sides: [Vec2, Vec2, number][] = [
      [[room.x, room.y + 0.3], [room.w, 0], 0], [[room.x, room.y + room.h - 0.3], [room.w, 0], 180],
      [[room.x + 0.3, room.y], [0, room.h], 90], [[room.x + room.w - 0.3, room.y], [0, room.h], 270],
    ]
    let done = false
    for (const [start, run, rot] of sides) {
      const len = run[0] || run[1]
      for (let t = 0.45; t <= len - 0.45 && !done; t += 0.15) {
        const c: Vec2 = run[0] ? [start[0] + t, start[1]] : [start[0], start[1] + t]
        if (!free(c, 0.8, 0.6, rot, 1.0)) continue
        const wc = add(room.id, 'wc', model('wc', { width: 0.38, depth: 0.55, height: 1.1 }, { ceramic: '#f4f2ee', metal: pal.rod }), c, rot, 0)
        // The sculpted WC (scripts/sanitary.mjs) where it is built; the recipe is the fallback.
        if (LIBRARY.wright_wc) { wc.asset = libraryAsset('wright_wc'); wc.dims = LIBRARY.wright_wc.dims }
        done = true
      }
      if (done) break
    }
  }
  out.push(...backdrop(r))
  return out
}

/** Floors below the apartment: the view out of the windows is from the third floor. */
export const FLOOR_BELOW = 9

/**
 * The view out (docs/archive/REWORK.md §6 — "a grey void outside windows"): a Cairo compound seen from the
 * third floor — ground below and, across from every glazed facade, a photographic backplate
 * whose horizon sits at eye height (cut-out blocks and palms read as a toy). Deterministic,
 * hidden in the dollhouse view.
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
  let k = 0
  for (const side of ['S', 'N', 'W', 'E'] as const) {
    if (!glazed.has(side)) continue
    const horizontal = side === 'S' || side === 'N'
    const [lo, hi] = horizontal ? [x0 - 6, x1 + 6] : [y0 - 6, y1 + 6]
    // 30 × 20 m plates 20 m out subtend the photos' own ~74° lens; the horizon (the photo's
    // middle) at eye height, 1.5 m above the floor. Panels face the apartment.
    const off = (d: number): number => (side === 'S' ? y0 - d : side === 'N' ? y1 + d : side === 'W' ? x0 - d : x1 + d)
    const rot = { S: 0, N: 180, W: 90, E: 270 }[side]
    const n = Math.max(1, Math.ceil((hi - lo + 24) / 30))
    const start = (lo + hi) / 2 - (n * 30) / 2 + 15
    for (let i = 0; i < n; i++) {
      const t = start + i * 30
      const at: Vec2 = horizontal ? [t, off(20)] : [off(20), t]
      add('backplate', { width: 30, depth: 0.05, height: 20, plate: k % 2 }, { view: '#ffffff' }, at, rot, 1.5 - 10)
      k++
    }
  }
  return out
}

function darken(hex: string, t: number): string {
  const n = parseInt(hex.slice(1), 16)
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => Math.round(c * (1 - t)).toString(16).padStart(2, '0')).join('')}`
}
