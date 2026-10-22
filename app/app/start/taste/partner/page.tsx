'use client'

/**
 * The partner's side of a couple's taste flow (docs/archive/taste-design.md §5): opened from the link the
 * first person sent. The partner does their own S2–S5, then S7 shows where they agree.
 */
import { PLANS, Profile } from '@wright/engine'
import { useSearchParams } from 'next/navigation'
import { Suspense, useEffect, useSyncExternalStore } from 'react'
import Header from '@/components/flow/Header'
import TasteFlow from '@/components/taste/TasteFlow'
import { decodeJson } from '@/lib/share'
import { useTaste, type Invite } from '@/lib/taste-store'

const subscribe = () => () => {}

function readInvite(raw: string | null): Invite | null {
  const inv = raw ? decodeJson<Invite>(raw) : null
  if (!inv || !PLANS.some((p) => p.id === inv.plan) || !inv.from) return null
  const taste = Profile.safeParse(inv.taste)
  return taste.success ? { ...inv, taste: taste.data } : null
}

export default function PartnerTaste() {
  const client = useSyncExternalStore(subscribe, () => true, () => false)
  return client ? <Suspense fallback={null}><Partner /></Suspense> : null
}

function Partner() {
  const accept = useTaste((s) => s.accept)
  const invite = useTaste((s) => s.invite)
  const raw = useSearchParams().get('i')
  const incoming = readInvite(raw)
  useEffect(() => {
    const inv = readInvite(raw)
    if (inv) accept(inv)
  }, [raw, accept])
  if (!incoming) {
    return (
      <main className="min-h-dvh bg-ground">
        <Header />
        <p className="px-5 py-16 text-center text-[14px] text-mute">This invite link is incomplete — ask for it to be sent again.</p>
      </main>
    )
  }
  if (!invite) return null
  return (
    <>
      <p data-testid="partner-banner" className="bg-ink px-5 py-2 text-center text-[13px] text-panel">{invite.from} designed your home and wants your taste too.</p>
      <TasteFlow planId={invite.plan} />
    </>
  )
}
