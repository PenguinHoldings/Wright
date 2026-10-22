/**
 * Auto-furnish (docs/archive/REWORK.md §4): a layout for any rectangular room, from its walls, doors and
 * windows — what a designer would do first. Pieces go against walls, facing into the room;
 * nothing blocks a door swing; tall pieces stay off windows; seating faces a focal wall; big rooms
 * split into seating and dining zones. Every layout must pass `validatePlan`.
 *
 * Envelopes are the space a piece may take (the catalog picks a product that fits), sized from the
 * room so small rooms get smaller pieces and anything that can't fit is left out honestly.
 */
import { doorSwing, footprint, insideRoom, overlapArea, planGeometry, type Box } from '../geometry'
import type { Program } from '../taste/concept-schema'
import { TUCKS, type CameraPreset, type Fixture, type LayoutVariant, type Plan, type Room, type Slot, type SlotPlacement } from '../types'

type Side = 'S' | 'N' | 'W' | 'E'
const SIDES: Side[] = ['S', 'N', 'W', 'E']
/** Heading of an item standing against a side, facing into the room. */
const FACING: Record<Side, number> = { S: 0, N: 180, W: 90, E: 270 }
const OPPOSITE: Record<Side, Side> = { S: 'N', N: 'S', W: 'E', E: 'W' }

interface Gap { lo: number; hi: number; kind: 'door' | 'window'; sill: number }

interface RoomCtx {
  room: Room
  length: Record<Side, number>
  gaps: Record<Side, Gap[]>
  keepOut: Box[]
  floor: { slot: Slot; box: Box }[]
  placements: SlotPlacement[]
  fixtures: Fixture[]
}

const r2 = (n: number) => Math.round(n * 100) / 100

function context(plan: Plan, room: Room): RoomCtx {
  const { walls, openings } = planGeometry(plan)
  const length: Record<Side, number> = { S: room.w, N: room.w, W: room.h, E: room.h }
  const gaps: Record<Side, Gap[]> = { S: [], N: [], W: [], E: [] }
  const keepOut: Box[] = []
  const rbox: Box = { x0: room.x, x1: room.x + room.w, y0: room.y, y1: room.y + room.h }
  for (const o of openings) {
    const [x, y] = o.at
    const side: Side | null =
      Math.abs(y - room.y) < 0.01 && x > room.x - 0.01 && x < room.x + room.w + 0.01 ? 'S'
        : Math.abs(y - room.y - room.h) < 0.01 && x > room.x - 0.01 && x < room.x + room.w + 0.01 ? 'N'
          : Math.abs(x - room.x) < 0.01 && y > room.y - 0.01 && y < room.y + room.h + 0.01 ? 'W'
            : Math.abs(x - room.x - room.w) < 0.01 && y > room.y - 0.01 && y < room.y + room.h + 0.01 ? 'E' : null
    if (!side) continue
    const t = side === 'S' || side === 'N' ? x - room.x : y - room.y
    gaps[side].push({ lo: t - o.width / 2, hi: t + o.width / 2, kind: o.type, sill: o.sill })
    if (o.type === 'door') {
      const wall = walls.find((w) => w.id === o.wallId)!
      // The swing inside this room, plus a clear strip in front of the door.
      for (const s of doorSwing(o, wall)) if (overlapArea(s, rbox) > 0.01) keepOut.push(s)
      const clear = 0.8
      const inward: Box = side === 'S' ? { x0: x - o.width / 2, x1: x + o.width / 2, y0: y, y1: y + clear }
        : side === 'N' ? { x0: x - o.width / 2, x1: x + o.width / 2, y0: y - clear, y1: y }
          : side === 'W' ? { x0: x, x1: x + clear, y0: y - o.width / 2, y1: y + o.width / 2 }
            : { x0: x - clear, x1: x, y0: y - o.width / 2, y1: y + o.width / 2 }
      keepOut.push(inward)
    }
  }
  return { room, length, gaps, keepOut, floor: [], placements: [], fixtures: [] }
}

/** Centre of an item of depth d standing against a side at distance t along it. */
function against(c: RoomCtx, side: Side, t: number, d: number): [number, number] {
  const { x, y, w, h } = c.room
  if (side === 'S') return [x + t, y + d / 2]
  if (side === 'N') return [x + t, y + h - d / 2]
  if (side === 'W') return [x + d / 2, y + t]
  return [x + w - d / 2, y + t]
}

