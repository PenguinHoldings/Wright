/**
 * Compile a resolved design into a framework-free scene model. `app/viewer` turns this into a
 * Pascal scene graph; nothing here knows about Pascal or three.js.
 */
import { pieceFor } from './resolve'
import { planGeometry, type PlacedOpening, type WallSegment } from './geometry'
import { RECIPES } from './recipes'
import { styleRooms, type SceneDecor } from './decor'
import { libraryModel, standIn } from './library'
import { servicePoints } from './package/services'
import { recolour } from './taste/palette'
import type { Profile } from './taste/profile'
import type { UnitDress } from './unit/scene-types'
import type { ResolvedDesign, ResolvedRoom } from './resolve'
import { SIZED_SLOTS, WET_ROOMS, type AssetRef, type CatalogEntry, type MaterialSpec, type ModelSpec, type Slot, type SlotPlacement, type Vec2 } from './types'

export interface SceneWall extends WallSegment {
  height: number
  /** Finish on the side to the left of start→end (plan +x→ north is left), and to the right. */
  left: SurfaceRef | null
  right: SurfaceRef | null
}

export interface SurfaceRef {
  catalogId: string
  roomId: string
  material: MaterialSpec
}

export interface SceneZone {
  roomId: string
  name: string
  polygon: Vec2[]
  floor: SurfaceRef
  ceiling: SurfaceRef
  ceilingHeight: number
}

export interface SceneItem {
  /** Stable id: room + slot + index. */
  id: string
  roomId: string
  slot: Slot
  catalogId: string
  name: string
  /** The words it's named and specified by ("made to measure in cream boucle"): the viewer gives its parts that material. */
  material: string
  model: ModelSpec
  /** The product's real 3D model, when the catalog has one. */
  asset: AssetRef | null
  /** The model is an illustrative library scan, not the product itself (engine/src/library.ts). */
  illustrative?: boolean
  /** Ordered size (sized slots are fitted to the room). */
  dims: { w: number; d: number; h: number }
  at: Vec2
  rot: number
  elevation: number
  /** The real model's own size, and whether it may stretch per axis: how a viewer scales it to `dims`. */
  assetBox?: { w: number; d: number; h: number }
  stretch?: boolean
}

export interface SceneFixture {
  id: string
  roomId: string
  kind: 'kitchen_base' | 'kitchen_upper' | 'backsplash'
  at: Vec2
  rot: number
  w: number
  d: number
  h: number
  elevation: number
  fronts: SurfaceRef
  top: SurfaceRef | null
}

export interface SceneModel {
  planId: string
  lookId: string
  wallHeight: number
  walls: SceneWall[]
  openings: (PlacedOpening & { finish: SurfaceRef | null })[]
  zones: SceneZone[]
  items: SceneItem[]
  fixtures: SceneFixture[]
  cameras: { roomId: string; id: string; label: string; eye: [number, number, number]; target: [number, number, number]; fov: number }[]
  /** Styling (curtains, cushions, lamps, plants …): shown, never priced or selectable. */
  decor: SceneDecor[]
  /** Where light comes from (services layer + lamps): the viewer lights the room in view. */
  lights: SceneLight[]
  /** The unit page's room extras: ceiling, spots, AC, door leaf, skirting (unit/scene-types.ts). */
  unit?: UnitDress
}

export interface SceneLight { roomId: string; at: Vec2; height: number; kind: 'ceiling' | 'pendant' | 'lamp' }

const ref = (e: CatalogEntry, roomId: string): SurfaceRef => ({ catalogId: e.id, roomId, material: e.material! })

/** The size actually ordered for a placement, and its price factor relative to the catalog size. */
export function sizedFor(e: CatalogEntry, slot: Slot, envelope: { w: number; d: number }): { dims: { w: number; d: number; h: number }; factor: number } {
  const dims = e.dims!
  if (!SIZED_SLOTS.includes(slot)) return { dims, factor: 1 }
  // Sold in sizes: the largest that fits (either way round), at that size's own price.
  if (e.sizes?.length) {
    const fits = e.sizes.filter((s) => (s.w <= envelope.w + 0.01 && s.d <= envelope.d + 0.01) || (s.d <= envelope.w + 0.01 && s.w <= envelope.d + 0.01))
    const s = fits.at(-1) ?? e.sizes[0]!
    const w = s.w <= envelope.w + 0.01 && s.d <= envelope.d + 0.01 ? s.w : s.d
    const d = w === s.w ? s.d : s.w
    return { dims: { w, d, h: dims.h }, factor: s.price / e.price_egp }
  }
  const w = Math.min(dims.w, envelope.w)
  const d = Math.min(dims.d, envelope.d)
  let factor = 1
  if (slot === 'rug') factor = (w * d) / (dims.w * dims.d)
  else if (slot === 'wardrobe' || slot === 'vanity') factor = Math.max(0.6, w / dims.w)
  else if (slot === 'bed') factor = w < dims.w - 0.05 ? 0.88 : 1
  return { dims: { w, d, h: dims.h }, factor }
}

