/**
 * The scheme compiler (Phase 1 of the demo overhaul, research/demo-overhaul-plan.md).
 *
 * The Resolver's public interface moves UP a level: instead of emitting 15 place_object
 * calls and praying the ensemble composes, it emits ONE declarative spec per room
 * (`furnish_room`) or per apartment (`design_apartment`) and this module compiles it —
 * deterministic template expanders that place a whole furniture GROUP with the
 * interior-design knowledge baked in (rug under the seat fronts, coffee table offset off
 * the sofa, chairs angled toward the focal point, nothing axis-perfect).
 *
 * Discipline: same as waypoints/placement — the LLM decides INTENT (which template, which
 * assets, which wall); every coordinate here is computed. Templates execute through the
 * ordinary dispatch place_object path (passed in as `exec`), so collision, obstacles,
 * edit-memory, and undo all apply exactly as if the model had placed each piece.
 *
 * Templates are IDEMPOTENT per room: a role the room already has (a sofa, a bed) is reused
 * as the group's base instead of duplicated — which is also what makes "recompile the room
 * but keep the sofa" work for free.
 */
import type { ItemNode, Vec2, ZoneNode } from './types'
import { useScene } from './store'
import { zoneForPoint } from './collision'
import type { WaypointRegistry, SurfaceWaypoint } from './waypoints'
import { getAsset, allAssets, type Asset } from './asset-catalog'
import type { ToolCall, DispatchResult } from './mutators'
import { curatedFor } from './curated-layout'

/** Runs tool calls through the ordinary mutator dispatch (injected to avoid a cycle). */
export type Exec = (calls: ToolCall[]) => DispatchResult[]

export type TemplateName = 'seating_group' | 'bed_wall' | 'dining_set' | 'corner_accents'

export interface GroupSpec {
  template: TemplateName
  /** Wall waypoint for the group's anchor piece (sofa/bed). Omit → picked deterministically. */
  wall?: string
  /** Dining seats (4 or 6). */
  seats?: number
  /** Explicit asset picks by role, e.g. { sofa: 'sofa.white_linen', rug: 'rug.sage_wool' }. */
  assets?: Record<string, string>
}

export interface GroupOutcome {
  template: TemplateName
  placed: string[]   // asset names actually placed
  reused: string[]   // roles satisfied by items already in the room
  skipped: string[]  // roles that could not be placed (with reason)
}

// ── geometry helpers ─────────────────────────────────────────────────────────
const rad = (d: number) => (d * Math.PI) / 180
/** Facing direction of a rotation (0 = +Y north). */
const fwd = (r: number): Vec2 => [Math.sin(rad(r)), Math.cos(rad(r))]
/** The rotation's right-hand direction (along a wall for a wall-hugging piece). */
const rgt = (r: number): Vec2 => [Math.cos(rad(r)), -Math.sin(rad(r))]
const at = (p: Vec2, v: Vec2, k: number): Vec2 => [p[0] + v[0] * k, p[1] + v[1] * k]

/** Deterministic near-axis jitter (degrees) — real rooms are almost-aligned, never aligned.
 *  Cycled per piece so a re-run reproduces the same room (testable, demo-stable). */
const JITTER = [2.5, -3, 3.5, -2, 2]
let jitterIdx = 0
const nextJitter = (): number => JITTER[jitterIdx++ % JITTER.length]
/** Restart the jitter cycle. Called at the top of every room expansion (not just from
 *  tests): the counter is module-global, so without this a room's angles depend on how many
 *  pieces happened to be placed before it in the same page session — the same brief would
 *  furnish the same room differently on a second run, and a demo that is supposed to land on
 *  a curated layout would drift off it. Per-room reset makes an arrangement a function of the
 *  room alone. */
export const _resetJitter = (): void => { jitterIdx = 0 }

// ── catalog picks ────────────────────────────────────────────────────────────
/** Pick an asset for a role: the explicit key if valid, else the first catalog asset of
 *  the category whose key/name matches `hint` (e.g. 'coffee' within category 'table'),
 *  else the first of the category. Deterministic. */
