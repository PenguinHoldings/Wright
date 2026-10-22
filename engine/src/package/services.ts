/**
 * The services layer (docs/archive/REWORK.md §5): electrical, AC, data and plumbing points placed by Egyptian
 * practice around the actual furniture and fixtures of the design. Schematic — every drawing that
 * uses it is stamped "engineer to certify" — but specific enough to price and to set out on site.
 *
 * Heights (to centre, above finished floor) follow common Cairo practice: sockets 0.35 m, counter
 * sockets 1.1 m, switches 1.1 m, AC indoor units 2.2 m, bedside sockets 0.6 m.
 */
import { planGeometry } from '../geometry'
import type { ResolvedDesign, ResolvedRoom } from '../resolve'
import { BEDROOMS, WET_ROOMS, type Vec2 } from '../types'

export type PointKind =
  | 'light' | 'pendant' | 'spot' | 'cove' | 'wall_light'
  | 'socket' | 'socket_counter' | 'socket_appliance' | 'cooker' | 'shaver'
  | 'switch' | 'data' | 'tv' | 'ac' | 'panel' | 'heater'
  | 'wc' | 'basin' | 'shattaf' | 'shower' | 'floor_drain' | 'sink' | 'dishwasher' | 'washer'

export type ServiceTrade = 'electrical' | 'plumbing' | 'ac'

export interface ServicePoint {
  id: string
  kind: PointKind
  trade: ServiceTrade
  roomId: string
  at: Vec2
  /** Height of the point above finished floor, metres (ceiling points: the ceiling height). */
  height: number
  label: string
  /** Extra data: AC capacity (HP), cove length (m), circuit amps. */
  meta?: Record<string, number>
}

export const POINT_LABEL: Record<PointKind, string> = {
  light: 'Ceiling light point', pendant: 'Pendant point', spot: 'Recessed spot', cove: 'Cove LED run', wall_light: 'Wall light',
  socket: 'Double socket', socket_counter: 'Counter socket (double)', socket_appliance: 'Appliance socket', cooker: 'Cooker point 32 A', shaver: 'Shaver / mirror socket',
  switch: 'Light switch', data: 'Data point', tv: 'TV / satellite point', ac: 'AC point (split unit)', panel: 'Distribution board', heater: 'Water heater point',
  wc: 'WC (supply + soil)', basin: 'Basin (hot, cold, waste)', shattaf: 'Shattaf (cold)', shower: 'Shower (hot, cold)', floor_drain: 'Floor drain',
  sink: 'Kitchen sink (hot, cold, waste)', dishwasher: 'Dishwasher (cold, waste)', washer: 'Washing machine (cold, waste)',
}
const TRADE: Record<PointKind, ServiceTrade> = {
  light: 'electrical', pendant: 'electrical', spot: 'electrical', cove: 'electrical', wall_light: 'electrical', socket: 'electrical',
  socket_counter: 'electrical', socket_appliance: 'electrical', cooker: 'electrical', shaver: 'electrical', switch: 'electrical',
  data: 'electrical', tv: 'electrical', panel: 'electrical', heater: 'electrical', ac: 'ac',
  wc: 'plumbing', basin: 'plumbing', shattaf: 'plumbing', shower: 'plumbing', floor_drain: 'plumbing', sink: 'plumbing',
  dishwasher: 'plumbing', washer: 'plumbing',
}

/** Split-unit capacity by room area (Cairo rule of thumb, west/south exposure assumed). */
export function acCapacity(m2: number): number {
  if (m2 <= 14) return 1.5
  if (m2 <= 20) return 2.25
  if (m2 <= 30) return 3
  return 5
}

const r2 = (n: number) => Math.round(n * 100) / 100

/** A point on the wall nearest to `p`, pulled 5 cm into the room. */
function onWall(room: ResolvedRoom['room'], p: Vec2): Vec2 {
  const { x, y, w, h } = room
  const d = [p[1] - y, y + h - p[1], p[0] - x, x + w - p[0]]
  const i = d.indexOf(Math.min(...d))
  const q: Vec2 = i === 0 ? [p[0], y + 0.05] : i === 1 ? [p[0], y + h - 0.05] : i === 2 ? [x + 0.05, p[1]] : [x + w - 0.05, p[1]]
  return [r2(Math.min(x + w - 0.05, Math.max(x + 0.05, q[0]))), r2(Math.min(y + h - 0.05, Math.max(y + 0.05, q[1])))]
}

