/** Shop drawer open/closed state — separate from the component so the toggle can live in the
 *  Workspace toolbar (and to keep the component file export-only for fast refresh). Also holds
 *  the project's finish grade (economy/standard/premium), persisted per the no-DB rule. */
import { create } from 'zustand'
import type { Grade } from './finishes'

const GRADE_KEY = 'wright.finish-grade'
const savedGrade = (): Grade => {
  const g = localStorage.getItem(GRADE_KEY)
  return g === 'economy' || g === 'premium' ? g : 'standard'
}

interface DrawerState {
  open: boolean
  grade: Grade
  /** Spec-sheet print view (W4.3) — a separate flag so it can open over a closed drawer. */
  specOpen: boolean
  toggle: () => void
  close: () => void
  setGrade: (g: Grade) => void
  openSpec: () => void
  closeSpec: () => void
}

export const useShopDrawer = create<DrawerState>((set) => ({
  open: false,
  grade: savedGrade(),
  specOpen: false,
  toggle: () => set((s) => ({ open: !s.open })),
  close: () => set({ open: false }),
  setGrade: (g) => { localStorage.setItem(GRADE_KEY, g); set({ grade: g }) },
  openSpec: () => set({ specOpen: true }),
  closeSpec: () => set({ specOpen: false }),
}))
