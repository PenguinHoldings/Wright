'use client'

import {
  SLOT_LABEL, SURFACE_LABEL, buyability, entry, listOptions, plan as getPlan, swap, tasteFor, totalOf, whyThis,
  type CatalogEntry, type Design, type OptionView, type Slot,
} from '@wright/engine'
import { roomSpec, shortlistFor, swapPiece } from '@wright/engine/agent'
import { Check } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Sheet } from '@/components/ui'
import { egpFull, useDesign, type Selection } from '@/lib/design-store'
import { track } from '@/lib/analytics'
import { assetUrl } from '@/lib/assets'

export function Thumb({ e, size = 'h-20 w-full' }: { e: CatalogEntry; size?: string }) {
  const [broken, setBroken] = useState(false)
  if (e.image && !broken) {
    return <img src={e.image} alt="" className={`${size} rounded-xl bg-inset object-cover`} loading="lazy" onError={() => setBroken(true)} />
  }
  if (e.material) {
    const tex = e.material.texture ? `url(${assetUrl(`/textures/${e.material.texture}/diff.webp`)})` : undefined
    return (
      <span className={`${size} block overflow-hidden rounded-xl`} style={{ background: e.material.color }}>
        {tex && <span className="block h-full w-full opacity-45 mix-blend-multiply" style={{ backgroundImage: tex, backgroundSize: '160%' }} />}
      </span>
    )
  }
  const colors = Object.values(e.model?.colors ?? {})
  return (
    <span className={`${size} flex overflow-hidden rounded-xl`}>
      {colors.map((c, i) => <span key={i} className="flex-1" style={{ background: c }} />)}
    </span>
  )
}

/**
 * A piece of a room the designer designed: the real products the shops have for the designer's own
 * words for it, by photograph — or made to measure. A choice re-solves the room around it.
 */
function DesignedOptions({ design, roomId, slot, onClose }: { design: Design; roomId: string; slot: Slot; onClose: () => void }) {
  const applyDesign = useDesign((s) => s.apply)
  const setError = (m: string) => useDesign.setState({ error: m })
  const list = useMemo(() => shortlistFor(design, roomId, slot), [design, roomId, slot])
  const piece = roomSpec(design, roomId)?.groups.flatMap((g) => g.pieces).find((p) => p.role === slot)
  const room = getPlan(design.plan).rooms.find((r) => r.id === roomId)
  const choose = (id: string | null) => {
    try {
      applyDesign(swapPiece(design, roomId, slot, id).design)
      track('option_swapped', { target: slot, room: roomId, scope: 'designer', real: !!id })
    } catch (err) { setError((err as Error).message) }
    onClose()
  }
  return (
    <Sheet open onClose={onClose} testId="option-sheet" title={SLOT_LABEL[slot]} subtitle={`${room?.name ?? ''}${piece?.query ? ` · “${piece.query.slice(0, 60)}”` : ''}`}>
      <ul className="grid grid-cols-2 gap-3 pb-2">
        {list.map(({ entry: e, current }) => {
          const b = buyability(e)
          return (
            <li key={e.id}>
              <button data-testid="option" data-option-id={e.id} onClick={() => (current ? onClose() : choose(e.id))}
                className={`w-full rounded-2xl p-2 text-left ${current ? 'shadow-[inset_0_0_0_1.5px_var(--color-ink)]' : 'shadow-[inset_0_0_0_1px_var(--color-hairline)] hover:shadow-[inset_0_0_0_1px_var(--color-mute)]'}`}>
                <div className="relative">
                  <Thumb e={e} size="h-24 w-full" />
                  {current && <span className="absolute right-1.5 top-1.5 grid h-5 w-5 place-items-center rounded-full bg-ink text-panel"><Check className="h-3 w-3" /></span>}
                </div>
                <p className="mt-2 line-clamp-2 text-[12.5px] font-medium leading-4 text-ink">{e.name}</p>
                <p className="mt-1 text-[11.5px] text-mute">{b.status === 'buy' ? `${b.seller} · in stock` : b.status === 'made_to_order' ? 'Made to order' : 'Quote'}</p>
                <p className="tabular mt-1 text-[12px] text-ink-soft">{current ? 'Selected' : egpFull(e.price_egp)}</p>
              </button>
            </li>
          )
        })}
      </ul>
      <button data-testid="option-made" onClick={() => choose(null)} className={`mt-1 w-full rounded-2xl px-3 py-3 text-left text-[13px] ${!piece?.product ? 'shadow-[inset_0_0_0_1.5px_var(--color-ink)]' : 'shadow-[inset_0_0_0_1px_var(--color-hairline)]'}`}>
        <span className="font-medium">Have it made to measure</span>
        <span className="block text-[11.5px] text-mute">A Cairo workshop makes the designer’s piece to its size and colours.</span>
      </button>
      <p className="pb-1 pt-3 text-[11.5px] text-mute">Real products, best match to your designer’s idea first. The room is laid out again around what you choose.</p>
    </Sheet>
  )
}

export default function OptionSheet({ design, selection, onClose }: { design: Design; selection: Selection; onClose: () => void }) {
  if (selection?.kind === 'slot' && roomSpec(design, selection.roomId)) return <DesignedOptions design={design} roomId={selection.roomId} slot={selection.slot} onClose={onClose} />
  return <LookOptions design={design} selection={selection} onClose={onClose} />
}

