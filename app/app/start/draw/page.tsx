'use client'

import { useSyncExternalStore } from 'react'
import PlanEditor from '@/components/draw/PlanEditor'
import Header from '@/components/flow/Header'

const subscribe = () => () => {}

export default function StartDraw() {
  // Client-only: the draft lives in the browser (localStorage) until it is designed and saved.
  const client = useSyncExternalStore(subscribe, () => true, () => false)
  return (
    <main className="min-h-dvh bg-ground">
      <Header step="1 of 3 · Your apartment" />
      {client && <PlanEditor />}
    </main>
  )
}