function modelFor(e: CatalogEntry, dims: { w: number; d: number; h: number }, taste?: Profile): ModelSpec {
  const recipe = RECIPES[e.model!.recipe as keyof typeof RECIPES]
  const params: Record<string, number> = { ...e.model!.params, width: dims.w, depth: dims.d }
  // Keep every parameter inside the recipe's declared range.
  for (const p of recipe.parameters) {
    const v = params[p.id]
    if (v !== undefined) params[p.id] = Math.min(p.max, Math.max(p.min, v))
  }
  // Taste designs: procedural pieces take the profile's palette (real products keep theirs).
  // Made-to-measure pieces keep the colours the designer specified.
  const base = taste && !e.id.startsWith('custom.') ? recolour(e, e.model!, taste) : e.model!
  return { ...base, params }
}

/** The room's wall finish; a designer's paint colour (an arrangement's paint) goes over its texture. */
function wallSurface(room: ResolvedRoom, paint?: string): SurfaceRef | null {
  const e = WET_ROOMS.includes(room.room.type) ? room.finishes.bath_walls : room.finishes.walls
  if (!e) return null
  const s = ref(e, room.room.id)
  return paint && !WET_ROOMS.includes(room.room.type) ? { ...s, material: { ...s.material, color: paint } } : s
}

export function compileScene(r: ResolvedDesign): SceneModel {
  const { plan } = r
  const byId = new Map(r.rooms.map((x) => [x.room.id, x]))
  const { walls, openings } = planGeometry(plan)

  const sceneWalls: SceneWall[] = walls.map((w) => {
    // For a wall running start→end, "left" is +90° from its direction.
    const horizontal = w.start[1] === w.end[1]
    const sideRoom = (sign: 1 | -1) => {
      const mid: Vec2 = [(w.start[0] + w.end[0]) / 2, (w.start[1] + w.end[1]) / 2]
      const probe: Vec2 = horizontal ? [mid[0], mid[1] + 0.05 * sign] : [mid[0] - 0.05 * sign, mid[1]]
      return w.rooms.map((id) => byId.get(id)!).find((x) =>
        probe[0] > x.room.x && probe[0] < x.room.x + x.room.w && probe[1] > x.room.y && probe[1] < x.room.y + x.room.h)
    }
    const leftRoom = sideRoom(1)
    const rightRoom = sideRoom(-1)
    return {
      ...w,
      height: plan.wallHeight,
      left: leftRoom ? wallSurface(leftRoom, r.design.rooms[leftRoom.room.id]?.arrangement?.paint) : null,
      right: rightRoom ? wallSurface(rightRoom, r.design.rooms[rightRoom.room.id]?.arrangement?.paint) : null,
    }
  })

  const zones: SceneZone[] = r.rooms.map((x) => {
    const { room } = x
    const floor = x.finishes.floor ?? x.finishes.bedroom_floor ?? x.finishes.bath_floor
    return {
      roomId: room.id,
      name: room.name,
      polygon: [[room.x, room.y], [room.x + room.w, room.y], [room.x + room.w, room.y + room.h], [room.x, room.y + room.h]],
      floor: ref(floor!, room.id),
      ceiling: ref(x.finishes.ceiling!, room.id),
      ceilingHeight: plan.wallHeight,
    }
  })

  const items: SceneItem[] = []
  const fixtures: SceneFixture[] = []
  const cameras: SceneModel['cameras'] = []

  for (const x of r.rooms) {
    items.push(...roomItems(r, x))
    x.layout.fixtures.forEach((f, i) => {
      const fronts = x.finishes.kitchen_fronts
      const counter = x.finishes.kitchen_counter
      if (!fronts) return
      fixtures.push({
        id: `${x.room.id}.${f.kind}.${i}`, roomId: x.room.id, kind: f.kind, at: f.at, rot: f.rot,
        w: f.w, d: f.d, h: f.h, elevation: f.elevation,
        fronts: ref(fronts, x.room.id),
        top: f.kind === 'kitchen_base' && counter ? ref(counter, x.room.id) : null,
      })
      const splash = x.finishes.kitchen_backsplash
      if (f.kind === 'kitchen_base' && splash) {
        // A thin panel on the wall behind the run, from counter to 1.5 m.
        const rad = (f.rot * Math.PI) / 180
        const back: Vec2 = [f.at[0] - Math.sin(rad) * (f.d / 2 - 0.01), f.at[1] - Math.cos(rad) * (f.d / 2 - 0.01)]
        fixtures.push({
          id: `${x.room.id}.backsplash.${i}`, roomId: x.room.id, kind: 'backsplash', at: back, rot: f.rot,
          w: f.w, d: 0.02, h: 0.6, elevation: f.h, fronts: ref(splash, x.room.id), top: null,
        })
      }
    })
    for (const c of x.layout.cameras) cameras.push({ roomId: x.room.id, ...c })
  }

  const doorRef = ref(r.doors, 'home')
  const decor = styleRooms(r, items.filter((i) => i.elevation === 0)).map((d) => (d.asset && d.dims ? { ...d, ...assetFit(d.asset, d.dims) } : d))
  return {
    planId: plan.id,
    lookId: r.look.id,
    wallHeight: plan.wallHeight,
    walls: sceneWalls,
    openings: openings.map((o) => ({ ...o, finish: o.type === 'door' ? doorRef : null })),
    zones,
    items,
    fixtures,
    cameras,
    decor,
    lights: [
      ...servicePoints(r).filter((p) => p.kind === 'light' || p.kind === 'pendant').map((p): SceneLight => ({ roomId: p.roomId, at: p.at, height: p.kind === 'pendant' ? plan.wallHeight - 0.9 : plan.wallHeight - 0.2, kind: p.kind === 'pendant' ? 'pendant' : 'ceiling' })),
      ...decor.filter((d) => d.kind === 'table_lamp').map((d): SceneLight => ({ roomId: d.roomId, at: d.at, height: d.elevation + 0.4, kind: 'lamp' })),
    ],
  }
}