function LookOptions({ design, selection, onClose }: { design: Design; selection: Selection; onClose: () => void }) {
  const apply = useDesign((s) => s.swap)
  const [scope, setScope] = useState<'room' | 'home'>('room')
  const target = selection ? (selection.kind === 'slot' ? selection.slot : selection.surface) : null
  const roomId = selection?.roomId

  const { options, deltas, error } = useMemo(() => {
    if (!selection || !target || !roomId) return { options: [] as OptionView[], deltas: new Map<string, number>(), error: null }
    try {
      const opts = listOptions(design, roomId, target)
      const base = totalOf(design)
      const deltas = new Map(opts.map((o) => [o.id, o.current ? 0 : totalOf(swap(design, roomId, target, o.id, scope)) - base]))
      return { options: opts, deltas, error: null }
    } catch (err) {
      return { options: [] as OptionView[], deltas: new Map<string, number>(), error: (err as Error).message }
    }
  }, [design, selection, target, roomId, scope])

  if (!selection || !target || !roomId) return null
  const plan = getPlan(design.plan)
  const room = plan.rooms.find((r) => r.id === roomId)
  const isSurface = selection.kind === 'surface'
  const label = selection.kind === 'slot' ? SLOT_LABEL[selection.slot] : SURFACE_LABEL[selection.surface]
  const current = options.find((o) => o.current)
  // Taste designs explain every option in plain words (docs/taste-design.md §5 "Why this?").
  const why = (id: string) => { const t = room ? tasteFor(design, room.id) : undefined; return t && room ? whyThis(t, id, room.type) : [] }

  return (
    <Sheet
      open
      onClose={onClose}
      testId="option-sheet"
      title={label}
      subtitle={target === 'doors' ? 'All interior doors' : `${room?.name ?? ''}${current ? ` · ${current.name}` : ''}`}
    >
      {isSurface && target !== 'doors' && (
        <div className="mb-3 flex gap-1 rounded-full bg-inset p-1 text-[12.5px]">
          {(['room', 'home'] as const).map((s) => (
            <button key={s} onClick={() => setScope(s)} className={`h-8 flex-1 rounded-full ${scope === s ? 'bg-panel text-ink shadow-sm' : 'text-mute'}`}>
              {s === 'room' ? 'This room' : 'Whole home'}
            </button>
          ))}
        </div>
      )}
      {error && <p className="py-6 text-[13px] text-mute">{error}</p>}
      <ul className="grid grid-cols-2 gap-3 pb-2">
        {options.map((o) => {
          const e = entry(o.id)
          const d = deltas.get(o.id) ?? 0
          return (
            <li key={o.id}>
              <button
                data-testid="option"
                data-option-id={o.id}
                onClick={() => { apply(roomId, target, o.id, scope); track('option_swapped', { target, room: roomId, scope, delta: Math.round(d) }); onClose() }}
                className={`group w-full rounded-2xl p-2 text-left transition-shadow ${o.current ? 'shadow-[inset_0_0_0_1.5px_var(--color-ink)]' : 'shadow-[inset_0_0_0_1px_var(--color-hairline)] hover:shadow-[inset_0_0_0_1px_var(--color-mute)]'}`}
              >
                <div className="relative">
                  <Thumb e={e} size="h-24 w-full" />
                  {o.current && <span className="absolute right-1.5 top-1.5 grid h-5 w-5 place-items-center rounded-full bg-ink text-panel"><Check className="h-3 w-3" /></span>}
                </div>
                <p className="mt-2 line-clamp-2 text-[12.5px] font-medium leading-4 text-ink">{o.name}</p>
                {(() => {
                  // Can they buy it: a retailer's page, the workshop's fixed price and lead time, or a quote.
                  const b = isSurface ? null : buyability(e)
                  return (
                    <p data-testid="buy-status" data-status={b?.status} className="mt-1 text-[11.5px] text-mute">
                      {b ? (b.status === 'made_to_order' ? `Made to order · ${Math.round((b.leadDays ?? 35) / 7)} wks` : b.status === 'buy' ? `${b.seller} · in stock` : 'Quote') : o.retailer ?? (o.estimate ? 'To source' : '')}
                    </p>
                  )
                })()}
                {design.taste && why(o.id).length > 0 && (
                  <p data-testid="why" className="mt-1 line-clamp-2 text-[11px] leading-4 text-ink-soft">{why(o.id).join(' · ')}</p>
                )}
                <p className={`tabular mt-1 text-[12px] ${o.current ? 'text-mute' : d > 0 ? 'text-ink' : 'text-ink-soft'}`}>
                  {o.current ? 'Selected' : `${d > 0 ? '+' : d < 0 ? '−' : '±'}${egpFull(Math.abs(d)).replace('EGP ', 'EGP ')}`}
                </p>
              </button>
            </li>
          )
        })}
      </ul>
      <p className="pb-1 pt-2 text-[11.5px] text-mute">
        Prices are this {isSurface ? 'finish across the area' : 'piece'}, installed where estimated. “Quote” means an estimate until a real product or a workshop price is picked.
      </p>
    </Sheet>
  )
}