const along = (side: Side, at: [number, number], room: Room) => (side === 'S' || side === 'N' ? at[0] - room.x : at[1] - room.y)
const doorsOn = (c: RoomCtx, side: Side) => c.gaps[side].filter((g) => g.kind === 'door')
const windowsOn = (c: RoomCtx, side: Side) => c.gaps[side].filter((g) => g.kind === 'window')
/** Length of wall with no opening. */
const solid = (c: RoomCtx, side: Side) => c.length[side] - c.gaps[side].reduce((s, g) => s + (g.hi - g.lo), 0)

/** Pieces you stand in front of to use (open a door or drawer, sit, get into bed): 60 cm kept clear. */
const ACCESS: Partial<Record<Slot, number>> = { bed: 0.6, wardrobe: 0.6, dresser: 0.6, desk: 0.6, sideboard: 0.6 }

/** The strip in front of a piece standing against a side. */
function frontOf(box: Box, side: Side, depth: number): Box {
  if (side === 'S') return { x0: box.x0, x1: box.x1, y0: box.y1, y1: box.y1 + depth }
  if (side === 'N') return { x0: box.x0, x1: box.x1, y0: box.y0 - depth, y1: box.y0 }
  if (side === 'W') return { x0: box.x1, x1: box.x1 + depth, y0: box.y0, y1: box.y1 }
  return { x0: box.x0 - depth, x1: box.x0, y0: box.y0, y1: box.y1 }
}

function free(c: RoomCtx, slot: Slot, box: Box, tall: boolean, side: Side | null, lo: number, hi: number): boolean {
  if (!insideRoom(box, c.room, 0.001)) return false
  if (c.keepOut.some((k) => overlapArea(box, k) > 0.005)) return false
  for (const f of c.floor) {
    const tucked = TUCKS.some(([a, b]) => (a === slot && b === f.slot) || (b === slot && a === f.slot))
    if (!tucked && overlapArea(box, f.box) > 0.005) return false
  }
  // Room to use it: nothing already standing in front of it, and the room deep enough.
  const need = side ? ACCESS[slot] : undefined
  if (side && need) {
    const strip = frontOf(box, side, need)
    // A neighbour blocks it when it covers more than 10 cm of the front (a clipped corner does not).
    const ox = (b: Box) => Math.min(strip.x1, b.x1) - Math.max(strip.x0, b.x0), oy = (b: Box) => Math.min(strip.y1, b.y1) - Math.max(strip.y0, b.y0)
    const across = side === 'S' || side === 'N' ? ox : oy, deep = side === 'S' || side === 'N' ? oy : ox
    if (!insideRoom(strip, c.room, 0.02) || c.floor.some((f) => across(f.box) > 0.1 && deep(f.box) > 0.02)) return false
  }
  // Tall pieces and anything against a wall must not cover an opening on that wall.
  if (side) for (const g of c.gaps[side]) if (hi > g.lo + 0.02 && lo < g.hi - 0.02 && (g.kind === 'door' || tall)) return false
  return true
}

interface Want { slot: Slot; w: number; d: number; minW?: number; tall?: boolean; elevation?: number }

/**
 * Put a piece against a side: try the preferred position, then slide along the wall; shrink its
 * width down to `minW` if needed. Returns the placement or null (the piece is left out).
 */
function placeAgainst(c: RoomCtx, side: Side, want: Want, prefer?: number): SlotPlacement | null {
  const len = c.length[side]
  const minW = want.minW ?? want.w
  for (let w = Math.min(want.w, len - 0.1); w >= minW - 1e-6; w = r2(w - 0.1)) {
    const centre = prefer ?? len / 2
    const offsets = [0]
    for (let k = 0.1; k < len; k = r2(k + 0.1)) offsets.push(k, -k)
    for (const off of offsets) {
      const t = centre + off
      if (t - w / 2 < 0.05 || t + w / 2 > len - 0.05) continue
      const at = against(c, side, t, want.d)
      const rot = FACING[side]
      const box = footprint(at, rot, w, want.d)
      if (!free(c, want.slot, box, !!want.tall, side, t - w / 2, t + w / 2)) continue
      // Later pieces keep out of the strip in front of it.
      const need = ACCESS[want.slot]
      if (need) c.keepOut.push(frontOf(box, side, need))
      return commit(c, { slot: want.slot, at: [r2(at[0]), r2(at[1])], rot, envelope: { w: r2(w), d: r2(want.d) }, elevation: want.elevation ?? 0 })
    }
  }
  return null
}