function pick(category: string, explicit?: string, hint?: string): Asset | null {
  if (explicit) {
    const a = getAsset(explicit)
    if (a) return a
  }
  // Real, priced products first — the demo's claim is "everything here is buyable".
  const inCat = [...allAssets().filter((a) => a.category === category)]
    .sort((a, b) => Number(!!b.price_egp) - Number(!!a.price_egp))
  if (hint) {
    const h = inCat.find((a) => a.key.includes(hint) || a.name.toLowerCase().includes(hint))
    if (h) return h
  }
  return inCat[0] ?? null
}

// ── room / wall context ──────────────────────────────────────────────────────
interface RoomCtx {
  reg: WaypointRegistry
  regionName: string
  zone: ZoneNode
  exec: Exec
}

function zoneOf(reg: WaypointRegistry, regionName: string): ZoneNode | null {
  const r = reg.regions[regionName]
  if (!r) return null
  return useScene.getState().scene.zones.find((z) => z.id === r.zoneId) ?? null
}

const itemsInZone = (zone: ZoneNode): ItemNode[] =>
  useScene.getState().scene.items.filter((it) => zoneForPoint([zone], it.position))

const categoryOf = (assetKey: string): string => assetKey.split('.')[0] ?? assetKey

/** One canonical surface waypoint per wall bordering the region (probe: wall centre nudged
 *  inward must land inside the region bounds), longest wall first. */
export function regionWalls(reg: WaypointRegistry, regionName: string): { name: string; surf: SurfaceWaypoint; len: number }[] {
  const r = reg.regions[regionName]
  if (!r) return []
  const [min, max] = r.bounds
  const inside = (p: Vec2) =>
    p[0] >= min[0] - 0.06 && p[0] <= max[0] + 0.06 && p[1] >= min[1] - 0.06 && p[1] <= max[1] + 0.06
  const seen = new Set<string>()
  const out: { name: string; surf: SurfaceWaypoint; len: number }[] = []
  for (const [name, surf] of Object.entries(reg.surfaces)) {
    if (seen.has(surf.wallId)) continue
    if (!inside(at(surf.center, surf.normal, 0.4))) continue
    seen.add(surf.wallId)
    out.push({ name, surf, len: Math.hypot(surf.end[0] - surf.start[0], surf.end[1] - surf.start[1]) })
  }
  return out.sort((a, b) => b.len - a.len)
}

const hasWindow = (surf: SurfaceWaypoint): boolean =>
  surf.adjacentContent.some((c) => c.toLowerCase().includes('window'))

/** The wall the anchor piece (sofa/bed) backs onto: explicit if given; else prefer the wall
 *  facing a windowed wall (seating looks INTO the light), else the longest windowless wall,
 *  else simply the longest. Returns candidates in preference order so a failed placement
 *  falls through to the next wall. */
function anchorWalls(reg: WaypointRegistry, regionName: string, explicit?: string): string[] {
  if (explicit) return [explicit]
  const walls = regionWalls(reg, regionName)
  if (!walls.length) return []
  const windowed = walls.filter((w) => hasWindow(w.surf))
  const solid = walls.filter((w) => !hasWindow(w.surf))
  const ordered: typeof walls = []
  if (windowed.length && solid.length) {
    // most anti-parallel solid wall to the biggest windowed wall first
    const wn = windowed[0].surf.normal
    ordered.push(...[...solid].sort(
      (a, b) => (a.surf.normal[0] * wn[0] + a.surf.normal[1] * wn[1]) - (b.surf.normal[0] * wn[0] + b.surf.normal[1] * wn[1]),
    ))
  } else {
    ordered.push(...solid)
  }
  for (const w of [...walls]) if (!ordered.includes(w)) ordered.push(w)
  return ordered.map((w) => w.name)
}

// ── execution primitives ─────────────────────────────────────────────────────
/** Place one asset via the ordinary dispatch path. Returns the placed item or null. */
function placeOne(
  ctx: RoomCtx,
  asset: Asset,
  atSpec: Record<string, unknown>,
  orientation?: number,
): ItemNode | null {
  const before = useScene.getState().scene.items.length
  const args: Record<string, unknown> = { asset_key: asset.key, at: atSpec }
  if (orientation != null) args.orientation = ((orientation % 360) + 360) % 360
  const res = ctx.exec([{ name: 'place_object', arguments: args }])
  if (!res[0]?.ok) return null
  const items = useScene.getState().scene.items
  return items.length > before ? items[items.length - 1] : null
}

