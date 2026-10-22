'use client'

/**
 * The plan someone is drawing (docs/archive/REWORK.md §4), kept in localStorage. Once they design it, the draft
 * is registered with the engine (`registerDraft`) and travels inside the design as `customPlan`.
 */
import { PLANS, PlanDraft, registerDraft, suggestOpenings, type Design, type Room } from '@wright/engine'
import { create } from 'zustand'

const KEY = 'wright.draft.v1'

/** A plan to start drawing from: an archetype's rooms (doors and windows re-suggested). */
export function draftFrom(planId: string): PlanDraft {
  const p = PLANS.find((x) => x.id === planId) ?? PLANS[0]!
  const rooms = p.rooms.map((r) => ({ ...r }))
  return { name: 'My apartment', wallHeight: p.wallHeight, rooms, openings: suggestOpenings({ rooms }) }
}

function load(): PlanDraft | null {
  try {
    const raw = localStorage.getItem(KEY)
    const parsed = raw ? PlanDraft.safeParse(JSON.parse(raw)) : null
    return parsed?.success ? parsed.data : null
  } catch {
    return null
  }
}

interface DraftState {
  draft: PlanDraft | null
  set: (d: PlanDraft) => void
  updateRoom: (id: string, patch: Partial<Room>) => void
  /** Register the draft's plan with the engine; returns its plan id. */
  register: () => string | null
}

export const useDraft = create<DraftState>((set, get) => {
  const initial = typeof window === 'undefined' ? null : load()
  // A saved draft is registered at start-up, so /start/taste?plan=custom-… works after a refresh.
  if (initial) { try { registerDraft(initial) } catch { /* an invalid draft stays editable */ } }
  const save = (draft: PlanDraft) => {
    set({ draft })
    try { localStorage.setItem(KEY, JSON.stringify(draft)) } catch { /* storage unavailable */ }
  }
  return {
    draft: initial,
    set: save,
    updateRoom: (id, patch) => {
      const d = get().draft
      if (d) save({ ...d, rooms: d.rooms.map((r) => (r.id === id ? { ...r, ...patch } : r)) })
    },
    register: () => {
      const d = get().draft
      return d ? registerDraft(d) : null
    },
  }
})

/** Attach the drawn plan to a design whose plan is the draft's (so it saves and shares whole). */
export function withDraft(d: Design): Design {
  if (!d.plan.startsWith('custom-')) return d
  const draft = useDraft.getState().draft
  return draft ? { ...d, customPlan: draft } : d
}