/** Put a free-standing piece at a point (centre), if it fits there. */
function placeAt(c: RoomCtx, want: Want, at: [number, number], rot: number): SlotPlacement | null {
  const minW = want.minW ?? want.w
  for (let w = want.w; w >= minW - 1e-6; w = r2(w - 0.1)) {
    const box = footprint(at, rot, w, want.d)
    if (want.slot === 'rug' || want.slot === 'pendant' ? insideRoom(box, c.room, 0.001) : free(c, want.slot, box, false, null, 0, 0)) {
      return commit(c, { slot: want.slot, at: [r2(at[0]), r2(at[1])], rot, envelope: { w: r2(w), d: r2(want.d) }, elevation: want.elevation ?? 0 })
    }
  }
  return null
}

function commit(c: RoomCtx, p: SlotPlacement): SlotPlacement {
  c.placements.push(p)
  if (p.elevation === 0 && p.slot !== 'rug' && p.slot !== 'pendant') c.floor.push({ slot: p.slot, box: footprint(p.at, p.rot, p.envelope.w, p.envelope.d) })
  return p
}

/** A mirror or artwork on the wall behind a piece. */
function onWallBehind(c: RoomCtx, base: SlotPlacement, side: Side, slot: 'wall_art' | 'bath_mirror', w: number, elevation: number) {
  const t = along(side, base.at, c.room)
  const at = against(c, side, t, 0.05)
  commit(c, { slot, at: [r2(at[0]), r2(at[1])], rot: FACING[side], envelope: { w: r2(Math.min(w, base.envelope.w)), d: 0.05 }, elevation })
}

/** Sides ranked for a piece that wants a long, solid wall away from doors (beds, sofas). */
function bestWall(c: RoomCtx, minLen: number, avoid: Side[] = []): Side | null {
  const score = (s: Side) => solid(c, s) - doorsOn(c, s).length * 3 - windowsOn(c, s).length * 0.8 - (avoid.includes(s) ? 10 : 0)
  return SIDES.filter((s) => c.length[s] >= minLen).sort((a, b) => score(b) - score(a) || SIDES.indexOf(a) - SIDES.indexOf(b))[0] ?? null
}

/** Push a point from a wall into the room along the side's inward normal. */
function inward(c: RoomCtx, side: Side, t: number, dist: number): [number, number] {
  const { x, y, w, h } = c.room
  if (side === 'S') return [x + t, y + dist]
  if (side === 'N') return [x + t, y + h - dist]
  if (side === 'W') return [x + dist, y + t]
  return [x + w - dist, y + t]
}

// ─── Room recipes ──────────────────────────────────────────────────────────

/** A reading corner: an armchair angled into a free corner, a floor lamp beside it. */
function readingCorner(c: RoomCtx) {
  const { x, y, w, h } = c.room
  const corners: [[number, number], number][] = [[[x + 0.6, y + 0.6], 45], [[x + w - 0.6, y + 0.6], 315], [[x + 0.6, y + h - 0.6], 135], [[x + w - 0.6, y + h - 0.6], 225]]
  for (const [at, rot] of corners) {
    const chair = placeAt(c, { slot: 'armchair', w: 0.85, d: 0.85, minW: 0.75 }, at, rot)
    if (!chair) continue
    const lamp: [number, number] = [at[0] + (at[0] < x + w / 2 ? 0.55 : -0.55) * 0.9, at[1] + (at[1] < y + h / 2 ? -0.25 : 0.25)]
    if (!placeAt(c, { slot: 'floor_lamp', w: 0.4, d: 0.4, minW: 0.35 }, lamp, 0)) placeAt(c, { slot: 'floor_lamp', w: 0.4, d: 0.4, minW: 0.35 }, [at[0], at[1] + (at[1] < y + h / 2 ? 0.7 : -0.7)], 0)
    return
  }
}

