/**
 * MEP services expander — what a room NEEDS, decided from what the room is for.
 *
 * This is the layer that makes Wright's drawings read as an architect's rather than a
 * decorator's. The resolver says "do the services"; this decides that a bedroom in Cairo
 * gets a split AC on an exterior wall, that a bathroom gets no general-purpose sockets, and
 * that a kitchen needs both a supply and a drain at the sink — none of which the user said,
 * and none of which a language model should be inventing coordinates for.
 *
 * It follows the standing rule exactly: **semantics may come from a model, coordinates never
 * do.** The brief comes from the user, the intent from the resolver, and every position here
 * is computed from the scene's own geometry.
 *
 * ── The Cairo assumptions, stated so they can be argued with ────────────────────────────
 * - **Cooling is not optional.** Summer design temperature is ~40 °C, so every habitable
 *   room (living, bedrooms) gets a split unit. Circulation and wet rooms do not.
 * - **Split units need an exterior wall** — the condenser has to reach outside. If a room
 *   has no exterior wall, the unit is skipped rather than placed somewhere impossible.
 * - **Wet rooms take no general sockets.** A bathroom gets one shaver/appliance point and
 *   nothing else; Egyptian practice keeps the washing machine in the kitchen or on the
 *   service balcony.
 * - **Density scales with area, not room count.** An 11 m open-plan living/dining needs more
 *   than a 12 m² bedroom, so socket and light counts are computed per m² against a floor.
 */
import type { Scene, ZoneNode, AnnotationKind } from './types'
import type { WaypointRegistry } from './waypoints'
import type { Exec } from './schemes'
import type { ToolCall } from './mutators'

/** One service requirement for one room, with the reasoning that produced it. The `why` is
 *  not decoration — it is what the chat narrates and what makes the sheet defensible. */
export interface ServiceNeed {
  kind: AnnotationKind
  count: number
  why: string
}

/** Rooms that people occupy for hours, and therefore must be cooled. */
const HABITABLE = new Set(['living', 'bedroom'])
/** Rooms with water. */
const WET = new Set(['kitchen', 'bathroom'])

/** Socket count: a per-category floor, plus one per N m² for the bigger rooms. Wet rooms are
 *  fixed and deliberately sparse. */
function outletCount(category: string, area: number): number {
  if (category === 'bathroom') return 1 // shaver / appliance point only
  if (category === 'kitchen') return Math.min(6, Math.max(4, Math.round(area / 4))) // worktop appliances
  if (category === 'hallway') return 1
  const base = category === 'living' ? 4 : 3
  return Math.min(8, Math.max(base, Math.round(area / 6)))
}

/** Ceiling light points: one per ~14 m², minimum one, so a long open-plan room gets a run
 *  rather than a single sad pendant. */
const lightCount = (area: number): number => Math.max(1, Math.round(area / 14))

/**
 * The services a room needs, from its category and size. Pure — no scene mutation, no
 * randomness — so the same plan always yields the same MEP design.
 */
