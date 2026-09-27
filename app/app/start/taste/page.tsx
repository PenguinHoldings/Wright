'use client'

import { PLANS } from '@wright/engine'
import { useSearchParams } from 'next/navigation'
import { Suspense, useSyncExternalStore } from 'react'
import TasteFlow from '@/components/taste/TasteFlow'
import { useDraft } from '@/lib/draft-store'

const subscribe = () => () => {}

export default function StartTaste() {
  // Client-only: the answers live in the browser (localStorage) until a design is saved.
  const client = useSyncExternalStore(subscribe, () => true, () => false)
  if (!client) return null
  return <Suspense fallback={null}><Resolved /></Suspense>
}

function Resolved() {
  // The router's params, not window.location: on client navigation the page can render before
  // the address bar changes (it once sent 2-bedroom and drawn plans down the 3-bedroom path).
  const requested = useSearchParams().get('plan')
  // A drawn plan (custom-…) is registered by the draft store; archetypes are always known.
  const draftId = useDraft((s) => s.register)()
  const planId = PLANS.find((p) => p.id === requested)?.id ?? (requested && requested === draftId ? draftId : PLANS[0]!.id)
  return <TasteFlow key={planId} planId={planId} />
}
