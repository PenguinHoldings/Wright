'use client'

import { useSyncExternalStore } from 'react'
import BudgetPicker from '@/components/flow/BudgetPicker'
import { resolvedHousehold, useTaste } from '@/lib/taste-store'

const subscribe = () => () => {}

/** The budget step for a taste design (or a couple's): the profile comes from the taste flow. */
export default function TasteBudget({ planId, household }: { planId: string; household?: boolean }) {
  const client = useSyncExternalStore(subscribe, () => true, () => false)
  const state = useTaste()
  if (!client) return null
  if (!state.profile) {
    return <p className="px-5 py-16 text-center text-[14px] text-mute">No taste yet — <a href={`/start/taste?plan=${planId}`} className="text-ink underline">start with your taste</a>.</p>
  }
  const h = household ? resolvedHousehold(state) : null
  return <BudgetPicker planId={planId} taste={state.profile} household={h ?? undefined} />
}