function bedroom(c: RoomCtx, master: boolean, program: Program = {}, wardrobeFirst = false) {
  const bedW = master ? 1.95 : 1.75
  const bedD = master ? 2.25 : 2.15
  const side = bestWall(c, bedW + (master ? 1.2 : 0.2))
  if (!side) return
  // Wardrobe: the longest other wall without windows (tall), else any other wall.
  const others = SIDES.filter((s) => s !== side).sort((a, b) => windowsOn(c, a).length - windowsOn(c, b).length || solid(c, b) - solid(c, a))
  const wardrobe = () => { for (const s of others) if (placeAgainst(c, s, { slot: 'wardrobe', w: 2.4, d: 0.62, minW: 1.0, tall: true })) break }
  if (wardrobeFirst) wardrobe()
  const bed = placeAgainst(c, side, { slot: 'bed', w: bedW, d: bedD, minW: master ? 1.6 : 1.2 })
  if (!bed) return
  const t = along(side, bed.at, c.room)
  if (master) {
    for (const dir of [-1, 1]) {
      const nt = t + dir * (bed.envelope.w / 2 + 0.3)
      placeAgainst(c, side, { slot: 'nightstand', w: 0.55, d: 0.45, minW: 0.4 }, nt)
    }
  }
  if (!wardrobeFirst) wardrobe()
  if (master && program.desk) {
    // A desk or dressing table under the window, in place of the dresser.
    const byWindow = [...others].sort((a, b) => windowsOn(c, b).length - windowsOn(c, a).length)
    for (const s of byWindow) if (placeAgainst(c, s, { slot: 'desk', w: 1.2, d: 0.55, minW: 1.1 })) break
  } else if (master) for (const s of others) if (placeAgainst(c, s, { slot: 'dresser', w: 1.4, d: 0.52, minW: 1.2 })) break
  if (master && program.reading) readingCorner(c)
  if (!master) {
    // A desk under a window reads best; else any free wall.
    const byWindow = others.sort((a, b) => windowsOn(c, b).length - windowsOn(c, a).length)
    for (const s of byWindow) if (placeAgainst(c, s, { slot: 'desk', w: 1.2, d: 0.62, minW: 1.1 })) break
  }
  // Rug under the lower two-thirds of the bed; pendant over the bed's foot.
  const foot = inward(c, side, t, bedD * 0.62)
  const [rw, rd] = [Math.min(bed.envelope.w + 0.6, 2.4), Math.min(2.0, bedD)]
  placeAt(c, { slot: 'rug', w: rw, d: rd, minW: 1.6 }, foot, FACING[side])
  if (master) placeAt(c, { slot: 'pendant', w: 0.9, d: 0.9, minW: 0.5 }, inward(c, side, t, bedD * 0.75), 0)
}

/** A seating group against a wall, facing into a zone. */
function seating(c: RoomCtx, side: Side, zoneT: number, zoneDepth: number, living: boolean, mode: Program['seating'] = 'sofa_chairs') {
  const sofa = placeAgainst(c, side, { slot: 'sofa', w: mode === 'facing_sofas' ? 2.6 : 3.0, d: 1.05, minW: 1.9 }, zoneT)
  if (!sofa) return null
  const t = along(side, sofa.at, c.room)
  if (!living) onWallBehind(c, sofa, side, 'wall_art', 1.8, 1.35)
  const tableDist = sofa.envelope.d + 0.45 + 0.4
  const round = mode === 'conversation'
  const table = placeAt(c, { slot: 'coffee_table', w: round ? 1.1 : 1.3, d: living ? 0.72 : round ? 1.1 : 1.3, minW: 0.8 }, inward(c, side, t, tableDist), FACING[side])
  if (!living && mode === 'facing_sofas' && zoneDepth >= 4.0) {
    // A formal salon: a second sofa facing the first across the table, a chair at the head.
    const facing = placeAt(c, { slot: 'sofa', w: sofa.envelope.w, d: 1.0, minW: 1.9 }, inward(c, side, t, tableDist + 0.45 + 0.4 + 0.5), FACING[OPPOSITE[side]])
    if (!facing) for (const dir of [-1, 1]) placeAt(c, { slot: 'lounge_chair', w: 0.95, d: 0.95, minW: 0.8 }, inward(c, side, t + dir * 0.9, tableDist + 1.25), FACING[OPPOSITE[side]])
    placeAt(c, { slot: 'lounge_chair', w: 0.9, d: 0.9, minW: 0.8 }, inward(c, side, t + sofa.envelope.w / 2 + 0.75, tableDist), (FACING[side] + 270) % 360)
  } else if (!living && round && zoneDepth >= 3.4) {
    // A conversation circle: four chairs around a round table, the sofa closing one side.
    for (const dir of [-1, 1]) {
      placeAt(c, { slot: 'lounge_chair', w: 0.85, d: 0.85, minW: 0.75 }, inward(c, side, t + dir * 0.75, tableDist + 1.15), (FACING[OPPOSITE[side]] + dir * 20 + 360) % 360)
      placeAt(c, { slot: 'lounge_chair', w: 0.85, d: 0.85, minW: 0.75 }, inward(c, side, t + dir * (sofa.envelope.w / 2 + 0.55), tableDist), (FACING[side] + (dir > 0 ? 270 : 90)) % 360)
    }
  } else if (!living && zoneDepth >= 3.6) {
    // Two lounge chairs facing the sofa across the table.
    for (const dir of [-1, 1]) placeAt(c, { slot: 'lounge_chair', w: 0.95, d: 0.95, minW: 0.8 }, inward(c, side, t + dir * 0.9, tableDist + 1.25), FACING[OPPOSITE[side]])
  }
  if (!living) placeAgainst(c, side, { slot: 'side_table', w: 0.55, d: 0.55, minW: 0.45 }, t + sofa.envelope.w / 2 + 0.35)
  // The rug is centred on the table and must stay inside the room on both sides of it.
  const rugD = Math.min(2.7, zoneDepth - 0.3, 2 * Math.min(tableDist, zoneDepth - tableDist) - 0.1)
  if (table && rugD >= 1.4) placeAt(c, { slot: 'rug', w: Math.min(sofa.envelope.w + 0.4, 3.4), d: r2(rugD), minW: 1.6 }, inward(c, side, t, tableDist), FACING[side])
  return sofa
}