/** Free corner anchors of the room (no solid item within 0.45 m), as poses. */
function freeCorners(ctx: RoomCtx): { position: Vec2; rotation: number }[] {
  const out: { position: Vec2; rotation: number }[] = []
  const items = useScene.getState().scene.items
  for (let i = 1; i <= 4; i++) {
    const a = ctx.reg.anchors[`anchor:corner_${ctx.zone.category}_${i}`]
    if (!a) continue
    if (!zoneForPoint([ctx.zone], a.position)) continue
    const occupied = items.some(
      (it) => Math.hypot(it.position[0] - a.position[0], it.position[1] - a.position[1]) < 0.45,
    )
    if (!occupied) out.push({ position: a.position, rotation: a.rotation })
  }
  return out
}

const dist = (a: Vec2, b: Vec2): number => Math.hypot(a[0] - b[0], a[1] - b[1])

// ── templates ────────────────────────────────────────────────────────────────

/** Seating group: sofa on a wall → rug reaching under its front legs → coffee table in
 *  front → armchair(s) angled ~35° toward the sofa → side table at the arm → floor lamp by
 *  the reading chair → plant in the farthest free corner. The rug is a REQUIRED slot. */
function seatingGroup(ctx: RoomCtx, spec: GroupSpec): GroupOutcome {
  const o: GroupOutcome = { template: 'seating_group', placed: [], reused: [], skipped: [] }
  const a = spec.assets ?? {}
  const existing = itemsInZone(ctx.zone)

  // Anchor: reuse the room's sofa if it has one, else place on the chosen wall.
  let sofa: ItemNode | null = existing.find((it) => categoryOf(it.assetKey) === 'sofa') ?? null
  if (sofa) o.reused.push('sofa')
  else {
    const sofaAsset = pick('sofa', a.sofa)
    if (!sofaAsset) { o.skipped.push('sofa (no catalog asset)'); return o }
    for (const wall of anchorWalls(ctx.reg, ctx.regionName, spec.wall)) {
      sofa = placeOne(ctx, sofaAsset, { ref: wall, align: 'center' })
      if (sofa) break
    }
    if (!sofa) { o.skipped.push('sofa (no wall fits)'); return o }
    o.placed.push(sofaAsset.name)
  }

  const f = fwd(sofa.rotation)
  const r = rgt(sofa.rotation)
  const sofaFp = sofa.dimensions
  const has = (cat: string, hint?: string) =>
    existing.some((it) => categoryOf(it.assetKey) === cat && (!hint || it.assetKey.includes(hint)))

  // Rug — mandatory: centred so it tucks under the sofa's front legs and reaches past the
  // coffee table. Non-blocking (collision exempts rugs), so it lands exactly where computed.
  if (has('rug')) o.reused.push('rug')
  else {
    const rug = pick('rug', a.rug)
    if (rug) {
      const rugPos = at(sofa.position, f, sofaFp.depth / 2 + rug.dimensions.depth / 2 - 0.55)
      const it = placeOne(ctx, rug, { position: rugPos, rotation: sofa.rotation })
      if (it) o.placed.push(rug.name); else o.skipped.push('rug (no space)')
    } else o.skipped.push('rug (no catalog asset)')
  }

  // Coffee table — in FRONT of the sofa, on the rug.
  if (has('table', 'coffee') || has('table', 'cofee')) o.reused.push('coffee table')
  else {
    const ct = pick('table', a.coffee_table, 'coffee') ?? pick('table', undefined, 'cofee')
    if (ct) {
      const p = at(sofa.position, f, sofaFp.depth / 2 + 0.45 + ct.dimensions.depth / 2)
      const it = placeOne(ctx, ct, { position: p, rotation: sofa.rotation + nextJitter() })
      if (it) o.placed.push(ct.name); else o.skipped.push('coffee table (no space)')
    }
  }

  // Armchair(s) — across the coffee table, angled toward the sofa's centre. seats-2 chairs,
  // 1 by default (a 4-seat conversation), 2 for seats ≥ 5.
  const chairCount = Math.max(1, Math.min(2, (spec.seats ?? 4) - 3))
  const chairAsset = pick('chair', a.chair, 'armchair') ?? pick('chair', a.chair)
  if (chairAsset) {
    let placedChairs = existing.filter((it) => categoryOf(it.assetKey) === 'chair').length
    if (placedChairs > 0) o.reused.push('armchair')
    for (let i = 0; placedChairs < chairCount; i++) {
      const side = placedChairs % 2 === 0 ? 1 : -1
      const p = at(at(sofa.position, f, sofaFp.depth / 2 + 1.15), r, side * (sofaFp.width / 2 + 0.15))
      const it = placeOne(ctx, chairAsset, { position: p, rotation: sofa.rotation + 180 - side * 35 + nextJitter() })
      if (it) { o.placed.push(chairAsset.name); placedChairs++ } else { o.skipped.push('armchair (no space)'); break }
      if (i > 2) break
    }
  }

  // Side table at the sofa's arm.
  if (!has('table', 'side')) {
    const st = pick('table', a.side_table, 'side')
    if (st) {
      const p = at(sofa.position, r, -(sofaFp.width / 2 + st.dimensions.width / 2 + 0.16))
      const it = placeOne(ctx, st, { position: p, rotation: sofa.rotation })
      if (it) o.placed.push(st.name)
    }
  }

  // Floor lamp in the corner nearest the sofa; plant in the farthest free corner.
  const corners = freeCorners(ctx)
  if (corners.length && !has('floor_lamps') && !has('lamp')) {
    const lamp = pick('floor_lamps', a.lamp) ?? pick('lamp', a.lamp)
    if (lamp) {
      const c = [...corners].sort((x, y) => dist(x.position, sofa!.position) - dist(y.position, sofa!.position))[0]
      const it = placeOne(ctx, lamp, { position: c.position, rotation: c.rotation })
      if (it) o.placed.push(lamp.name)
    }
  }
  const corners2 = freeCorners(ctx)
  if (corners2.length && !has('plant')) {
    const plant = pick('plant', a.plant)
    if (plant) {
      const c = [...corners2].sort((x, y) => dist(y.position, sofa!.position) - dist(x.position, sofa!.position))[0]
      const it = placeOne(ctx, plant, { position: c.position, rotation: c.rotation + nextJitter() * 4 })
      if (it) o.placed.push(plant.name)
    }
  }
  return o
}

