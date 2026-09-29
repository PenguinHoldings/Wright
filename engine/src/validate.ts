/**
 * Data validation — every look, plan and option must be complete and physically sane.
 * A problem here is a build error, never something the model improvises around.
 */
import { buildWalls, doorSwing, footprint, insideRoom, overlapArea, placeOpenings, roomAt, type Box } from './geometry'
import { GRADES, PROGRAM_SLOTS, ROOM_SLOTS, SIZED_SLOTS, SLOTS, SURFACES, TUCKS, type CatalogEntry, type Look, type Plan, type Slot, type SlotPlacement } from './types'

export interface Issue { where: string; message: string }

/** Does a furniture option fit a placement envelope? Wall/ceiling pieces only check width. */
export function fitsEnvelope(e: CatalogEntry, p: Pick<SlotPlacement, 'envelope' | 'slot'>): boolean {
  if (!e.dims || SIZED_SLOTS.includes(p.slot)) return true
  const wallMounted = p.slot === 'wall_art' || p.slot === 'bath_mirror'
  return e.dims.w <= p.envelope.w + 1e-6 && (wallMounted || e.dims.d <= p.envelope.d + 1e-6)
}

export function validateLook(look: Look, catalog: Map<string, CatalogEntry>): Issue[] {
  const issues: Issue[] = []
  for (const surface of SURFACES) {
    for (const grade of GRADES) {
      const ids = look.finishes[surface]?.[grade] ?? []
      if (!ids.length) issues.push({ where: `${look.id}.${surface}.${grade}`, message: 'no finish options' })
      for (const id of ids) {
        const e = catalog.get(id)
        if (!e) issues.push({ where: id, message: 'missing catalog entry' })
        else if (e.kind !== 'finish' || e.category !== surface || e.grade !== grade) issues.push({ where: id, message: 'wrong kind/category/grade' })
        else if (!e.material) issues.push({ where: id, message: 'finish without material' })
      }
    }
  }
  for (const slot of SLOTS) {
    for (const grade of GRADES) {
      const ids = look.furniture[slot]?.[grade] ?? []
      if (!ids.length) issues.push({ where: `${look.id}.${slot}.${grade}`, message: 'no furniture options' })
      for (const id of ids) {
        const e = catalog.get(id)
        if (!e) issues.push({ where: id, message: 'missing catalog entry' })
        else if (e.kind !== 'furniture' || e.category !== slot || e.grade !== grade) issues.push({ where: id, message: 'wrong kind/category/grade' })
        else if (!e.model || !e.dims) issues.push({ where: id, message: 'furniture without model/dims' })
      }
    }
  }
  return issues
}

/**
 * `requireAllSlots: false` for auto-furnished plans: a small room may honestly leave a slot out
 * (no dining table in a 3 m reception); everything that is placed must still be valid.
 */
export function validatePlan(plan: Plan, { requireAllSlots = true }: { requireAllSlots?: boolean } = {}): Issue[] {
  const issues: Issue[] = []
  // Rooms must not overlap.
  for (let i = 0; i < plan.rooms.length; i++) {
    for (let j = i + 1; j < plan.rooms.length; j++) {
      const a = plan.rooms[i]!
      const b = plan.rooms[j]!
      const box = (r: typeof a): Box => ({ x0: r.x, x1: r.x + r.w, y0: r.y, y1: r.y + r.h })
      if (overlapArea(box(a), box(b)) > 1e-6) issues.push({ where: `${plan.id}.${a.id}`, message: `overlaps ${b.id}` })
    }
  }
  const walls = buildWalls(plan)
  let openings: ReturnType<typeof placeOpenings> = []
  try {
    openings = placeOpenings(plan, walls)
  } catch (err) {
    issues.push({ where: plan.id, message: (err as Error).message })
  }
  const swings = openings.filter((o) => o.type === 'door').flatMap((o) => doorSwing(o, walls.find((w) => w.id === o.wallId)!))

  for (const room of plan.rooms) {
    const variants = plan.layouts[room.id]
    if (!variants?.length) { issues.push({ where: `${plan.id}.${room.id}`, message: 'no layout' }); continue }
    const required = ROOM_SLOTS[room.type] as readonly Slot[]
    // Programme slots (a reading chair in the master) may appear, but are never required.
    const allowed = new Set<Slot>([...required, ...(PROGRAM_SLOTS[room.type] ?? [])])
    for (const v of variants) {
      const where = `${plan.id}.${room.id}.${v.id}`
      const floorBoxes: { slot: Slot; box: Box }[] = []
      for (const p of v.placements) {
        if (!allowed.has(p.slot)) issues.push({ where, message: `slot ${p.slot} not allowed in ${room.type}` })
        if (roomAt(plan, p.at)?.id !== room.id) issues.push({ where, message: `${p.slot} centre is outside the room` })
        const box = footprint(p.at, p.rot, p.envelope.w, p.envelope.d)
        if (!insideRoom(box, room)) issues.push({ where, message: `${p.slot} envelope leaves the room` })
        const onFloor = p.elevation === 0 && p.slot !== 'rug' && p.slot !== 'pendant'
        if (onFloor) {
          for (const s of swings) if (overlapArea(box, s) > 0.02) issues.push({ where, message: `${p.slot} blocks a door swing` })
          for (const other of floorBoxes) {
            const tucked = TUCKS.some(([a, b]) => (a === p.slot && b === other.slot) || (b === p.slot && a === other.slot))
            if (!tucked && overlapArea(box, other.box) > 0.01) issues.push({ where, message: `${p.slot} collides with ${other.slot}` })
          }
          floorBoxes.push({ slot: p.slot, box })
        }
      }
      if (requireAllSlots) for (const slot of required) {
        if (!v.placements.some((p) => p.slot === slot)) issues.push({ where, message: `slot ${slot} has no placement` })
      }
    }
  }
  return issues
}

/** For every look × grade × placement, at least one option must fit the envelope. */
export function validateFit(looks: readonly Look[], plans: readonly Plan[], catalog: Map<string, CatalogEntry>): Issue[] {
  const issues: Issue[] = []
  for (const look of looks) {
    for (const plan of plans) {
      for (const [roomId, variants] of Object.entries(plan.layouts)) {
        for (const v of variants) {
          for (const p of v.placements) {
            for (const grade of GRADES) {
              const options = look.furniture[p.slot][grade].map((id) => catalog.get(id)!).filter(Boolean)
              const fitting = options.filter((e) => fitsEnvelope(e, p))
              if (!fitting.length) {
                issues.push({ where: `${look.id}/${plan.id}.${roomId}.${p.slot}.${grade}`, message: `no option fits ${p.envelope.w}×${p.envelope.d} (have ${options.map((e) => `${e.dims?.w}×${e.dims?.d}`).join(', ')})` })
              }
            }
          }
        }
      }
    }
  }
  return issues
}