function reception(c: RoomCtx, program: Program = {}) {
  const { w, h } = c.room
  const longX = w >= h
  const long = longX ? w : h
  const short = longX ? h : w
  const zoned = long >= 6.5 && short >= 3.4
  if (!zoned) {
    const side = bestWall(c, 2.2)
    if (side) seating(c, side, c.length[side] / 2, side === 'S' || side === 'N' ? h : w, false, program.seating)
    return
  }
  // A big dining programme takes more of the room: the split moves toward the seating half.
  const dineShare = (program.dining ?? 8) >= 10 ? 0.56 : 0.5
  // Seating in one half, dining in the other; the half with more window light gets the seating.
  const halves: [Side, Side] = longX ? ['W', 'E'] : ['S', 'N']
  const light = (half: Side) => {
    const sides: Side[] = longX ? ['S', 'N', half] : ['W', 'E', half]
    return sides.reduce((s, sd) => s + windowsOn(c, sd).filter((g) => (half === 'W' || half === 'S' ? g.hi <= long / 2 + 0.5 : g.lo >= long / 2 - 0.5) || sd === half).length, 0)
  }
  const seatHalf = light(halves[0]) >= light(halves[1]) ? halves[0] : halves[1]
  const seatLen = long * (1 - dineShare)
  const seatT = seatHalf === halves[0] ? seatLen / 2 : long - seatLen / 2
  const dineT = seatHalf === halves[0] ? seatLen + (long - seatLen) / 2 : (long - seatLen) / 2
  // Sofa on a long wall (the one with fewer openings), centred on the seating half.
  const longSides: Side[] = longX ? ['S', 'N'] : ['W', 'E']
  const sofaSide = [...longSides].sort((a, b) => (doorsOn(c, a).length * 3 + windowsOn(c, a).length) - (doorsOn(c, b).length * 3 + windowsOn(c, b).length))[0]!
  seating(c, sofaSide, seatT, short, false, program.seating)
  // Dining: table centred in its half, long axis along the room.
  const centre: [number, number] = longX ? [c.room.x + dineT, c.room.y + h / 2] : [c.room.x + w / 2, c.room.y + dineT]
  // The table is sized to the seats asked for (0.6 m a place), capped by the dining zone.
  const seats = program.dining ?? 8
  const tableLen = r2(Math.min(0.6 * Math.ceil(seats / 2) + 0.2, 3.2, long * dineShare - 1.5))
  const tableRot = longX ? 0 : 90
  const table = tableLen >= 1.2 ? placeAt(c, { slot: 'dining_table', w: tableLen, d: 1.1, minW: 1.2 }, centre, longX ? 90 : 0) : null
  if (table) {
    const n = Math.max(2, Math.min(Math.ceil(seats / 2), Math.floor(table.envelope.w / 0.58)))
    for (let i = 0; i < n; i++) {
      const off = -((n - 1) * 0.58) / 2 + i * 0.58
      const spread = table.envelope.d / 2 + 0.2
      const seats: [[number, number], number][] = longX
        ? [[[centre[0] + off, centre[1] - spread], 0], [[centre[0] + off, centre[1] + spread], 180]]
        : [[[centre[0] - spread, centre[1] + off], 90], [[centre[0] + spread, centre[1] + off], 270]]
      for (const [at, rot] of seats) placeAt(c, { slot: 'dining_chair', w: 0.5, d: 0.55, minW: 0.45 }, at, rot)
    }
    placeAt(c, { slot: 'pendant', w: 1.0, d: 1.0, minW: 0.5 }, centre, tableRot)
    // Sideboard on the dining half's end wall or the long wall opposite the sofa.
    for (const s of [seatHalf === halves[0] ? halves[1] : halves[0], OPPOSITE[sofaSide]]) {
      if (placeAgainst(c, s, { slot: 'sideboard', w: 2.2, d: 0.5, minW: 1.2 }, s === halves[0] || s === halves[1] ? undefined : dineT)) break
    }
  }
}

