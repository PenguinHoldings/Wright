/**
 * Render gallery — every photoreal render produced this project, newest first. Feeds the
 * Renders tab (the artifact shelf); URLs are fal-hosted so localStorage stays light.
 */
import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export interface RenderEntry {
  id: string
  url: string
  at: number
}

interface RendersState {
  renders: RenderEntry[]
  add: (url: string) => void
  remove: (id: string) => void
  clear: () => void
}

export const useRenders = create<RendersState>()(
  persist(
    (set) => ({
      renders: [],
      add: (url) =>
        set((s) => ({
          renders: [{ id: crypto.randomUUID(), url, at: Date.now() }, ...s.renders].slice(0, 40),
        })),
      remove: (id) => set((s) => ({ renders: s.renders.filter((r) => r.id !== id) })),
      clear: () => set({ renders: [] }),
    }),
    { name: 'wright.renders.v1' },
  ),
)