export function servicesFor(zone: ZoneNode, area: number, hasExteriorWall: boolean): ServiceNeed[] {
  const c = zone.category
  const needs: ServiceNeed[] = []

  // Power. Every room gets light switching; socket density depends on use.
  const outlets = outletCount(c, area)
  if (outlets > 0) {
    needs.push({
      kind: 'add_outlet',
      count: outlets,
      why:
        c === 'bathroom'
          ? 'single shaver/appliance point — no general-purpose sockets in a wet room'
          : c === 'kitchen'
            ? 'worktop appliance points spread along the run'
            : `${outlets} points for a ${Math.round(area)} m² ${c}`,
    })
  }
  needs.push({
    kind: 'add_switch',
    count: c === 'hallway' ? 2 : 1,
    why: c === 'hallway' ? 'two-way switching — a corridor is entered from both ends' : 'switched at the door',
  })
  needs.push({
    kind: 'light_point',
    count: lightCount(area),
    why: `${lightCount(area)} ceiling point${lightCount(area) === 1 ? '' : 's'} for ${Math.round(area)} m²`,
  })

  // Cooling — the Cairo-specific call.
  if (HABITABLE.has(c)) {
    if (hasExteriorWall) {
      needs.push({ kind: 'ac_unit', count: 1, why: 'split unit on the exterior wall — Cairo summer design temperature ~40 °C' })
    } else {
      // Deliberately no unit rather than a unit somewhere impossible. The gap is honest and
      // shows up in the schedule, which is where a real coordination issue belongs.
      needs.push({ kind: 'ac_unit', count: 0, why: 'no exterior wall for a condenser — cooling to be coordinated' })
    }
  }

  // Water. Supply and drainage are separate services and both are needed at a fixture.
  if (WET.has(c)) {
    const fixtures = c === 'bathroom' ? 2 : 1 // bathroom: basin + WC/shower; kitchen: sink
    needs.push({ kind: 'plumbing_point', count: fixtures, why: c === 'bathroom' ? 'supply to basin and WC/shower' : 'hot and cold supply to the sink' })
    needs.push({ kind: 'drainage_point', count: fixtures, why: c === 'bathroom' ? 'WC soil connection and floor gully' : 'sink waste' })
  }

  return needs.filter((n) => n.count > 0)
}

/**
 * The waypoint key for a zone's region.
 *
 * buildWaypoints registers three keys per zone — `region:<category>`, `region:<zone.id>`
 * and `region:<name-slug>` — and only the id one is guaranteed unique. Category collides
 * whenever a flat has two bedrooms (the second silently overwrites the first), and the
 * slug depends on whatever the room happens to be called. Addressing by id is the only
 * form that reliably reaches THIS room.
 */
const regionKey = (zone: ZoneNode): string => `region:${zone.id}`

/**
 * The walls that physically bound a room.
 *
 * schemes.ts's regionWalls() finds walls by stepping along a surface normal and asking
 * whether it lands inside the room. That is the right test for furniture — a sofa needs the
 * wall to be FACING into the room — but it misses walls whose registered surface faces the
 * other way, and it misses long envelope walls whose midpoint is nowhere near the room. The
 * Kitchen in the demo flat resolved zero walls for exactly that reason, so it silently got
 * no sockets and no plumbing.
 *
 * Services only need to know which walls enclose the room, so this tests the geometry
 * directly: a wall bounds the room if it runs along one of the room's edges and overlaps it.
 */
function boundingWalls(scene: Scene, zone: ZoneNode, reg: WaypointRegistry): { name: string; wallId: string; exterior: boolean; len: number }[] {
  const [minX, minY, maxX, maxY] = zone.polygon.reduce(
    ([a, b, c, d], [x, y]) => [Math.min(a, x), Math.min(b, y), Math.max(c, x), Math.max(d, y)],
    [Infinity, Infinity, -Infinity, -Infinity],
  )
  const EPS = 0.08
  // A surface waypoint name per wall, so annotations can address the wall the way the
  // resolver would. Every wall has at least one.
  const nameOf = new Map<string, string>()
  for (const [name, surf] of Object.entries(reg.surfaces)) {
    if (!nameOf.has(surf.wallId)) nameOf.set(surf.wallId, name)
  }

  const out: { name: string; wallId: string; exterior: boolean; len: number }[] = []
  for (const w of scene.walls) {
    const [x1, y1] = w.start
    const [x2, y2] = w.end
    const vertical = Math.abs(x1 - x2) < EPS
    const horizontal = Math.abs(y1 - y2) < EPS
    let bounds = false
    if (vertical && (Math.abs(x1 - minX) < EPS || Math.abs(x1 - maxX) < EPS)) {
      // Runs along the room's left or right edge — does it overlap the room's height?
      bounds = Math.min(Math.max(y1, y2), maxY) - Math.max(Math.min(y1, y2), minY) > 0.3
    } else if (horizontal && (Math.abs(y1 - minY) < EPS || Math.abs(y1 - maxY) < EPS)) {
      bounds = Math.min(Math.max(x1, x2), maxX) - Math.max(Math.min(x1, x2), minX) > 0.3
    }
    if (!bounds) continue
    const name = nameOf.get(w.id)
    if (!name) continue
    out.push({ name, wallId: w.id, exterior: !!w.exterior, len: Math.hypot(x2 - x1, y2 - y1) })
  }
  // Longest first: the biggest wall is where the most points naturally go.
  return out.sort((a, b) => b.len - a.len)
}