function living(c: RoomCtx, program: Program = {}) {
  const side = bestWall(c, 2.2)
  if (!side) return
  const depth = side === 'S' || side === 'N' ? c.room.h : c.room.w
  const sofa = seating(c, side, c.length[side] / 2, depth, true)
  if (!sofa) return
  const t = along(side, sofa.at, c.room)
  // A TV wall, or none: a sideboard where the screen would be.
  if (program.tv === false) placeAgainst(c, OPPOSITE[side], { slot: 'sideboard', w: 2.0, d: 0.48, minW: 1.2 }, t)
  else placeAgainst(c, OPPOSITE[side], { slot: 'media_unit', w: 2.4, d: 0.46, minW: 1.2 }, t)
  for (const s of SIDES.filter((x) => x !== side && x !== OPPOSITE[side])) if (placeAgainst(c, s, { slot: 'armchair', w: 0.9, d: 0.92, minW: 0.8 })) break
  if (program.reading) readingCorner(c)
  // A floor lamp beside the sofa, on whichever end has room.
  for (const dir of [-1, 1]) {
    const tt = t + dir * (sofa.envelope.w / 2 + 0.3)
    if (tt < 0.3 || tt > c.length[side] - 0.3) continue
    if (placeAt(c, { slot: 'floor_lamp', w: 0.5, d: 0.5, minW: 0.4 }, inward(c, side, tt, 0.3), 0)) break
  }
}

function wet(c: RoomCtx) {
  // Vanity opposite the door when possible, mirror above it.
  const doorSide = SIDES.find((s) => doorsOn(c, s).length)
  const order = SIDES.filter((s) => !doorsOn(c, s).length).sort((a, b) => (a === (doorSide ? OPPOSITE[doorSide] : a) ? -1 : 0) - (b === (doorSide ? OPPOSITE[doorSide] : b) ? -1 : 0))
  for (const s of order) {
    const v = placeAgainst(c, s, { slot: 'vanity', w: Math.min(1.05, c.length[s] - 0.3), d: 0.52, minW: 0.6 })
    if (v) { onWallBehind(c, v, s, 'bath_mirror', Math.min(0.9, v.envelope.w), 1.15); return }
  }
}

function entrance(c: RoomCtx) {
  for (const s of [...SIDES].sort((a, b) => solid(c, b) - solid(c, a))) if (placeAgainst(c, s, { slot: 'console', w: 1.35, d: 0.42, minW: 0.9 })) return
}

export type KitchenShape = 'line' | 'l' | 'u' | 'galley'

/**
 * Lay a kitchen's cabinet runs in one of the shapes kitchens come in. The main run takes the
 * longest wall without a door; an L adds a leg on an adjacent wall, a U a leg on both, a galley a
 * second run on the wall opposite. Returns false (and lays nothing) when the room can't take the
 * shape: a door in the way, or no room left to stand between the runs.
 */
