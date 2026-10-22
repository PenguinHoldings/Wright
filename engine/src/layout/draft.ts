/**
 * Your plan (docs/archive/REWORK.md §4): a drawn apartment is a small draft — rectangles with a type, plus
 * doors and windows on their walls. `planFromDraft` turns it into a full Plan with auto-furnished
 * layouts; `suggestOpenings` proposes doors and windows the way Egyptian units are laid out, so
 * drawing rooms is most of the work. Designs carry the draft (compact), never the generated plan.
 */
import { buildWalls, placeOpenings, planArea, wallLength } from '../geometry'
import { PlanDraft, type Opening, type Plan, type RoomType } from '../types'
import { registerPlan } from '../data'
import { autoLayout, withRoomChoices } from './auto'

export interface DraftIssue { room?: string; message: string }

const hash = (s: string) => {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return (h >>> 0).toString(36)
}

const r2 = (n: number) => Math.round(n * 100) / 100
const PUBLIC: readonly RoomType[] = ['reception', 'living', 'entrance', 'corridor']
const HABITABLE: readonly RoomType[] = ['reception', 'living', 'master', 'bedroom', 'kitchen']

/** Problems a person must fix before the plan can be designed (plain words). */
export function validateDraft(draft: PlanDraft): DraftIssue[] {
  const issues: DraftIssue[] = []
  const { rooms } = draft
  for (let i = 0; i < rooms.length; i++) {
    const a = rooms[i]!
    if (a.w < 0.9 || a.h < 0.9) issues.push({ room: a.id, message: `${a.name} is too small (under 90 cm on a side).` })
    for (let j = i + 1; j < rooms.length; j++) {
      const b = rooms[j]!
      const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)
      const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)
      if (ox > 0.02 && oy > 0.02) issues.push({ room: a.id, message: `${a.name} overlaps ${b.name}.` })
    }
  }
  if (new Set(rooms.map((r) => r.id)).size !== rooms.length) issues.push({ message: 'Two rooms share an id.' })
  const walls = buildWalls({ rooms })
  try {
    placeOpenings({ ...toPlanShell(draft), openings: draft.openings }, walls)
  } catch (err) {
    issues.push({ message: (err as Error).message.replace(/Opening (\S+)/, 'Door or window $1') })
  }
  // Every room must be reachable from the front door through doors.
  const entry = draft.openings.find((o) => o.type === 'door' && walls.some((w) => w.exterior && onWall(o.at, w)))
  if (!entry) issues.push({ message: 'Add a front door on an outside wall.' })
  else {
    const reach = reachable(draft, walls, entry)
    for (const r of rooms) if (!reach.has(r.id)) issues.push({ room: r.id, message: `${r.name} has no door.` })
  }
  return issues
}

function onWall(p: [number, number], w: { start: [number, number]; end: [number, number] }) {
  const h = w.start[1] === w.end[1]
  return h ? Math.abs(p[1] - w.start[1]) < 0.01 && p[0] > w.start[0] - 0.01 && p[0] < w.end[0] + 0.01
    : Math.abs(p[0] - w.start[0]) < 0.01 && p[1] > w.start[1] - 0.01 && p[1] < w.end[1] + 0.01
}

function reachable(draft: PlanDraft, walls: ReturnType<typeof buildWalls>, entry: Opening): Set<string> {
  const doorWalls = draft.openings.filter((o) => o.type === 'door').map((o) => walls.find((w) => onWall(o.at, w))).filter(Boolean)
  const start = walls.find((w) => onWall(entry.at, w))!.rooms
  const seen = new Set<string>(start)
  let grew = true
  while (grew) {
    grew = false
    for (const w of doorWalls) {
      if (w!.rooms.length < 2) continue
      const [a, b] = w!.rooms as [string, string]
      if (seen.has(a) !== seen.has(b)) { seen.add(a); seen.add(b); grew = true }
    }
  }
  return seen
}

/** Which neighbour a room's one door should open to, most preferred first. */
const DOOR_TO: Partial<Record<RoomType, RoomType[]>> = {
  master: ['corridor', 'entrance', 'living', 'reception'],
  bedroom: ['corridor', 'entrance', 'living', 'reception'],
  bath: ['master', 'corridor', 'entrance', 'bedroom', 'living'],
  guest_wc: ['entrance', 'corridor', 'reception', 'living'],
  kitchen: ['corridor', 'entrance', 'living', 'reception'],
  utility: ['kitchen', 'corridor', 'entrance'],
}

/**
 * Doors and windows as a first draft: a front door into the entrance (or reception), an archway
 * between public rooms, one door per private room to its best neighbour (en-suite baths open to
 * the master), and a window on the longest outside wall of every habitable room.
 */
