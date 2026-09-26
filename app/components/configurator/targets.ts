import { BEDROOMS, WET_ROOMS, type Design, type Plan, type Slot, type Surface } from '@wright/engine'
import type { NodeTarget } from '@/viewer/to-pascal'
import type { CameraView, Selection } from '@/lib/design-store'

/** Map a tapped Pascal node to what the user can change there. */
export function selectionFor(target: NodeTarget, plan: Plan, view: CameraView): Selection {
  const typeOf = (roomId: string) => plan.rooms.find((r) => r.id === roomId)?.type
  switch (target.kind) {
    case 'item':
      return { kind: 'slot', roomId: target.roomId, slot: target.slot as Slot, itemId: target.itemId }
    case 'fixture':
      return { kind: 'surface', roomId: target.roomId, surface: target.surface }
    case 'floor': {
      const t = typeOf(target.roomId)
      const surface: Surface = t && WET_ROOMS.includes(t) ? 'bath_floor' : t && BEDROOMS.includes(t) ? 'bedroom_floor' : 'floor'
      return { kind: 'surface', roomId: target.roomId, surface }
    }
    case 'ceiling':
      return { kind: 'surface', roomId: target.roomId, surface: 'ceiling' }
    case 'wall': {
      // Prefer the room being looked at; otherwise the wall's first room side.
      const current = view.kind === 'room' ? view.roomId : null
      const roomId = [target.front, target.back].find((r) => r && r === current) ?? target.front ?? target.back
      if (!roomId) return null
      const t = typeOf(roomId)
      return { kind: 'surface', roomId, surface: t && WET_ROOMS.includes(t) ? 'bath_walls' : 'walls' }
    }
    case 'door':
      return { kind: 'surface', roomId: plan.rooms[0]!.id, surface: 'doors' }
  }
}

export const roomOrder = (d: Design, plan: Plan) => {
  void d
  const rank: Record<string, number> = { reception: 0, living: 1, kitchen: 2, master: 3, bedroom: 4, bath: 5, guest_wc: 6, entrance: 7, utility: 8, corridor: 9 }
  return [...plan.rooms].filter((r) => r.type !== 'corridor' && r.type !== 'utility').sort((a, b) => (rank[a.type] ?? 9) - (rank[b.type] ?? 9))
}
