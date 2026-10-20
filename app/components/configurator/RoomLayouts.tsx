'use client'

import { plan as getPlan, type Design } from '@wright/engine'
import { designable } from '@wright/engine/agent'
import { track } from '@/lib/analytics'
import { useDesign } from '@/lib/design-store'

/**
 * The shapes a room can take, where it has more than one: a kitchen as an L, a U, a galley or one
 * wall; a reception's authored arrangements. One tap lays the room out again.
 */
export default function RoomLayouts({ design, roomId }: { design: Design; roomId: string }) {
  const setLayout = useDesign((s) => s.setLayout)
  const plan = getPlan(design.plan)
  const room = plan.rooms.find((r) => r.id === roomId)
  const variants = plan.layouts[roomId] ?? []
  // A room the designer arranges (or will) has no fixed layouts to choose between.
  if (!room || variants.length < 2 || design.rooms[roomId]?.arrangement || (design.designer && designable(room.type))) return null
  const current = design.rooms[roomId]?.layout ?? variants[0]!.id
  return (
    <div data-testid="room-layouts" className="pointer-events-auto mx-auto flex w-fit max-w-full items-center gap-1 overflow-x-auto rounded-full bg-panel/95 p-1 shadow-[0_2px_16px_rgba(28,27,25,0.10)] backdrop-blur">
      {variants.map((v) => (
        <button
          key={v.id}
          data-testid={`layout-${v.id}`}
          aria-pressed={v.id === current}
          onClick={() => { if (v.id !== current) { setLayout(roomId, v.id); track('layout_chosen', { room: room.type, layout: v.id }) } }}
          className={`h-8 flex-none whitespace-nowrap rounded-full px-3 text-[12.5px] ${v.id === current ? 'bg-ink font-medium text-panel' : 'text-ink-soft hover:text-ink'}`}
        >
          {v.name}
        </button>
      ))}
    </div>
  )
}