export function suggestOpenings(draft: Pick<PlanDraft, 'rooms'>): Opening[] {
  const rooms = draft.rooms
  const walls = buildWalls({ rooms })
  const out: Opening[] = []
  const used = new Set<string>()
  const addOn = (wall: (typeof walls)[number], id: string, type: 'door' | 'window', width: number, where: 'centre' | 'end', height: number, sill: number) => {
    const len = wallLength(wall)
    if (len < width + 0.2) return false
    const t = where === 'centre' ? len / 2 : 0.15 + width / 2
    const horizontal = wall.start[1] === wall.end[1]
    const at: [number, number] = horizontal ? [r2(wall.start[0] + t), wall.start[1]] : [wall.start[0], r2(wall.start[1] + t)]
    out.push({ id, type, at, width, height, sill })
    return true
  }
  const between = (a: string, b: string) => walls.filter((w) => w.rooms.length === 2 && w.rooms.includes(a) && w.rooms.includes(b)).sort((x, y) => wallLength(y) - wallLength(x))[0]

  // Front door.
  const front = rooms.find((r) => r.type === 'entrance') ?? rooms.find((r) => r.type === 'reception') ?? rooms[0]!
  const frontWall = walls.filter((w) => w.exterior && w.rooms[0] === front.id).sort((a, b) => wallLength(b) - wallLength(a))[0]
  if (frontWall) addOn(frontWall, 'entry', 'door', 1.0, 'centre', 2.2, 0)

  // Public rooms open to each other (wide openings read as archways).
  const pub = rooms.filter((r) => PUBLIC.includes(r.type))
  for (let i = 0; i < pub.length; i++) for (let j = i + 1; j < pub.length; j++) {
    const w = between(pub[i]!.id, pub[j]!.id)
    if (!w) continue
    const wide = pub[i]!.type !== 'corridor' && pub[j]!.type !== 'corridor' && wallLength(w) >= 2.2
    if (addOn(w, `${pub[i]!.id}-${pub[j]!.id}`, 'door', wide ? 1.6 : 0.9, 'centre', 2.2, 0)) used.add(`${pub[i]!.id}|${pub[j]!.id}`)
  }

  // Private rooms: one door each, to the most fitting neighbour.
  for (const r of rooms) {
    // A bath opens into the master only when it is the master's (named so); otherwise the corridor.
    const ensuite = r.type === 'bath' && /master|en.?suite/i.test(r.name)
    const prefs = r.type === 'bath' && !ensuite ? ['corridor', 'entrance', 'living', 'reception', 'master', 'bedroom'] as RoomType[] : DOOR_TO[r.type]
    if (!prefs) continue
    const neighbours = rooms.filter((n) => n.id !== r.id && between(r.id, n.id))
    const target = [...neighbours].sort((a, b) => rank(prefs, a.type) - rank(prefs, b.type))[0]
    if (!target || rank(prefs, target.type) === 99) continue
    // An en-suite bath only if the master is its neighbour; otherwise the bath opens elsewhere.
    const w = between(r.id, target.id)!
    addOn(w, `${target.id}-${r.id}`, 'door', r.type === 'bath' || r.type === 'guest_wc' ? 0.8 : 0.9, 'end', 2.2, 0)
  }

  // Windows on the longest outside wall of habitable rooms; small high ones for baths.
  for (const r of rooms) {
    const ext = walls.filter((w) => w.exterior && w.rooms[0] === r.id && !(frontWall && w.id === frontWall.id)).sort((a, b) => wallLength(b) - wallLength(a))[0]
    if (!ext) continue
    if (HABITABLE.includes(r.type)) {
      const len = wallLength(ext)
      const width = r2(Math.min(r.type === 'kitchen' ? 1.4 : 2.4, Math.max(0.8, len * 0.45)))
      addOn(ext, `${r.id}-window`, 'window', width, 'centre', r.type === 'kitchen' ? 1.1 : 1.6, r.type === 'kitchen' ? 1.1 : 0.7)
    } else if (r.type === 'bath' || r.type === 'guest_wc') {
      addOn(ext, `${r.id}-window`, 'window', 0.6, 'centre', 0.6, 1.6)
    }
  }
  return out
}

const rank = (prefs: RoomType[], t: RoomType) => (prefs.includes(t) ? prefs.indexOf(t) : 99)

function toPlanShell(draft: PlanDraft): Plan {
  const bedrooms = draft.rooms.filter((r) => r.type === 'master' || r.type === 'bedroom').length
  const baths = draft.rooms.filter((r) => r.type === 'bath' || r.type === 'guest_wc').length
  const area = planArea(draft)
  return {
    id: `custom-${hash(JSON.stringify(draft))}`,
    name: draft.name,
    summary: `${Math.round(area)} m² · ${bedrooms} bedroom${bedrooms === 1 ? '' : 's'}, ${baths} bath${baths === 1 ? '' : 's'} · drawn by you`,
    bedrooms,
    wallHeight: draft.wallHeight,
    rooms: draft.rooms,
    openings: draft.openings,
    layouts: {},
  }
}

/** The full Plan for a draft: geometry as drawn, every room auto-furnished. */
export function planFromDraft(input: PlanDraft): Plan {
  const draft = PlanDraft.parse(input)
  const shell = toPlanShell(draft)
  const layouts = Object.fromEntries(draft.rooms.map((r) => [r.id, [autoLayout(shell, r)]]))
  return withRoomChoices({ ...shell, layouts })
}

const expanded = new Map<string, Plan>()

/**
 * Make a design's drawn plan known to the engine (idempotent). Every entry point that takes a
 * Design calls this, so a saved or shared design with a drawn plan just works.
 */
export function ensurePlan(d: { plan: string; customPlan?: PlanDraft }): void {
  if (!d.customPlan) return
  const key = JSON.stringify(d.customPlan)
  let p = expanded.get(key)
  if (!p) {
    p = planFromDraft(d.customPlan)
    expanded.set(key, p)
  }
  registerPlan(p)
}

/** Register a draft's plan and return its id (for starting a design on it). */
export function registerDraft(draft: PlanDraft): string {
  const p = planFromDraft(draft)
  expanded.set(JSON.stringify(PlanDraft.parse(draft)), p)
  return registerPlan(p).id
}