function kitchenShape(c: RoomCtx, shape: KitchenShape): boolean {
  const sides = SIDES.filter((s) => !doorsOn(c, s).length).sort((a, b) => c.length[b] - c.length[a])
  const main = sides[0]
  if (!main) return false
  const fixtures: Fixture[] = []
  const floor: RoomCtx['floor'] = []
  // Cabinet runs are built in modules of at most 3 m (the viewer's cabinet limit; real kitchens
  // are made of modules too): a longer wall becomes equal consecutive runs.
  const run = (side: Side, lo: number, hi: number, upper: boolean) => {
    const total = hi - lo
    if (total < 1.2) return
    const n = Math.ceil(total / 3 - 1e-9)
    for (let i = 0; i < n; i++) module(side, lo + (total / n) * i, lo + (total / n) * (i + 1), upper)
  }
  const module = (side: Side, lo: number, hi: number, upper: boolean) => {
    const w = hi - lo
    const t = (lo + hi) / 2
    const at = against(c, side, t, 0.62)
    fixtures.push({ kind: 'kitchen_base', at: [r2(at[0]), r2(at[1])], rot: FACING[side], w: r2(w), d: 0.62, h: 0.9, elevation: 0 })
    // Kitchen runs block the floor like furniture (the slot is only a collision label).
    floor.push({ slot: 'console', box: footprint(at, FACING[side], w, 0.62) })
    if (upper && !windowsOn(c, side).some((g) => g.hi > lo && g.lo < hi)) {
      const u = against(c, side, t, 0.35)
      fixtures.push({ kind: 'kitchen_upper', at: [r2(u[0]), r2(u[1])], rot: FACING[side], w: r2(w), d: 0.35, h: 0.75, elevation: 1.5 })
    }
  }
  const clear = (side: Side, lo: number, hi: number) => !c.keepOut.some((k) => overlapArea(footprint(against(c, side, (lo + hi) / 2, 0.62), FACING[side], hi - lo, 0.62), k) > 0.005)
  const len = c.length[main]
  run(main, 0.02, len - 0.02, true)
  // A leg on an adjacent wall starts clear of the main run's depth and is at most 2.4 m long.
  const leg = (adj: Side): boolean => {
    if (c.length[adj] < 2.2) return false
    const startsAtLow = (main === 'S' && adj !== 'N') || (main === 'W' && adj !== 'E')
    const lo = startsAtLow ? 0.64 : Math.max(0.02, c.length[adj] - 0.64 - 2.4)
    const hi = startsAtLow ? Math.min(c.length[adj] - 0.02, 0.64 + 2.4) : c.length[adj] - 0.64
    if (!clear(adj, lo, hi)) return false
    run(adj, lo, hi, false)
    return true
  }
  const adjacent = sides.filter((s) => s !== main && s !== OPPOSITE[main])
  if (shape === 'l') {
    if (!adjacent[0] || !leg(adjacent[0])) return false
  } else if (shape === 'u') {
    // Both legs, and at least 1.1 m to stand in between them.
    if (adjacent.length < 2 || len < 0.62 * 2 + 1.1 || !leg(adjacent[0]!) || !leg(adjacent[1]!)) return false
  } else if (shape === 'galley') {
    const opp = OPPOSITE[main]
    const between = c.length[adjacent[0] ?? (main === 'S' || main === 'N' ? 'W' : 'S')]
    if (!sides.includes(opp) || between < 0.62 * 2 + 1.0 || !clear(opp, 0.02, len - 0.02)) return false
    run(opp, 0.02, len - 0.02, true)
  }
  c.fixtures.push(...fixtures)
  c.floor.push(...floor)
  return true
}

function kitchen(c: RoomCtx) {
  // An L when the room takes one, else a single run.
  if (!kitchenShape(c, 'l')) kitchenShape(c, 'line')
}

const KITCHEN_SHAPES: [KitchenShape, string, string][] = [['l', 'l-shape', 'L-shaped'], ['u', 'u-shape', 'U-shaped'], ['galley', 'galley', 'Galley'], ['line', 'one-wall', 'One wall']]

/** Every shape a kitchen room can take, each a layout of its own (id, name, cabinet runs, camera). */
export function kitchenVariants(plan: Plan, room: Room): LayoutVariant[] {
  const out: LayoutVariant[] = []
  const seen = new Set<string>()
  for (const [shape, id, name] of KITCHEN_SHAPES) {
    const c = context(plan, room)
    if (!kitchenShape(c, shape)) continue
    const key = JSON.stringify(c.fixtures)
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ id, name, placements: [], fixtures: c.fixtures, cameras: [cameraFor(c, room.id, room.name)] })
  }
  return out
}

// ─── Cameras ───────────────────────────────────────────────────────────────

