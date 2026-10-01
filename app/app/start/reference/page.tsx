'use client'

/**
 * Start from a room you love: pick a curated reference and it's laid into your apartment's room at
 * once — the same pieces, palette and moves, fitted to your walls and windows, with no model and no
 * wait (engine/src/agent/reference.ts). Then you're in the 3D, where every piece can be swapped and
 * bought. With a taste profile, the references that suit you come first.
 */
import { PLANS, plan as getPlan } from '@wright/engine'
import { matchReferences, referencesFor, REFERENCES, type Reference } from '@wright/engine/agent'
import { Loader2 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState, useSyncExternalStore } from 'react'
import Header from '@/components/flow/Header'
import { useDesign } from '@/lib/design-store'
import { fromReference } from '@/lib/reference'
import { track } from '@/lib/analytics'

const subscribe = () => () => {}

export default function ReferencePage() {
  const client = useSyncExternalStore(subscribe, () => true, () => false)
  if (!client) return null
  return <Pick />
}

function Pick() {
  const router = useRouter()
  const [q] = useState(() => new URLSearchParams(window.location.search))
  const current = useDesign.getState().design ?? (useDesign.getState().load() ? useDesign.getState().design : null)
  const planId = q.get('plan') ?? current?.plan ?? PLANS[0]!.id
  const plan = getPlan(planId)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  // The rooms this apartment can take, best match first when we know their taste.
  const fits = REFERENCES.filter((r) => plan.rooms.some((x) => x.type === r.room && referencesFor(x.type, x).some((y) => y.id === r.id)))
  const room = plan.rooms.find((x) => x.type === 'reception') ?? plan.rooms[0]!
  const order = current?.taste ? matchReferences(current.taste, room.type, room).map((m) => m.ref.id) : []
  const rank = (id: string) => { const i = order.indexOf(id); return i < 0 ? 999 : i }
  const refs = [...fits].sort((a, b) => rank(a.id) - rank(b.id))

  const choose = (ref: Reference) => {
    setBusy(ref.id)
    const made = fromReference(planId, ref, current ?? undefined)
    if (!made) { setError(`${plan.name} has no room big enough for this one.`); setBusy(null); return }
    useDesign.getState().open(made.design)
    useDesign.getState().setView({ kind: 'room', roomId: made.roomId })
    track('reference_chosen', { reference: ref.id, plan: planId })
    router.push('/design')
  }

  return (
    <main className="min-h-dvh bg-ground">
      <Header step="Start from a room you love" />
      <section className="mx-auto max-w-5xl px-5 py-10">
        <h1 className="text-[26px] font-semibold tracking-[-0.02em] md:text-[34px]">Show us a room you love</h1>
        <p className="mt-2 max-w-xl text-[15px] text-ink-soft">We&apos;ll lay it into your {plan.name} — the pieces, the palette, the way it&apos;s put together — fitted to your walls and windows. Every piece is real and priced.</p>
        {error && <p role="alert" className="mt-4 text-[13px] text-mute">{error}</p>}
        <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {refs.map((r, i) => (
            <li key={r.id}>
              <button data-testid="reference" data-reference-id={r.id} disabled={!!busy} onClick={() => choose(r)} className="group block w-full overflow-hidden rounded-3xl bg-panel text-left shadow-[inset_0_0_0_1px_var(--color-hairline)] transition-shadow hover:shadow-[inset_0_0_0_1.5px_var(--color-ink)]">
                <span className="relative block aspect-[4/3] overflow-hidden">
                  <img src={r.image} alt="" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]" />
                  {current?.taste && i === 0 && <span className="absolute left-3 top-3 rounded-full bg-panel/90 px-2.5 py-1 text-[11.5px] font-medium">Closest to your taste</span>}
                  {busy === r.id && <span className="absolute inset-0 grid place-items-center bg-ink/30"><Loader2 className="h-6 w-6 animate-spin text-panel" /></span>}
                </span>
                <span className="block p-4">
                  <span className="flex items-center justify-between gap-3">
                    <span className="text-[15px] font-semibold">{r.title}</span>
                    <span className="flex flex-none overflow-hidden rounded-full">
                      {r.palette.slice(0, 5).map((p) => <span key={p.hex} className="h-4 w-4" style={{ background: p.hex }} />)}
                    </span>
                  </span>
                  <span className="mt-1 line-clamp-2 block text-[12.5px] leading-5 text-mute">{r.moves[0]}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </main>
  )
}
