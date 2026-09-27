'use client'

import { PLANS } from '@wright/engine'
import { useSyncExternalStore } from 'react'
import TasteFlow from '@/components/taste/TasteFlow'

const subscribe = () => () => {}

export default function StartTaste() {
  // Client-only: the answers live in the browser (localStorage) until a design is saved.
  const client = useSyncExternalStore(subscribe, () => true, () => false)
  if (!client) return null
  const q = new URLSearchParams(window.location.search)
  const planId = PLANS.find((p) => p.id === q.get('plan'))?.id ?? PLANS[0]!.id
  return <TasteFlow planId={planId} />
}
