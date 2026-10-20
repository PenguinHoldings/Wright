'use client'

import { PLANS, type Grade } from '@wright/engine'
import { useSyncExternalStore } from 'react'
import Configurator from '@/components/configurator/Configurator'
import { useDesign } from '@/lib/design-store'

let booted = false
function boot() {
  if (booted) return
  booted = true
  // During client-side navigation this can run before the URL changes; only trust query params
  // that belong to /design itself (deep links like /design?plan=…&look=…).
  const q = new URLSearchParams(window.location.pathname === '/design' ? window.location.search : '')
  const s = useDesign.getState()
  if (q.get('plan')) s.start(q.get('plan')!, q.get('look') ?? undefined, (q.get('grade') as Grade | null) ?? undefined)
  else if (!s.design && !s.load()) s.start(PLANS[0]!.id)
}

const subscribe = () => () => {}

export default function DesignPage() {
  // Client-only: the design lives in the browser until the user saves or shares it.
  const client = useSyncExternalStore(subscribe, () => true, () => false)
  if (!client) return <main className="fixed inset-0 grid place-items-center bg-ground"><p className="text-[13.5px] font-medium text-ink">Opening your design…</p></main>
  boot()
  return <Configurator />
}
