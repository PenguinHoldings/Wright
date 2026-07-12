/**
 * Confirmed-decisions log (W2.5) — the honest "profile". Contains ONLY things the user
 * actually chose (a MaterialPicker pick, an answered question, an explicit clean
 * dispatch), each optionally citing the reference it came from. Latest decision per key
 * wins; capped so the prompt block stays small. Injected per turn subordinate to the
 * user's explicit words — it fills silence, never overrides speech.
 */
import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export interface Decision {
  /** What was decided: 'wall_material' | 'floor_material' | 'sofa' | ... */
  key: string
  /** The chosen value: 'red brick' | 'sofa.leather_classic' | ... */
  value: string
  /** Reference card the choice came from, when there is one. */
  refId?: string
  at: number
}

export const DECISIONS_CAP = 24

interface DecisionsState {
  decisions: Decision[]
  record: (key: string, value: string, refId?: string) => void
  remove: (key: string) => void
  clear: () => void
}

export const useDecisions = create<DecisionsState>()(
  persist(
    (set) => ({
      decisions: [],
      record: (key, value, refId) =>
        set((s) => {
          const rest = s.decisions.filter((d) => d.key !== key) // latest per key wins
          const next = [...rest, { key, value, refId, at: Date.now() }]
          return { decisions: next.slice(-DECISIONS_CAP) }
        }),
      remove: (key) => set((s) => ({ decisions: s.decisions.filter((d) => d.key !== key) })),
      clear: () => set({ decisions: [] }),
    }),
    { name: 'wright.decisions' },
  ),
)

/** The per-turn prompt block. Empty string when nothing has been decided. */
export function decisionsPromptLines(decisions: Decision[]): string[] {
  return decisions.map((d) => `${d.key}=${d.value}${d.refId ? ` (${d.refId})` : ''}`)
}
