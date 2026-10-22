/**
 * The arranger (docs/archive/designer-agent.md §Solver): places what the designer asked for by SEARCH.
 *
 * Every piece arrives with relations in order of preference (from its group's pattern, the designer's
 * own words, or its slot's default). Each relation stands for many candidate places. The arranger:
 *  1. divides the room's length into zones for the groups that need floor, trying every assignment
 *     of group to zone;
 *  2. for each assignment, places the pieces in order with a beam search — at each piece it keeps the
 *     few best partial rooms, so an early choice that strands a later piece can lose;
 *  3. checks the finished candidates with the full checker (walkways included), repairs what it can
 *     by leaving out an accessory, and keeps the best room.
 * Nothing here knows what a sofa or a dining set is: that lives in the patterns (data/patterns).
 */
import type { CatalogEntry, Slot, Vec2 } from '../types'
import type { Pattern, Rel } from './pattern'
import { anchors, around, box, fits, locate, nearestWall, onWall, seatsAt, wallLength, type Piece, type Problem, type RoomWorld, type Wall, type Where } from './room'

export interface Ask {
  /** The piece's id in the room (a set of chairs: the prefix of each). */
  id: string
  group: string
  /** Its member role in the pattern, or its slot when no member took it. */
  role: string
  slot: Slot
  /** Which of how many pieces sharing this role (pairs spread, alternate sides). */
  index: number
  of: number
  optional: boolean
  /** The room's focal piece once placed (the first member of a focal pattern). */
  focal: boolean
  /** Other pieces are placed by this one (a rug, a table): the search keeps more of its options open. */
  anchor?: boolean
  place: Rel[]
  /** What to place: the best match first, then smaller alternatives to fall back to. */
  entries: CatalogEntry[]
  /** A set placed round a table: how many are wanted. */
  seats?: number
}
export interface GroupAsk { id: string; pattern: Pattern; asks: Ask[] }
export interface Arrangement {
  pieces: Piece[]
  /** What couldn't be placed, and why, in a designer's words. */
  missing: { ask: Ask; why: string }[]
  notes: string[]
  problems: Problem[]
  /** Groups standing closer than a way through (under 40 cm): [group, group, gap in m]. */
  tight: [string, string, number][]
  /** How many pieces stand where their first-choice relation puts them, and how many fell back to a later one. */
  first: number
  fallback: number
  /** How many rooms were tried. */
  tried: number
}

interface State { /** Pieces placed by a later relation than their first choice. */ fell: Set<string>; pieces: Piece[]; roles: Map<string, string[]>; focal?: string; cost: number; missing: Map<string, string>; notes: string[]; /** Errors the full checker found at the last group boundary, as cost: steers the search, settled at the end. */ pending: number }
interface Pose { at: Vec2; rot: number; elevation: number; rank: number }

const BEAM = 6, KEEP = 3
/** Accessories the arranger may leave out to clear an error; anything else is the designer's call. */
const ACCESSORY: readonly Slot[] = ['floor_lamp', 'side_table', 'wall_art', 'pendant', 'console', 'sideboard', 'armchair', 'lounge_chair', 'dining_chair', 'nightstand', 'rug']
const r2 = (n: number) => Math.round(n * 100) / 100
const rad = (d: number) => (d * Math.PI) / 180
const rightOf = (rot: number): Vec2 => [Math.cos(rad(rot)), -Math.sin(rad(rot))]
const frontOf = (rot: number): Vec2 => [Math.sin(rad(rot)), Math.cos(rad(rot))]
const heading = (v: Vec2) => (((Math.round((Math.atan2(v[0], v[1]) * 180) / Math.PI / 45) * 45) % 360) + 360) % 360
const nums = (x: number | number[] | undefined, d: number[]) => (x === undefined ? d : Array.isArray(x) ? x : [x])
const SHIFTS = [0, 0.3, -0.3, 0.6, -0.6, 0.9, -0.9, 1.2, -1.2]