export interface ServicesOutcome {
  ok: boolean
  /** One line per room for the chat, e.g. "Master Bedroom — 3 sockets, 1 switch, 1 light point, 1 AC unit". */
  lines: string[]
  /** Total annotations placed. */
  placed: number
  /** Coordination gaps worth saying out loud (a room that could not take an AC unit). */
  notes: string[]
}

/**
 * Design and place the services for every room in the scene.
 *
 * Wall-mounted points are distributed ACROSS the room's walls rather than stacked on one,
 * which is both how a real power plan looks and what makes the drawing readable. Positions
 * along each wall are spread evenly and deterministically.
 */
export function designServices(reg: WaypointRegistry, scene: Scene, areaOf: (z: ZoneNode) => number, exec: Exec): ServicesOutcome {
  const lines: string[] = []
  const notes: string[] = []
  let placed = 0

  for (const zone of scene.zones) {
    const regionName = regionKey(zone)
    const walls = boundingWalls(scene, zone, reg)
    if (!walls.length) continue

    const exteriorWalls = walls.filter((w) => w.exterior)
    const needs = servicesFor(zone, areaOf(zone), exteriorWalls.length > 0)
    if (!needs.length) continue

    const summary: string[] = []
    for (const need of needs) {
      const calls: ToolCall[] = []
      for (let i = 0; i < need.count; i++) {
        // AC goes on an exterior wall (condenser run); everything else spreads around the
        // room, longest wall first, wrapping when there are more points than walls.
        const ring = need.kind === 'ac_unit' ? exteriorWalls : walls
        const wall = ring[i % ring.length]
        // Spread along the wall: two points on one wall sit at 1/3 and 2/3, not both centred.
        const share = Math.floor(i / ring.length)
        const align = ring.length === 1 ? (need.count === 1 ? 0.5 : (i + 1) / (need.count + 1)) : share === 0 ? 0.5 : (share + 1) / 3

        calls.push({
          name: 'annotate_construction',
          arguments: {
            kind: need.kind,
            // Ceiling and floor points belong to the room, not a wall.
            at: need.kind === 'light_point' || need.kind === 'drainage_point'
              ? { ref: regionName }
              : { ref: wall.name, align: Math.max(0.1, Math.min(0.9, align)) },
            note: need.why,
          },
        })
      }
      const results = exec(calls)
      const ok = results.filter((r) => r.ok).length
      placed += ok
      if (ok) summary.push(`${ok} ${label(need.kind, ok)}`)
    }

    if (summary.length) lines.push(`${zone.name} — ${summary.join(', ')}`)
    const gap = needs.find((n) => n.count === 0)
    if (gap) notes.push(`${zone.name}: ${gap.why}`)
  }

  // The gaps a real coordinator would raise, surfaced rather than swallowed.
  for (const zone of scene.zones) {
    const walls = boundingWalls(scene, zone, reg)
    if (!walls.length) continue
    const hasExterior = walls.some((w) => w.exterior)
    if (HABITABLE.has(zone.category) && !hasExterior) {
      notes.push(`${zone.name}: no exterior wall — AC condenser route to be coordinated`)
    }
  }

  return { ok: placed > 0, lines, placed, notes: [...new Set(notes)] }
}

function label(kind: AnnotationKind, n: number): string {
  const one = n === 1
  switch (kind) {
    case 'add_outlet': return one ? 'socket' : 'sockets'
    case 'add_switch': return one ? 'switch' : 'switches'
    case 'light_point': return one ? 'light point' : 'light points'
    case 'ac_unit': return one ? 'AC unit' : 'AC units'
    case 'plumbing_point': return one ? 'water point' : 'water points'
    case 'drainage_point': return one ? 'drain' : 'drains'
    default: return kind
  }
}
