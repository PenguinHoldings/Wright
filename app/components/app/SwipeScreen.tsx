'use client'

import { deckImage, nextCard, type Evidence } from '@wright/engine'
import { Undo2 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useState } from 'react'
import { track } from '@/lib/analytics'
import { QUICK_SWIPES, startDesigning } from '@/lib/quick-start'
import { useTaste } from '@/lib/taste-store'

/**
 * The swipe (branch `app`, design A3): the room photograph edge to edge, a paper panel with a plan
 * annotation, and two answers. Six rooms, then the designer starts on the reception.
 */
const ROOM: Record<string, string> = {
  reception: 'Reception', living: 'Living room', dining: 'Dining', master: 'Master bedroom', bedroom: 'Bedroom',
  kitchen: 'Kitchen', bath: 'Bathroom', entrance: 'Entrance', detail: 'Detail',
}

export default function SwipeScreen() {
  const evidence = useTaste((s) => s.evidence)
  const swiped = useTaste((s) => s.swiped)
  const undo = useTaste((s) => s.undoSwipe)
  const planId = useTaste((s) => s.planId)
  const router = useRouter()
  const card = useMemo(() => nextCard(evidence), [evidence])
  const count = evidence.filter((e): e is Extract<Evidence, { kind: 'swipe' }> => e.kind === 'swipe').length
  const [drag, setDrag] = useState<{ x: number; from?: number }>({ x: 0 })

  const design = () => {
    const p = useTaste.getState().profile
    if (!planId || !p) return
    track('taste_done', { swipes: count, quick: true })
    startDesigning(planId, p)
    router.push('/design')
  }
  // The deck ran out: the designer starts with what it has.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (!card) design() }, [card])
  if (!card) return <main className="grid h-dvh place-items-center bg-ground"><p className="plan-label text-mute">Starting your designer…</p></main>

  const decide = (verdict: 'keep' | 'pass') => {
    swiped(card.id, verdict, [], [])
    setDrag({ x: 0 })
    track('taste_swipe', { card: card.id, verdict, n: count + 1, details: 0 })
  }
  const enough = count >= QUICK_SWIPES
  const label = `${ROOM[card.room] ?? card.room} · ${card.genre}`

  return (
    <main className="fixed inset-0 flex flex-col bg-ground text-ink">
      <div
        data-testid="swipe-card" data-card={card.id}
        onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture?.(e.pointerId); setDrag({ x: 0, from: e.clientX }) }}
        onPointerMove={(e) => { if (drag.from !== undefined) setDrag({ ...drag, x: e.clientX - drag.from }) }}
        onPointerUp={() => { if (drag.x > 90) decide('keep'); else if (drag.x < -90) decide('pass'); else setDrag({ x: 0 }) }}
        onPointerCancel={() => setDrag({ x: 0 })}
        className="relative min-h-0 flex-1 touch-none select-none overflow-hidden bg-inset"
      >
        {/* Behind the photograph while it arrives on a slow connection. */}
        <p className="plan-label absolute inset-0 grid place-items-center text-mute">Loading room…</p>
        <img key={card.id} src={deckImage(card.id)} alt={card.line} draggable={false}
          className="fade-in absolute inset-0 h-full w-full object-cover"
          style={{ transform: `translateX(${drag.x}px) rotate(${drag.x / 40}deg)`, transition: drag.from !== undefined ? 'none' : 'transform 0.3s cubic-bezier(0.2,0.8,0.2,1)' }} />
        <div className="absolute inset-x-4 top-[max(16px,env(safe-area-inset-top))] flex items-center justify-between">
          {count > 0
            ? <button data-testid="swipe-undo" onClick={undo} aria-label="Undo last" className="grid h-9 w-9 place-items-center rounded-lg bg-ground/85 backdrop-blur"><Undo2 className="h-4 w-4" /></button>
            : <span />}
          <span data-testid="swipe-count" className="plan-label rounded-md bg-ground/85 px-2.5 py-2 backdrop-blur">Ref. {String(count + 1).padStart(2, '0')}{count < QUICK_SWIPES ? ` / ${String(QUICK_SWIPES).padStart(2, '0')}` : ''}</span>
        </div>
        {drag.x > 40 && <span className="plan-label absolute left-4 top-20 rounded-md bg-ink px-2.5 py-2 text-ground">Keep</span>}
        {drag.x < -40 && <span className="plan-label absolute right-4 top-20 rounded-md bg-ground px-2.5 py-2">Pass</span>}
      </div>

      <section className="flex flex-col gap-3.5 px-5 pb-[max(24px,env(safe-area-inset-bottom))] pt-5">
        <div className="plan-label flex items-center gap-2 text-ink-soft">
          <span className="h-2.5 w-px bg-ink-soft" />
          <span className="h-px flex-1 bg-ink/25" />
          <span className="max-w-[75%] truncate">{label}</span>
          <span className="h-px flex-1 bg-ink/25" />
          <span className="h-2.5 w-px bg-ink-soft" />
        </div>
        <h1 className="text-[26px] font-medium leading-tight tracking-[-0.015em]">{enough ? 'Enough to go on.' : 'Could you live here?'}</h1>
        {enough && (
          <button data-testid="swipe-enough" onClick={design} className="flex h-[52px] items-center justify-center gap-2 rounded-[10px] bg-ink text-[15.5px] font-medium text-ground">
            <span className="h-1.5 w-1.5 rounded-full bg-brass-light" />Design my reception
          </button>
        )}
        <div className="grid grid-cols-2 gap-2.5">
          <button data-testid="swipe-pass" onClick={() => decide('pass')} className="h-[50px] rounded-[10px] border border-ink/30 text-[15px] font-medium">Pass</button>
          <button data-testid="swipe-keep" onClick={() => decide('keep')}
            className={`flex h-[50px] items-center justify-center gap-2 rounded-[10px] text-[15px] font-medium ${enough ? 'border border-ink/30' : 'bg-ink text-ground'}`}>
            {!enough && <span className="h-1.5 w-1.5 rounded-full bg-brass-light" />}Keep
          </button>
        </div>
      </section>
    </main>
  )
}