/** Bed wall: bed centred on the chosen wall, nightstands tight at BOTH sides (as fit),
 *  wardrobe on a different windowless wall. */
function bedWall(ctx: RoomCtx, spec: GroupSpec): GroupOutcome {
  const o: GroupOutcome = { template: 'bed_wall', placed: [], reused: [], skipped: [] }
  const a = spec.assets ?? {}
  const existing = itemsInZone(ctx.zone)

  let bed: ItemNode | null = existing.find((it) => categoryOf(it.assetKey) === 'bed') ?? null
  let bedWallName: string | null = null
  if (bed) o.reused.push('bed')
  else {
    const bedAsset = pick('bed', a.bed)
    if (!bedAsset) { o.skipped.push('bed (no catalog asset)'); return o }
    for (const wall of anchorWalls(ctx.reg, ctx.regionName, spec.wall)) {
      bed = placeOne(ctx, bedAsset, { ref: wall, align: 'center' })
      if (bed) { bedWallName = wall; break }
    }
    if (!bed) { o.skipped.push('bed (no wall fits)'); return o }
    o.placed.push(bedAsset.name)
  }

  const r = rgt(bed.rotation)
  const nsAsset = pick('nightstand', a.nightstand)
  if (nsAsset) {
    let nsCount = existing.filter((it) => categoryOf(it.assetKey) === 'nightstand').length
    if (nsCount > 0) o.reused.push('nightstand')
    for (const side of [1, -1]) {
      if (nsCount >= 2) break
      // 0.16 m reveal — just past the collision PAD so the nightstand stays where computed
      const p = at(bed.position, r, side * (bed.dimensions.width / 2 + nsAsset.dimensions.width / 2 + 0.16))
      const it = placeOne(ctx, nsAsset, { position: p, rotation: bed.rotation })
      if (it) { o.placed.push(nsAsset.name); nsCount++ }
    }
  }

  if (!existing.some((it) => categoryOf(it.assetKey) === 'wardrobe')) {
    const w = pick('wardrobe', a.wardrobe)
    if (w) {
      const otherWalls = anchorWalls(ctx.reg, ctx.regionName).filter((n) => n !== bedWallName)
      let it: ItemNode | null = null
      for (const wall of otherWalls) {
        it = placeOne(ctx, w, { ref: wall, align: 'left' })
        if (it) break
      }
      if (it) o.placed.push(w.name); else o.skipped.push('wardrobe (no wall fits)')
    }
  }
  return o
}

