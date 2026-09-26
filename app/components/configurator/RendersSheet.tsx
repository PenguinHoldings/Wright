'use client'

import { plan as getPlan } from '@wright/engine'
import { useState } from 'react'
import { Sheet } from '@/components/ui'
import type { RenderItem } from '@/lib/renders'

export default function RendersSheet({ items, planId, onClose }: { items: RenderItem[]; planId: string; onClose: () => void }) {
  const [open, setOpen] = useState<RenderItem | null>(items[0] ?? null)
  const plan = getPlan(planId)
  const name = (id: string) => plan.rooms.find((r) => r.id === id)?.name ?? id
  return (
    <Sheet open onClose={onClose} title="Renders" subtitle={`${items.length} of this design`} testId="renders-sheet">
      {open && (
        <figure className="mb-3">
          <img src={open.url} alt={`${name(open.roomId)} render`} className="w-full rounded-2xl bg-inset object-cover" />
          <figcaption className="mt-1.5 text-[12px] text-mute">{name(open.roomId)}{open.mode === 'capture' ? ' · 3D capture (photoreal rendering not configured)' : ''}</figcaption>
        </figure>
      )}
      <ul className="grid grid-cols-3 gap-2 pb-2">
        {items.map((r) => (
          <li key={r.id}><button onClick={() => setOpen(r)} className={`block w-full overflow-hidden rounded-xl ${open?.id === r.id ? 'ring-2 ring-ink' : ''}`}><img src={r.url} alt="" className="aspect-[4/3] w-full object-cover" /></button></li>
        ))}
      </ul>
    </Sheet>
  )
}