export function servicePoints(r: ResolvedDesign): ServicePoint[] {
  const out: ServicePoint[] = []
  const { walls, openings } = planGeometry(r.plan)
  const H = r.plan.wallHeight
  const add = (roomId: string, kind: PointKind, at: Vec2, height: number, meta?: Record<string, number>) => {
    out.push({ id: `${roomId}.${kind}.${out.filter((p) => p.roomId === roomId && p.kind === kind).length + 1}`, kind, trade: TRADE[kind], roomId, at: [r2(at[0]), r2(at[1])], height, label: POINT_LABEL[kind], ...(meta ? { meta } : {}) })
  }

  // The distribution board goes in the entrance (or the first room the front door opens into).
  const front = openings.find((o) => o.type === 'door' && walls.find((w) => w.id === o.wallId)?.exterior)
  const entrance = r.rooms.find((x) => x.room.type === 'entrance') ?? r.rooms.find((x) => front && walls.find((w) => w.id === front.wallId)?.rooms.includes(x.room.id)) ?? r.rooms[0]!
  add(entrance.room.id, 'panel', onWall(entrance.room, front ? [front.at[0] + 0.8, front.at[1]] : [entrance.room.x, entrance.room.y]), 1.6)

  for (const x of r.rooms) {
    const { room } = x
    const id = room.id
    const c: Vec2 = [room.x + room.w / 2, room.y + room.h / 2]
    const area = room.w * room.h
    const place = (slot: string) => x.layout.placements.filter((p) => p.slot === slot)
    const ceilingText = `${x.finishes.ceiling?.name ?? ''} ${x.finishes.ceiling?.description ?? ''}`.toLowerCase()

    // Switches: inside each door of the room, on the wall 20 cm beside the frame.
    for (const o of openings) {
      const wall = walls.find((w) => w.id === o.wallId)!
      if (o.type !== 'door' || !wall.rooms.includes(id)) continue
      const horizontal = wall.start[1] === wall.end[1]
      const side: Vec2 = horizontal ? [o.at[0] + o.width / 2 + 0.2, o.at[1]] : [o.at[0], o.at[1] + o.width / 2 + 0.2]
      add(id, 'switch', onWall(room, side), 1.1)
    }

    // Light: a centre point everywhere; pendants over dining tables and master beds; coves and a
    // grid of spots where the ceiling is specified with them.
    const pendants = place('pendant')
    if (pendants.length) for (const p of pendants) add(id, 'pendant', p.at, H)
    else add(id, 'light', c, H)
    if (/cove|shadow-gap|floating|glow|linear|concealed|trimless|indirect/.test(ceilingText) && !WET_ROOMS.includes(room.type)) {
      add(id, 'cove', c, H, { length: r2(2 * (room.w + room.h) - 0.4) })
    }
    if (/spot|trimless/.test(ceilingText) || (x.grade !== 'lux' && ['reception', 'living', 'kitchen'].includes(room.type))) {
      const nx = Math.max(1, Math.round(room.w / 1.6))
      const ny = Math.max(1, Math.round(room.h / 1.6))
      for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
        if (nx * ny > 12) break
        add(id, 'spot', [room.x + (room.w * (i + 0.5)) / nx, room.y + (room.h * (j + 0.5)) / ny], H)
      }
    }

    // Sockets by furniture: bedsides, desks, sofa ends, media walls; then one per ~4 m of wall.
    for (const bed of place('bed')) {
      // The headboard is on the wall behind the bed (its heading faces away from it); a socket
      // (and in the master a reading light) 25 cm beyond each side of the headboard.
      const rot = ((Math.round(bed.rot) % 360) + 360) % 360
      const half = bed.envelope.w / 2 + 0.25
      const sides: Vec2[] = rot === 0 ? [[bed.at[0] - half, room.y], [bed.at[0] + half, room.y]]
        : rot === 180 ? [[bed.at[0] - half, room.y + room.h], [bed.at[0] + half, room.y + room.h]]
          : rot === 90 ? [[room.x, bed.at[1] - half], [room.x, bed.at[1] + half]]
            : [[room.x + room.w, bed.at[1] - half], [room.x + room.w, bed.at[1] + half]]
      for (const s of sides) {
        const w = onWall(room, s)
        add(id, 'socket', w, 0.6)
        if (room.type === 'master') add(id, 'wall_light', w, 1.4)
      }
      add(id, 'switch', onWall(room, sides[0]!), 0.9) // the two-way switch by the bed
    }
    for (const desk of place('desk')) { add(id, 'socket', onWall(room, desk.at), 0.85); add(id, 'data', onWall(room, desk.at), 0.85) }
    for (const media of [...place('media_unit'), ...place('sideboard').slice(0, room.type === 'reception' ? 1 : 0)]) {
      const w = onWall(room, media.at)
      add(id, 'tv', w, 1.1); add(id, 'data', w, 1.1); add(id, 'socket', w, 0.35); add(id, 'socket', w, 1.1)
    }
    for (const sofa of place('sofa')) add(id, 'socket', onWall(room, sofa.at), 0.35)
    if (!WET_ROOMS.includes(room.type) && room.type !== 'kitchen') {
      const general = Math.max(1, Math.floor((2 * (room.w + room.h)) / 4) - out.filter((p) => p.roomId === id && p.kind === 'socket').length)
      const perimeter: Vec2[] = [[room.x + room.w / 2, room.y], [room.x + room.w, room.y + room.h / 2], [room.x + room.w / 2, room.y + room.h], [room.x, room.y + room.h / 2]]
      for (let i = 0; i < general && room.type !== 'corridor'; i++) add(id, 'socket', onWall(room, perimeter[i % 4]!), 0.35)
    }

    // AC: a split unit in every habitable room, high on the wall opposite the window.
    if ([...BEDROOMS, 'reception', 'living'].includes(room.type)) {
      const units = room.type === 'reception' && area > 40 ? 2 : 1
      for (let i = 0; i < units; i++) {
        const at: Vec2 = units === 2 ? [room.x + room.w * (i === 0 ? 0.25 : 0.75), room.y + room.h] : [c[0], room.y + room.h]
        add(id, 'ac', onWall(room, at), 2.2, { hp: acCapacity(area / units) })
      }
    }

    // Kitchen: counter sockets every 1.2 m of base run, appliance points, cooker, sink, dishwasher.
    if (room.type === 'kitchen') {
      const runs = x.layout.fixtures.filter((f) => f.kind === 'kitchen_base')
      const total = runs.reduce((s, f) => s + f.w, 0)
      for (const f of runs) {
        const n = Math.max(1, Math.floor(f.w / 1.2))
        for (let i = 0; i < n; i++) add(id, 'socket_counter', onWall(room, f.at), 1.1)
      }
      const main = runs[0]
      if (main) {
        add(id, 'sink', onWall(room, main.at), 0.5)
        add(id, 'dishwasher', onWall(room, main.at), 0.3)
        add(id, 'socket_appliance', onWall(room, main.at), 0.3) // dishwasher
        add(id, 'cooker', onWall(room, runs[1]?.at ?? main.at), 0.6, { amps: 32 })
        add(id, 'socket_appliance', onWall(room, runs[1]?.at ?? main.at), 2.0) // hood
      }
      add(id, 'socket_appliance', onWall(room, [room.x + 0.4, room.y + room.h - 0.4]), 0.35) // fridge
      if (total > 0) add(id, 'heater', onWall(room, main?.at ?? c), 1.8)
    }

    // Wet rooms: WC + shattaf, basin, shower + drain, heater, mirror socket.
    if (WET_ROOMS.includes(room.type)) {
      const vanity = place('vanity')[0]
      const basinAt = vanity ? onWall(room, vanity.at) : onWall(room, c)
      add(id, 'basin', basinAt, 0.55)
      add(id, 'shaver', basinAt, 1.5)
      const far: Vec2 = [room.x + room.w - 0.4, room.y + room.h - 0.4]
      add(id, 'wc', onWall(room, far), 0.2)
      add(id, 'shattaf', onWall(room, far), 0.5)
      if (room.type === 'bath') {
        const shower: Vec2 = [room.x + 0.5, room.y + room.h - 0.5]
        add(id, 'shower', onWall(room, shower), 1.1)
        add(id, 'floor_drain', shower, 0)
        add(id, 'heater', onWall(room, shower), 2.0)
      } else add(id, 'floor_drain', c, 0)
    }
  }

  // Laundry: the utility room, else the kitchen, else the largest bathroom.
  const laundry = r.rooms.find((x) => x.room.type === 'utility') ?? r.rooms.find((x) => x.room.type === 'kitchen') ?? r.rooms.filter((x) => x.room.type === 'bath').sort((a, b) => b.room.w * b.room.h - a.room.w * a.room.h)[0]
  if (laundry) {
    const at = onWall(laundry.room, [laundry.room.x + laundry.room.w - 0.4, laundry.room.y + 0.4])
    out.push({ id: `${laundry.room.id}.washer.1`, kind: 'washer', trade: 'plumbing', roomId: laundry.room.id, at, height: 0.5, label: POINT_LABEL.washer })
    out.push({ id: `${laundry.room.id}.socket_appliance.laundry`, kind: 'socket_appliance', trade: 'electrical', roomId: laundry.room.id, at, height: 1.2, label: `${POINT_LABEL.socket_appliance} (washer)` })
  }
  return out
}

/** Point counts by kind (for the bill of quantities and checklists). */
export function countPoints(points: ServicePoint[]): Partial<Record<PointKind, number>> {
  const out: Partial<Record<PointKind, number>> = {}
  for (const p of points) out[p.kind] = (out[p.kind] ?? 0) + 1
  return out
}
