/**
 * Tiny app-level view router. Wright has two top-level surfaces — the Studio (the
 * reference canvas) and the Workspace (the 3D directing surface). Persisted so a reload
 * keeps you where you were; defaults to Studio so a fresh visitor lands on the creative
 * gathering space, not the empty room.
 */
import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type View = 'studio' | 'workspace'

interface ViewState {
  view: View
  setView: (v: View) => void
}

export const useView = create<ViewState>()(
  persist(
    (set) => ({
      view: 'studio',
      setView: (view) => set({ view }),
    }),
    { name: 'wright.view' },
  ),
)