/** Dining set: table at the region centre, chairs around it facing in — seats along the
 *  long sides, spaced off the table's actual dims. */
function diningSet(ctx: RoomCtx, spec: GroupSpec): GroupOutcome {
  const o: GroupOutcome = { template: 'dining_set', placed: [], reused: [], skipped: [] }
  const a = spec.assets ?? {}
  const existing = itemsInZone(ctx.zone)

  let table: ItemNode | null = existing.find((it) => categoryOf(it.assetKey) === 'dining_table') ?? null
  if (table) o.reused.push('dining table')
  else {
    const t = pick('dining_table', a.table)
    if (!t) { o.skipped.push('dining table (no catalog asset)'); return o }
    table = placeOne(ctx, t, { ref: ctx.regionName })
    if (!table) { o.skipped.push('dining table (no space)'); return o }
    o.placed.push(t.name)
  }

  const chair = pick('dining_chair', a.chair)
  if (!chair) { o.skipped.push('dining chairs (no catalog asset)'); return o }
  const seats = spec.seats === 6 ? 6 : 4
  const f = fwd(table.rotation)
  const r = rgt(table.rotation)
  const perSide = seats / 2
  const across = table.dimensions.depth / 2 + chair.dimensions.depth / 2 + 0.1
  let placedChairs = existing.filter((it) => categoryOf(it.assetKey) === 'dining_chair').length
  if (placedChairs > 0) o.reused.push('dining chairs')
  outer: for (const side of [1, -1]) {
    for (let i = 0; i < perSide; i++) {
      if (placedChairs >= seats) break outer
      const along = (i - (perSide - 1) / 2) * Math.max(0.65, table.dimensions.width / perSide)
      const p = at(at(table.position, f, side * across), r, along)
      // chair faces the table: forward direction points back toward the table centre
      const rot = table.rotation + (side === 1 ? 180 : 0) + nextJitter()
      const it = placeOne(ctx, chair, { position: p, rotation: rot })
      if (it) { o.placed.push(chair.name); placedChairs++ }
    }
  }
  return o
}

/** Corner accents: a plant and (if a corner remains) a floor lamp — an empty corner reads
 *  unfinished. */
function cornerAccents(ctx: RoomCtx, spec: GroupSpec): GroupOutcome {
  const o: GroupOutcome = { template: 'corner_accents', placed: [], reused: [], skipped: [] }
  const a = spec.assets ?? {}
  const plant = pick('plant', a.plant)
  if (plant) {
    const c = freeCorners(ctx)
    if (c.length) {
      const it = placeOne(ctx, plant, { position: c[0].position, rotation: c[0].rotation })
      if (it) o.placed.push(plant.name)
    } else o.skipped.push('plant (no free corner)')
  }
  const lamp = pick('floor_lamps', a.lamp) ?? pick('lamp', a.lamp)
  if (lamp) {
    const c = freeCorners(ctx)
    if (c.length) {
      const it = placeOne(ctx, lamp, { position: c[0].position, rotation: c[0].rotation })
      if (it) o.placed.push(lamp.name)
    }
  }
  return o
}