/** Every way to order a short list (the floor groups over the zones). */
function orders<T>(xs: T[]): T[][] {
  if (xs.length <= 1) return [xs]
  if (xs.length > 3) return [xs, [...xs].reverse()]
  return xs.flatMap((x, i) => orders([...xs.slice(0, i), ...xs.slice(i + 1)]).map((rest) => [x, ...rest]))
}

export function arrange(world: RoomWorld, groups: GroupAsk[], evaluate: (pieces: Piece[]) => Problem[]): Arrangement {
  const { room } = world
  const an = anchors(world)
  const L = an.length
  const horizontal = an.focal === 'N' || an.focal === 'S'
  const depth = horizontal ? room.h : room.w
  const floor = groups.filter((g) => g.pattern.claims === 'floor')

  // Zone layouts: each floor group gets a band of the room's length, in every order; one group
  // alone sits toward the end it prefers, or in the middle.
  const layouts: Map<string, number>[] = []
  if (floor.length === 1) {
    const g = floor[0]!
    const want = g.pattern.prefers === 'entry' ? an.door : an.light
    if (an.long) layouts.push(new Map([[g.id, want < L / 2 ? L * 0.3 : L * 0.7]]))
    layouts.push(new Map([[g.id, L / 2]]))
  } else if (floor.length) {
    for (const order of orders(floor)) {
      const total = order.reduce((t, g) => t + g.pattern.weight, 0)
      let from = 0
      const m = new Map<string, number>()
      for (const g of order) { const w = (L * g.pattern.weight) / total; m.set(g.id, r2(from + w / 2)); from += w }
      layouts.push(m)
    }
  } else layouts.push(new Map())

  const order = [...groups.filter((g) => g.pattern.focal), ...groups.filter((g) => g.pattern.claims === 'wall' && !g.pattern.focal), ...floor, ...groups.filter((g) => g.pattern.claims === 'corner'), ...groups.filter((g) => g.pattern.claims === 'none')]
  const asks = order.flatMap((g) => g.asks)
  // Pieces that others are placed by stay put in repairs: moving a chair would strand its lamp.
  const anchorNames = (r: Rel) => [r.facing, r.in_front_of, r.flank, r.above, r.over, r.around, r.toward, ...(Array.isArray(r.beside) ? r.beside : [r.beside]), ...(Array.isArray(r.by) ? r.by : [r.by])].filter((x): x is string => !!x && !x.startsWith('@'))
  const leaned = new Set(order.flatMap((g) => g.asks.flatMap((a) => a.place.flatMap(anchorNames).map((n) => `${g.id}.${n}`))))
  const movable = (a: Ask) => !a.focal && !leaned.has(`${a.group}.${a.role}`) && !leaned.has(`${a.group}.${a.slot}`)
  let best: { st: State; problems: Problem[]; total: number } | undefined
  let tried = 0

  for (const zones of layouts) {
    const primary = floor.length ? zones.get(floor[0]!.id)! : L / 2
    // What the zones cost: a group away from the end it prefers.
    const layoutCost = floor.reduce((t, g) => t + (g.pattern.prefers ? (Math.abs(zones.get(g.id)! - (g.pattern.prefers === 'entry' ? an.door : an.light)) / L) * 4 : 0), 0)
    const zoneOf = (group: string) => zones.get(group) ?? primary
    const zonePoint = (t: number): Vec2 => onWall(room, an.focal, t, depth / 2)

    const ids = (st: State, ask: Ask, name: string): Piece[] => {
      if (name === '@focal') return st.pieces.filter((p) => p.id === st.focal)
      // What's already placed of this piece's own group (a leftover piece stays with its group).
      if (name === '@group') return st.pieces.filter((p) => p.id.startsWith(`${ask.group}_`) && !p.elevation && p.slot !== 'rug' && p.slot !== 'dining_chair')
      const byRole = st.roles.get(`${ask.group}.${name}`)
      if (byRole?.length) return st.pieces.filter((p) => byRole.includes(p.id))
      const inGroup = st.pieces.filter((p) => p.id.startsWith(`${ask.group}_`) && p.slot === name)
      return inGroup.length ? inGroup : st.pieces.filter((p) => p.slot === name)
    }

    /** A relation as concrete places for a piece of this size, best first. */
    const poses = (st: State, ask: Ask, rel: Rel, size: { w: number; d: number; h: number }): Omit<Pose, 'rank'>[] => {
      const w: RoomWorld = { ...world, pieces: st.pieces }
      const out: Omit<Pose, 'rank'>[] = []
      const zt = zoneOf(ask.group)
      const tryWhere = (where: Where) => { try { out.push(locate(w, { ...size, slot: ask.slot }, { ...where, ...(rel.elevation !== undefined && where.elevation === undefined ? { elevation: rel.elevation } : {}) })) } catch { /* no such place in this room */ } }
      const spread = ask.of > 1 ? ask.index - (ask.of - 1) / 2 : 0
      const nearPoint: Vec2 | undefined = rel.near === 'zone' ? zonePoint(zt) : rel.near === 'entry' ? doorPoint(world) : rel.near === 'window' ? undefined : undefined
      const byNear = (pts: { at: Vec2 }[]) => {
        if (rel.near === 'window') { const wins = windowPoints(world); if (wins.length) pts.sort((a, b) => Math.min(...wins.map((p) => dist(a.at, p))) - Math.min(...wins.map((p) => dist(b.at, p)))) }
        else if (nearPoint) pts.sort((a, b) => dist(a.at, nearPoint) - dist(b.at, nearPoint))
      }

      if (rel.wall) {
        const sides: Wall[] = horizontal ? ['W', 'E'] : ['S', 'N']
        const walls: Wall[] = rel.wall === 'any' ? [an.focal, an.opposite, ...sides] : rel.wall === 'side' ? sides : [an[rel.wall]]
        const found: { at: Vec2; where: Where }[] = []
        for (const wall of walls) {
          const len = wallLength(room, wall), lo = size.w / 2 + 0.04, hi = len - size.w / 2 - 0.04
          if (hi < lo) continue
          const parallel = wall === an.focal || wall === an.opposite
          const centre = rel.along === 'zone' ? (parallel ? zt : len / 2) : rel.along === 'primary' ? (parallel ? primary : len / 2) : rel.along === 'start' ? lo : rel.along === 'end' ? hi : len / 2
          const ts = rel.along === 'any'
            ? Array.from({ length: Math.floor((hi - lo) / 0.3) + 1 }, (_, i) => lo + i * 0.3).sort((a, b) => Math.abs(a - (parallel ? zt : len / 2)) - Math.abs(b - (parallel ? zt : len / 2)))
            : SHIFTS.map((s) => centre + s + spread * (size.w + 0.15))
          for (const g of nums(rel.gap, [NaN])) for (const t of ts) {
            const tt = r2(Math.min(hi, Math.max(lo, t)))
            const where: Where = { wall, along: tt, ...(isNaN(g) ? {} : { gap: g }) }
            if (!found.some((f) => f.where.wall === wall && f.where.along === tt && f.where.gap === where.gap)) found.push({ at: onWall(room, wall, tt, size.d / 2), where })
          }
        }
        if (rel.along === 'any' && rel.near) byNear(found)
        for (const f of found) tryWhere(f.where)
      } else if (rel.zone) {
        const p = zonePoint(zt)
        const rots = rel.turn === 'across' ? [horizontal ? 90 : 0] : rel.turn === 'either' ? [horizontal ? 0 : 90, horizontal ? 90 : 0] : [horizontal ? 0 : 90]
        const shifts = SHIFTS.slice(0, 7).flatMap((a) => [0, 0.3, -0.3, 0.6, -0.6].map((d) => ({ a, d }))).sort((x, y) => Math.abs(x.a) + Math.abs(x.d) - Math.abs(y.a) - Math.abs(y.d))
        for (const { a, d } of shifts) for (const rot of rots) out.push({ at: horizontal ? [r2(p[0] + a), r2(p[1] + d)] : [r2(p[0] + d), r2(p[1] + a)], rot, elevation: rel.elevation ?? (ask.slot === 'pendant' ? 2.1 : 0) })
      } else if (rel.facing || rel.in_front_of) {
        const verb = rel.facing ? 'facing' : 'in_front_of'
        for (const a of ids(st, ask, (rel.facing ?? rel.in_front_of)!)) {
          const offsets = rel.offset === 'pair' ? (ask.of > 1 ? [0.25, 0.1, 0.45].map((x) => (ask.index % 2 ? 1 : -1) * (size.w / 2 + x)) : [0]) : nums(rel.offset, [0])
          for (const distance of nums(rel.distance, verb === 'facing' ? [1.2] : [0.45])) for (const offset of offsets) tryWhere({ [verb]: a.id, distance, offset })
        }
      } else if (rel.flank) {
        for (const a of ids(st, ask, rel.flank)) {
          const r = rightOf(a.rot)
          const sides = rel.side === 'left' ? [-1] : rel.side === 'right' ? [1] : rel.side === 'each' ? (ask.index % 2 ? [1, -1] : [-1, 1]) : [-1, 1]
          for (const sign of sides) for (const gap of nums(rel.gap, [0.45])) {
            const k = a.w / 2 + gap + size.d / 2
            out.push({ at: [r2(a.at[0] + r[0] * sign * k), r2(a.at[1] + r[1] * sign * k)], rot: heading([-r[0] * sign, -r[1] * sign]), elevation: 0 })
          }
        }
      } else if (rel.beside) {
        const names = Array.isArray(rel.beside) ? rel.beside : [rel.beside]
        for (const a of names.flatMap((n) => ids(st, ask, n))) {
          const sides = rel.side === 'left' ? ['left'] as const : rel.side === 'right' ? ['right'] as const : rel.side === 'each' ? (ask.index % 2 ? ['right', 'left'] as const : ['left', 'right'] as const) : ['right', 'left'] as const
          for (const side of sides) for (const gap of nums(rel.gap, [0.1])) tryWhere({ beside: a.id, side, gap })
        }
      } else if (rel.by) {
        // Round the anchor's footprint, nearest first: its sides, then its corners, then its back and front.
        const names = Array.isArray(rel.by) ? rel.by : [rel.by]
        for (const a of names.flatMap((n) => ids(st, ask, n))) {
          const r = rightOf(a.rot), f = frontOf(a.rot)
          const diag = Math.round(((a.rot % 90) + 90) % 90) !== 0
          const hw = diag ? (a.w + a.d) / Math.SQRT2 / 2 : a.w / 2, hd = diag ? hw : a.d / 2
          for (const gap of nums(rel.gap, [0.1, 0.25])) {
            const kx = hw + gap + size.w / 2, ky = hd + gap + size.d / 2
            for (const [sx, sy] of [[1, 0], [-1, 0], [1, -1], [-1, -1], [1, 1], [-1, 1], [0, -1], [0, 1]] as const) {
              // A diagonal anchor (a chair angled out of a corner) is ringed on the room's axes.
              const at: Vec2 = diag ? [r2(a.at[0] + sx * kx), r2(a.at[1] + sy * ky)] : [r2(a.at[0] + r[0] * sx * kx + f[0] * sy * ky), r2(a.at[1] + r[1] * sx * kx + f[1] * sy * ky)]
              // Never straight in front of it: that's where you sit down, or what it looks at.
              const dir: Vec2 = [at[0] - a.at[0], at[1] - a.at[1]]
              if ((dir[0] * f[0] + dir[1] * f[1]) / Math.hypot(dir[0], dir[1]) > 0.9) continue
              out.push({ at, rot: diag ? 0 : a.rot, elevation: rel.elevation ?? 0 })
            }
          }
        }
      } else if (rel.above) {
        for (const a of ids(st, ask, rel.above).slice(0, 1)) {
          const nw = nearestWall(room, a.at)
          const len = wallLength(room, nw.wall)
          for (const s of SHIFTS.slice(0, 5)) tryWhere({ wall: nw.wall, along: r2(Math.min(len - size.w / 2 - 0.04, Math.max(size.w / 2 + 0.04, nw.along + spread * (size.w + 0.25) + s))), elevation: rel.elevation ?? r2(a.h + 0.35) })
        }
      } else if (rel.over) {
        const found = ids(st, ask, rel.over)
        // One piece per anchor when there are several (a pendant over each nightstand); else spread along one.
        const a = found.length > 1 ? found[ask.index % found.length] : found[0]
        if (a) {
          const long: Vec2 = a.w >= a.d ? rightOf(a.rot) : frontOf(a.rot)
          const along = found.length > 1 ? 0 : spread * (Math.max(a.w, a.d) / Math.max(1, ask.of))
          const f = frontOf(a.rot)
          for (const ahead of nums(rel.ahead, [0])) out.push({ at: [r2(a.at[0] + long[0] * along + f[0] * ahead), r2(a.at[1] + long[1] * along + f[1] * ahead)], rot: a.rot, elevation: rel.elevation ?? (ask.slot === 'pendant' ? 2.1 : 0) })
        }
      } else if (rel.corner) {
        const found = (['NE', 'NW', 'SE', 'SW'] as const).map((corner) => ({ corner, at: [corner[1] === 'W' ? room.x : room.x + room.w, corner[0] === 'S' ? room.y : room.y + room.h] as Vec2 }))
        byNear(found)
        for (const f of found) tryWhere({ corner: f.corner })
      } else if (rel.under_window) {
        for (const wall of [...new Set(world.openings.filter((o) => o.kind === 'window').map((o) => o.wall))]) tryWhere({ under_window: wall })
      }
      if (rel.toward) {
        const t = ids(st, ask, rel.toward)[0]
        if (t) for (const p of out) p.rot = heading([t.at[0] - p.at[0], t.at[1] - p.at[1]])
      }
      return out.slice(0, 60)
    }

    /** The few best ways to add this ask to a partial room (or the room without it, and why). */
    const extend = (st: State, ask: Ask): State[] => {
      const clone = (): State => ({ fell: new Set(st.fell), pieces: [...st.pieces], roles: new Map([...st.roles].map(([k, v]) => [k, [...v]])), focal: st.focal, cost: st.cost, missing: new Map(st.missing), notes: [...st.notes], pending: st.pending })
      const key = `${ask.group}.${ask.role}`
      const drop = (why: string): State[] => { const n = clone(); n.missing.set(ask.id, why); n.cost += ask.optional ? 6 : 40; return [n] }

      // A set round a table: as many as fit, each seat checked on its own.
      const set = ask.place.find((r) => r.around)
      if (set && ids(st, ask, set.around!).length) {
        const table = ids(st, ask, set.around!)[0]!
        const e = ask.entries[0]!, dims = e.dims ?? { w: 0.5, d: 0.5, h: 0.85 }
        const want = ask.seats ?? ask.of
        const long = Math.max(table.w, table.d)
        const fit = seatsAt(table, dims.w).total
        // Seat them where the table stands; if some don't fit and the table was only just placed (nothing
        // else leans on it yet), it shifts to where the most do.
        const seat = (tb: Piece, others: Piece[]) => {
          const seated: Piece[] = [], why = new Map<string, number>()
          for (const pos of around(tb, Math.min(want, fit), dims, ask.slot === 'dining_chair' && tb.slot === 'dining_table')) {
            const piece: Piece = { id: `${ask.id}${seated.length + 1}`, slot: ask.slot, entry: e.id, name: e.name, w: dims.w, d: dims.d, h: dims.h, elevation: 0, ...pos }
            const no = fits({ ...world, pieces: [...others, tb, ...seated] }, piece)
            if (no) why.set(no, (why.get(no) ?? 0) + 1)
            else seated.push(piece)
          }
          return { tb, seated, why }
        }
        const others = st.pieces.filter((p) => p !== table)
        let got = seat(table, others)
        if (got.seated.length < Math.min(want, fit) && st.pieces[st.pieces.length - 1] === table) {
          for (const [dx, dy] of [0.3, -0.3, 0.6, -0.6, 0.9, -0.9, 1.2, -1.2].flatMap((v) => [[v, 0], [0, v]] as const)) {
            const tb: Piece = { ...table, at: [r2(table.at[0] + dx), r2(table.at[1] + dy)] }
            if (fits({ ...world, pieces: others }, tb)) continue
            const alt = seat(tb, others)
            if (alt.seated.length > got.seated.length) got = alt
            if (got.seated.length >= Math.min(want, fit)) break
          }
        }
        const n = clone()
        n.pieces = [...others, got.tb, ...got.seated]
        n.roles.set(key, got.seated.map((p) => p.id))
        if (got.tb !== table) n.cost += 0.5
        const k = got.seated.length, why = got.why
        if (k < want) {
          n.cost += (want - k) * 8
          n.missing.set(ask.id, `${k} of ${want} seats: ${fit < want ? `the ${table.name} is ${long.toFixed(1)} m — a longer table seats more` : [...why].sort((a, b) => b[1] - a[1]).map(([x]) => x).slice(0, 2).join(', ')}`)
        }
        return [n]
      }

      const found: { piece: Piece; cost: number; ri: number }[] = []
      const why = new Map<string, number>()
      let any = false
      for (const [ei, e] of ask.entries.entries()) {
        const dims = e.dims ?? { w: 1, d: 1, h: 1 }
        let rank = 0
        for (const [ri, rel] of ask.place.entries()) {
          if (rel.around) continue
          for (const pose of poses(st, ask, rel, dims)) {
            any = true
            const piece: Piece = { id: ask.id, slot: ask.slot, entry: e.id, name: e.name, w: dims.w, d: dims.d, h: dims.h, ...pose }
            const no = fits({ ...world, pieces: st.pieces }, piece)
            if (no) why.set(no, (why.get(no) ?? 0) + 1)
            else found.push({ piece, cost: ri * 1.5 + rank * 0.03 + ei * 3, ri })
            rank++
          }
        }
        if (found.length >= KEEP * 8) break
      }
      if (!found.length) return drop(any ? [...why].sort((a, b) => b[1] - a[1]).map(([x]) => x).slice(0, 2).join(', ') : `nothing to place it by${ask.place[0] ? ` (${anchorOf(ask.place[0])})` : ''}`)
      // The best, then the best that are really elsewhere: variety for the beam, not three near-copies.
      found.sort((a, b) => a.cost - b.cost)
      const kept: typeof found = []
      for (const f of found) { if (kept.length < (ask.anchor ? KEEP + 3 : KEEP) && kept.every((k) => dist(k.piece.at, f.piece.at) > 0.45 || k.piece.rot !== f.piece.rot || k.piece.entry !== f.piece.entry)) kept.push(f) }
      return kept.map((f) => {
        const n = clone()
        n.pieces.push(f.piece); n.roles.set(key, [...(n.roles.get(key) ?? []), f.piece.id]); n.cost += f.cost
        if (f.ri > 0) n.fell.add(f.piece.id)
        if (ask.focal && !n.focal) n.focal = f.piece.id
        if (f.piece.entry !== ask.entries[0]!.id) n.notes.push(`${ask.id}: a smaller ${f.piece.name} — the first choice didn't fit`)
        return n
      })
    }

    let beam: State[] = [{ fell: new Set(), pieces: [...world.pieces], roles: new Map(), cost: layoutCost, missing: new Map(), notes: [], pending: 0 }]
    const rank = (a: State, b: State) => a.cost + a.pending - b.cost - b.pending
    for (const g of order) {
      // An anchor's options all go forward from the few best rooms (what's placed by it decides between
      // them); other pieces prune by cost as they go.
      // Pruning keeps the best room for each distinct standing of the group's anchors first, then the
      // best of the rest: "the seating a little to the left" must outlive the lamps and side tables, or
      // the next group never gets the room it would have left.
      const where = (st: State) => g.asks.filter((a) => a.anchor).map((a) => { const p = st.pieces.find((x) => x.id === a.id); return p ? `${Math.round(p.at[0] / 0.3)},${Math.round(p.at[1] / 0.3)},${p.rot}` : '-' }).join('|')
      const prune = (states: State[], n: number) => {
        const sorted = [...states].sort(rank), seen = new Set<string>(), first: State[] = [], rest: State[] = []
        for (const st of sorted) { const k = where(st); if (seen.has(k)) rest.push(st); else { seen.add(k); first.push(st) } }
        return [...first, ...rest].slice(0, n)
      }
      for (const ask of g.asks) beam = ask.anchor ? beam.slice(0, 3).flatMap((st) => extend(st, ask)) : prune(beam.flatMap((st) => extend(st, ask)), BEAM * 3)
      // A group is in: the full checker (walkways included) on each candidate room, so a group that
      // blocks the way loses to one that doesn't before the next group builds on it.
      for (const st of beam) st.pending = evaluate(st.pieces).filter((p) => p.severity === 'error').length * 30
      beam = prune(beam, BEAM)
    }

    // The full checker on the few best, with repairs: an accessory in an error is left out.
    for (const st of beam.slice(0, 3)) {
      tried++
      let found = evaluate(st.pieces)
      for (let pass = 0; pass < 10; pass++) {
        const errors = found.filter((p) => p.severity === 'error')
        if (!errors.length) break
        if (process.env.ARRANGE_DEBUG === '2' && pass === 0) { console.log(errors.map((e) => `    ! ${e.message.slice(0, 330)}`).join('\n')); console.log(st.pieces.filter((p) => !p.elevation && p.slot !== 'dining_chair').map((p) => `      ${p.id} [${p.at}] rot ${p.rot} ${p.w}x${p.d}`).join('\n')) }
        const named = (p: Piece) => errors.some((e) => e.piece === p.id || new RegExp(`\\b${p.id}\\b`).test(e.message))
        // Who might be the trouble: the pieces the errors name, and what stands close to them (a lamp
        // boxing in a corner chair). The least of them goes first.
        const hit = st.pieces.filter(named)
        const near = (p: Piece) => hit.some((h) => h !== p && dist(h.at, p.at) < 1.3)
        const candidates = st.pieces.filter((p) => (named(p) || near(p)) && (ACCESSORY.includes(p.slot) || asks.find((a) => p.id.startsWith(a.id))?.optional)).sort((a, b) => ACCESSORY.indexOf(a.slot) - ACCESSORY.indexOf(b.slot)).slice(0, 10)
        // First try to MOVE one of them: any other place its relations allow that clears an error.
        let moved = false
        for (const p of candidates) {
          const ask = asks.find((a) => a.id === p.id)
          if (!ask || p.slot === 'rug' || !movable(ask)) continue
          const rest = st.pieces.filter((x) => x !== p)
          const base: State = { ...st, pieces: rest }
          const size = { w: p.w, d: p.d, h: p.h }
          const places = ask.place.flatMap((rel) => (rel.around ? [] : poses(base, ask, rel, size))).filter((pose) => dist(pose.at, p.at) > 0.25 || pose.rot !== p.rot)
          let tries = 0
          for (const pose of places) {
            const q: Piece = { ...p, ...pose }
            if (fits({ ...world, pieces: rest }, q)) continue
            if (++tries > 16) break
            const after = evaluate([...rest, q])
            if (after.filter((x) => x.severity === 'error').length < errors.length) { st.fell.add(q.id); st.pieces = [...rest, q]; st.cost += 2; st.notes.push(`${p.id}: moved to keep the way through clear`); found = after; moved = true; break }
          }
          if (moved) break
        }
        if (moved) continue
        let pick: { p: Piece; left: Problem[] } | undefined
        for (const p of candidates) {
          const left = evaluate(st.pieces.filter((x) => x !== p))
          const n = left.filter((x) => x.severity === 'error').length
          // Fewest errors left; among equals the lesser piece (candidates are in that order).
          if (n < errors.length && (!pick || n < pick.left.filter((x) => x.severity === 'error').length)) pick = { p, left }
        }
        if (!pick) break
        const ask = asks.find((a) => pick!.p.id.startsWith(a.id))
        // Its own error, or (a neighbour) the one it was in the way of.
        const cause = (errors.find((e) => e.piece === pick!.p.id || e.message.includes(pick!.p.id)) ?? errors[0]!).message.split(' — ')[0]!
        st.pieces = st.pieces.filter((x) => x !== pick!.p)
        if (ask && !st.missing.has(ask.id)) st.missing.set(ask.id, `left out — ${plain(cause, st.pieces, pick.p)}`)
        st.cost += ask?.optional ? 6 : 25
        found = pick.left
      }
      const errors = found.filter((p) => p.severity === 'error').length
      const total = st.cost + errors * 100 + (found.length - errors) * 1.5 + crowding(st.pieces, order).length * 4
      if (process.env.ARRANGE_DEBUG) console.log(`  zones ${[...zones].map(([g, t]) => `${g}@${t}`).join(' ')} · cost ${st.cost.toFixed(1)} (layout ${layoutCost.toFixed(1)}) errors ${errors} warnings ${found.length - errors} missing [${[...st.missing].map(([k, v]) => `${k}: ${v}`).join('; ')}] → ${total.toFixed(1)}`)
      if (!best || total < best.total) best = { st, problems: found, total }
    }
  }

  const st = best!.st
  const single = st.pieces.filter((p) => asks.some((a) => a.id === p.id))
  return { first: single.filter((p) => !st.fell.has(p.id)).length, fallback: single.filter((p) => st.fell.has(p.id)).length, pieces: st.pieces, tight: crowding(st.pieces, order), missing: [...st.missing].map(([id, why]) => ({ ask: asks.find((a) => a.id === id)!, why })), notes: st.notes, problems: best!.problems, tried }
}