/** A photographer's eye: from the corner nearest the door, aimed at the room's hero piece. */
function cameraFor(c: RoomCtx, id: string, label: string): CameraPreset {
  const { x, y, w, h } = c.room
  const hero = c.placements.find((p) => ['sofa', 'bed', 'dining_table', 'vanity', 'console'].includes(p.slot))?.at
    ?? (c.fixtures[0]?.at as [number, number] | undefined) ?? [x + w / 2, y + h / 2]
  const corners: [number, number][] = [[x + 0.4, y + 0.4], [x + w - 0.4, y + 0.4], [x + 0.4, y + h - 0.4], [x + w - 0.4, y + h - 0.4]]
  const far = corners.sort((a, b) => Math.hypot(b[0] - hero[0], b[1] - hero[1]) - Math.hypot(a[0] - hero[0], a[1] - hero[1]))[0]!
  const wet = c.placements.some((p) => p.slot === 'vanity')
  const bed = c.placements.some((p) => p.slot === 'bed')
  // Like the authored cameras: aim low at beds (you see the whole bed and the wall behind it),
  // at mirror height in baths; a wider lens in small rooms.
  const aim = wet ? 1.1 : bed ? 0.6 : 0.8
  const fov = Math.min(w, h) < 2.5 ? 72 : Math.min(w, h) < 4.5 ? 70 : 66
  return { id, label, eye: [r2(far[0]), r2(far[1]), bed ? 1.5 : 1.55], target: [r2(hero[0]), r2(hero[1]), aim], fov }
}

/**
 * A plan whose kitchens are a choice of shape: each kitchen keeps the layouts it has (the first
 * stays the default, so saved designs don't move) and gains every other shape its room takes.
 */
export function withKitchenChoices(plan: Plan): Plan {
  const runs = (v: LayoutVariant) => JSON.stringify(v.fixtures.map((f) => [f.kind, f.at, f.rot, f.w]))
  const layouts = { ...plan.layouts }
  for (const room of plan.rooms.filter((r) => r.type === 'kitchen')) {
    // The authored L is named like the shapes beside it.
    const own = (layouts[room.id] ?? []).map((v) => (v.id === 'l-shape' ? { ...v, name: 'L-shaped' } : v))
    const more = kitchenVariants(plan, room).filter((v) => !own.some((o) => o.id === v.id || runs(o) === runs(v)))
    if (own.length) layouts[room.id] = [...own, ...more]
  }
  return { ...plan, layouts }
}

/**
 * A plan whose bathrooms are a choice of walk-in shower or bathtub, where a bathroom is long
 * enough for a tub (1.7 m and room to stand). The furniture is the same; the styling layer draws
 * the tub for the layout whose id ends "-tub" (decor.ts).
 */
export function withBathChoices(plan: Plan): Plan {
  const layouts = { ...plan.layouts }
  for (const room of plan.rooms.filter((r) => r.type === 'bath')) {
    const own = layouts[room.id] ?? []
    if (own.length !== 1 || Math.max(room.w, room.h) < 2.4 || Math.min(room.w, room.h) < 1.5) continue
    layouts[room.id] = [{ ...own[0]!, name: 'Walk-in shower' }, { ...own[0]!, id: `${own[0]!.id}-tub`, name: 'Bathtub' }]
  }
  return { ...plan, layouts }
}

/** Every room that can be laid out more than one way, given its choices. */
export const withRoomChoices = (plan: Plan): Plan => withBathChoices(withKitchenChoices(plan))

/** An auto-furnished layout for one room of a plan. */
export function autoLayout(plan: Plan, room: Room, program: Program = {}): LayoutVariant {
  let c = context(plan, room)
  switch (room.type) {
    case 'master': case 'bedroom': {
      const master = room.type === 'master'
      bedroom(c, master, program)
      // No wardrobe beside the bed: try again with the wardrobe placed first and the bed sliding clear of it.
      if (!c.placements.some((p) => p.slot === 'wardrobe')) {
        const again = context(plan, room)
        bedroom(again, master, program, true)
        if (['bed', 'wardrobe'].every((s) => again.placements.some((p) => p.slot === s))) c = again
      }
      break
    }
    case 'reception': reception(c, program); break
    case 'living': living(c, program); break
    case 'bath': case 'guest_wc': wet(c); break
    case 'entrance': entrance(c); break
    case 'kitchen': kitchen(c); break
    default: break
  }
  const programmed = Object.keys(program).length > 0
  return { id: programmed ? 'concept' : 'auto', name: programmed ? 'Designed for your concept' : 'Designed for your room', placements: c.placements, fixtures: c.fixtures, cameras: [cameraFor(c, room.id, room.name)] }
}