const TEMPLATES: Record<TemplateName, (ctx: RoomCtx, spec: GroupSpec) => GroupOutcome> = {
  seating_group: seatingGroup,
  bed_wall: bedWall,
  dining_set: diningSet,
  corner_accents: cornerAccents,
}

// ── public entry points ──────────────────────────────────────────────────────

export interface FurnishOutcome {
  ok: boolean
  roomName: string
  groups: GroupOutcome[]
  /** One human line for the chat: "Living Room — seating group: sofa, rug, … (7 pieces)". */
  detail: string
  error?: string
}


/** Place a curated room verbatim (curated-layout.ts).
 *
 *  Idempotent the same way the templates are: a piece already standing within 30 cm of its
 *  pinned spot is reused rather than duplicated, so re-running the compile — or running it
 *  over a room the user has already been editing — does not stack furniture.
 *
 *  These go through the scene store rather than the place_object dispatch because the whole
 *  point is an exact coordinate, and place_object addresses waypoints, not coordinates. The
 *  call still happens inside the dispatch batch, so undo covers it. */
function placeCurated(zone: ZoneNode, pinned: { assetKey: string; position: Vec2; rotation: number }[]): FurnishOutcome {
  const existing = itemsInZone(zone)
  const placed: string[] = []
  const reused: string[] = []
  const skipped: string[] = []

  for (const p of pinned) {
    const asset = getAsset(p.assetKey)
    if (!asset) { skipped.push(`${p.assetKey} (not in catalog)`); continue }
    const already = existing.find(
      (it) => it.assetKey === p.assetKey && Math.hypot(it.position[0] - p.position[0], it.position[1] - p.position[1]) < 0.3,
    )
    if (already) { reused.push(asset.name); continue }
    useScene.getState().addItem({
      id: `item_${crypto.randomUUID().slice(0, 8)}`,
      type: 'item',
      assetKey: p.assetKey,
      position: [...p.position] as Vec2,
      rotation: p.rotation,
      dimensions: { ...asset.dimensions },
    })
    placed.push(asset.name)
  }

  const parts: string[] = []
  if (placed.length) parts.push(`${placed.length} piece${placed.length === 1 ? '' : 's'}: ${placed.join(', ')}`)
  if (reused.length) parts.push(`kept: ${reused.join(', ')}`)
  if (skipped.length) parts.push(`skipped: ${skipped.join(', ')}`)
  return {
    ok: placed.length > 0 || reused.length > 0,
    roomName: zone.name,
    groups: [],
    detail: `${zone.name} — ${parts.join(' · ') || 'nothing to place'}`,
  }
}

export function furnishRoom(
  reg: WaypointRegistry,
  regionName: string,
  groups: GroupSpec[],
  exec: Exec,
): FurnishOutcome {
  const zone = zoneOf(reg, regionName)
  if (!zone) {
    return { ok: false, roomName: regionName, groups: [], detail: '', error: `unknown region '${regionName}'` }
  }
  // An art-directed room is placed verbatim; the rules are for rooms nobody has composed.
  // Per-room, so an un-curated room in the same flat still compiles normally.
  const pinned = curatedFor(zone.id)
  if (pinned) return placeCurated(zone, pinned)

  // Same room + same catalog => same arrangement, whatever ran before it this session.
  _resetJitter()
  const ctx: RoomCtx = { reg, regionName, zone, exec }
  const outcomes = groups
    .filter((g) => TEMPLATES[g.template])
    .map((g) => TEMPLATES[g.template](ctx, g))
  const placed = outcomes.flatMap((g) => g.placed)
  const reused = outcomes.flatMap((g) => g.reused)
  const parts: string[] = []
  if (placed.length) parts.push(`${placed.length} piece${placed.length === 1 ? '' : 's'}: ${placed.join(', ')}`)
  if (reused.length) parts.push(`kept: ${reused.join(', ')}`)
  const skipped = outcomes.flatMap((g) => g.skipped)
  if (skipped.length) parts.push(`skipped: ${skipped.join(', ')}`)
  return {
    ok: placed.length > 0 || reused.length > 0,
    roomName: zone.name,
    groups: outcomes,
    detail: `${zone.name} — ${parts.join(' · ') || 'nothing to place'}`,
  }
}
