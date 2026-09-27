'use client'

import { useSyncExternalStore } from 'react'
import BudgetPicker from '@/components/flow/BudgetPicker'
import { useTaste } from '@/lib/taste-store'

const subscribe = () => () => {}

/** The budget step for a taste design: the profile comes from the taste flow (client-side). */
export default function TasteBudget({ planId }: { planId: string }) {
  const client = useSyncExternalStore(subscribe, () => true, () => false)
  const profile = useTaste((s) => s.profile)
  if (!client) return null
  if (!profile) {
    return <p className="px-5 py-16 text-center text-[14px] text-mute">No taste yet — <a href={`/start/taste?plan=${planId}`} className="text-ink underline">start with your taste</a>.</p>
  }
  return <BudgetPicker planId={planId} taste={profile} />
}
