/**
 * Tiny app-level view router. Wright has two top-level surfaces — Home (the project
 * front door: composer, Looks, recent work) and the Workspace (the design session).
 * Persisted so a reload keeps you where you were; defaults to Home.
 */
import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type View = 'home' | 'workspace'

interface ViewState {
  view: View
  setView: (v: View) => void
}

export const useView = create<ViewState>()(
  persist(
    (set) => ({
      view: 'home',
      setView: (view) => set({ view }),
    }),
    {
      name: 'wright.view',
      // Older builds persisted 'studio' — that surface is gone; land on Home.
      merge: (persisted, current) => {
        const p = persisted as Partial<ViewState> | undefined
        const view: View = p?.view === 'workspace' ? 'workspace' : 'home'
        return { ...current, view }
      },
    },
  ),
)