/**
 * A room's furniture as scene items: every layout placement as the piece `pick` gives it (the room's
 * own picks by default), sized as ordered. A placement with no piece, or nothing to show, is left out.
 */
export function roomItems(r: ResolvedDesign, x: ResolvedRoom, pick: (p: SlotPlacement) => CatalogEntry | undefined = (p) => pieceFor(x, p)): SceneItem[] {
  const items: SceneItem[] = []
  const counts = new Map<Slot, number>()
  for (const p of x.layout.placements) {
    const e = pick(p)
    // A piece with nothing to show (no model, no asset) is skipped, never allowed to break the room.
    if (!e || (!e.model && !e.asset)) continue
    const n = counts.get(p.slot) ?? 0
    counts.set(p.slot, n + 1)
    const { dims } = sizedFor(e, p.slot, p.envelope)
    const model = modelFor(e, dims, r.design.taste)
    // A real model has no cord: hang its shade ~0.75 m below the ceiling.
    const elevation = p.slot !== 'pendant' ? p.elevation
      : e.asset || standIn(e) ? Math.max(2.0, r.plan.wallHeight - 0.75 - dims.h)
      : r.plan.wallHeight - (model.params.height ?? 0.9)
    // No real model: a look-matched library scan stands in, unless taste recoloured the piece
    // (the scan would then show the wrong colours).
    const stand = e.asset ? null : JSON.stringify(model.colors) === JSON.stringify(e.model?.colors) ? standIn(e) : null
    const asset = e.asset ?? stand
    items.push({
      id: `${x.room.id}.${p.slot}.${n}`, roomId: x.room.id, slot: p.slot, catalogId: e.id, name: e.name, material: `${e.name} ${e.description}`,
      model, asset, ...(stand ? { illustrative: true } : {}), dims, at: p.at, rot: p.rot, elevation, ...assetFit(asset, e.dims ?? dims),
    })
  }
  return items
}

/** How a viewer scales a real model to the size ordered: the model's own size (a product's catalogue size, a scan's measured size). */
export function assetFit(asset: AssetRef | null | undefined, real: { w: number; d: number; h: number }): { assetBox?: { w: number; d: number; h: number }; stretch?: boolean } {
  if (!asset) return {}
  if (asset.kind === 'library') {
    const lib = libraryModel(asset.id)
    return lib ? { assetBox: lib.dims, ...(lib.stretch ? { stretch: true } : {}) } : {}
  }
  return { assetBox: real }
}

/**
 * The scene as seen from inside one room: the whole shell (walls, openings, floors, so doorways
 * still look onto something) but only that room's furniture, fixtures, styling and lights. On a
 * phone the rest is most of the build time and none of what is on screen; it arrives when the
 * visitor moves to its room.
 */
export function focusScene(scene: SceneModel, roomId: string): SceneModel {
  const here = <T extends { roomId: string }>(xs: T[]) => xs.filter((x) => x.roomId === roomId)
  return { ...scene, items: here(scene.items), fixtures: here(scene.fixtures), decor: here(scene.decor), lights: here(scene.lights) }
}