const dist = (a: Vec2, b: Vec2) => Math.hypot(a[0] - b[0], a[1] - b[1])
/** Groups need air between them: each pair of groups whose pieces stand under 40 cm apart, with the gap. */
function crowding(pieces: Piece[], groups: GroupAsk[]): [string, string, number][] {
  const of = (p: Piece) => groups.find((g) => p.id.startsWith(`${g.id}_`))
  const floor = pieces.filter((p) => !p.elevation && p.slot !== 'rug' && of(p) && of(p)!.pattern.claims !== 'wall')
  const out = new Map<string, [string, string, number]>()
  for (let i = 0; i < floor.length; i++) for (let k = i + 1; k < floor.length; k++) {
    const a = floor[i]!, b = floor[k]!, ga = of(a)!.id, gb = of(b)!.id
    if (ga === gb) continue
    const x = box(a), y = box(b)
    const gap = Math.max(0, Math.max(x.x0, y.x0) - Math.min(x.x1, y.x1), Math.max(x.y0, y.y0) - Math.min(x.y1, y.y1))
    const key = [ga, gb].sort().join('+')
    if (gap < 0.4 && gap < (out.get(key)?.[2] ?? 9)) out.set(key, [ga, gb, r2(gap)])
  }
  return [...out.values()]
}
const anchorOf = (r: Rel) => String(r.facing ?? r.in_front_of ?? r.flank ?? r.over ?? r.above ?? r.around ?? (Array.isArray(r.beside) ? r.beside.join('/') : r.beside) ?? 'the room').replace('@', 'a ').replace('_', ' ')
/** A checker sentence with pieces by name instead of id. */
const plain = (m: string, pieces: Piece[], self: Piece) => [...pieces, self].sort((a, b) => b.id.length - a.id.length).reduce((t, p) => t.replaceAll(p.id, p === self ? 'it' : `the ${p.name}`), m)
function doorPoint(world: RoomWorld): Vec2 {
  const d = world.openings.find((o) => o.kind === 'door')
  return d ? onWall(world.room, d.wall, (d.from + d.to) / 2, 0.3) : [world.room.x, world.room.y]
}
const windowPoints = (world: RoomWorld): Vec2[] => world.openings.filter((o) => o.kind === 'window').map((o) => onWall(world.room, o.wall, (o.from + o.to) / 2, 0.3))
