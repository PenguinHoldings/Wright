/**
 * Resolve a Design (a few choices) into concrete, validated choices for every room.
 *
 * Precedence per room and surface: room override → whole-home override → the look's default
 * (first option) at the room's effective grade. Overrides must be options the look offers at
 * that grade; anything else is ignored and reported, never silently kept.
 */
import { entry, look as getLook, plan as getPlan } from './data'
import { fitsEnvelope } from './validate'
import {
  BEDROOMS, CIRCULATION, ROOM_SLOTS, SIZED_SLOTS, WET_ROOMS,
  type CatalogEntry, type Design, type Grade, type LayoutVariant, type Look, type Plan, type Room,
  type RoomType, type Slot, type Surface,
} from './types'

/** Which surfaces a room type carries. `doors` is whole-home and handled separately. */
export function surfacesFor(type: RoomType): Surface[] {
  if (WET_ROOMS.includes(type)) return ['bath_walls', 'bath_floor', 'bath_fittings', 'ceiling']
  const floor: Surface = BEDROOMS.includes(type) ? 'bedroom_floor' : 'floor'
  const base: Surface[] = [floor, 'walls', 'ceiling']
  if (type === 'kitchen') base.push('kitchen_fronts', 'kitchen_counter', 'kitchen_backsplash')
  return base
}

export const slotsFor = (type: RoomType): readonly Slot[] => ROOM_SLOTS[type] as readonly Slot[]

export interface ResolvedRoom {
  room: Room
  grade: Grade
  layout: LayoutVariant
  finishes: Partial<Record<Surface, CatalogEntry>>
  furniture: Partial<Record<Slot, CatalogEntry>>
}

export interface ResolvedDesign {
  design: Design
  plan: Plan
  look: Look
  rooms: ResolvedRoom[]
  doors: CatalogEntry
  /** Overrides that were ignored because they don't belong to the look/grade or don't fit. */
  warnings: string[]
}

export function effectiveGrade(design: Design, roomId: string): Grade {
  return design.rooms[roomId]?.grade ?? design.grade
}

/** Options for a finish surface at a grade. */
export function finishOptions(look: Look, surface: Surface, grade: Grade): CatalogEntry[] {
  return look.finishes[surface][grade].map(entry)
}

/** Options for a furniture slot at a grade, filtered to those that fit every placement in the layout. */
export function furnitureOptions(look: Look, slot: Slot, grade: Grade, layout?: LayoutVariant): CatalogEntry[] {
  const all = look.furniture[slot][grade].map(entry)
  if (!layout) return all
  const placements = layout.placements.filter((p) => p.slot === slot)
  return all.filter((e) => placements.every((p) => fitsEnvelope(e, p)))
}

export function layoutFor(plan: Plan, roomId: string, layoutId?: string): LayoutVariant {
  const variants = plan.layouts[roomId]
  if (!variants?.length) throw new Error(`No layout for room ${roomId}`)
  return variants.find((v) => v.id === layoutId) ?? variants[0]!
}

export function resolveDesign(design: Design): ResolvedDesign {
  const plan = getPlan(design.plan)
  const look = getLook(design.look)
  const warnings: string[] = []

  const rooms = plan.rooms.map((room): ResolvedRoom => {
    const choice = design.rooms[room.id]
    const grade = effectiveGrade(design, room.id)
    const layout = layoutFor(plan, room.id, choice?.layout)
    if (choice?.layout && layout.id !== choice.layout) warnings.push(`${room.id}: unknown layout ${choice.layout}`)

    const finishes: ResolvedRoom['finishes'] = {}
    for (const surface of surfacesFor(room.type)) {
      const options = finishOptions(look, surface, grade)
      const wanted = choice?.finishes?.[surface] ?? design.finishes[surface]
      const picked = wanted ? options.find((o) => o.id === wanted) : undefined
      if (wanted && !picked) warnings.push(`${room.id}.${surface}: ${wanted} is not a ${grade} option in ${look.name}`)
      finishes[surface] = picked ?? options[0]!
    }

    const furniture: ResolvedRoom['furniture'] = {}
    if (!CIRCULATION.includes(room.type) || room.type === 'entrance') {
      for (const slot of slotsFor(room.type)) {
        if (!layout.placements.some((p) => p.slot === slot)) continue
        const options = furnitureOptions(look, slot, grade, layout)
        const all = look.furniture[slot][grade]
        const wanted = choice?.furniture?.[slot]
        const picked = wanted ? options.find((o) => o.id === wanted) : undefined
        if (wanted && !picked) {
          warnings.push(all.includes(wanted)
            ? `${room.id}.${slot}: ${wanted} does not fit this room`
            : `${room.id}.${slot}: ${wanted} is not a ${grade} option in ${look.name}`)
        }
        const fallback = options[0] ?? (SIZED_SLOTS.includes(slot) ? entry(all[0]!) : undefined)
        const chosen = picked ?? fallback
        if (chosen) furniture[slot] = chosen
        else warnings.push(`${room.id}.${slot}: no option fits`)
      }
    }
    return { room, grade, layout, finishes, furniture }
  })

  const doorOptions = finishOptions(look, 'doors', design.grade)
  const wantedDoor = design.finishes.doors
  const doors = (wantedDoor && doorOptions.find((o) => o.id === wantedDoor)) || doorOptions[0]!
  if (wantedDoor && doors.id !== wantedDoor) warnings.push(`doors: ${wantedDoor} is not a ${design.grade} option`)

  return { design, plan, look, rooms, doors, warnings }
}
