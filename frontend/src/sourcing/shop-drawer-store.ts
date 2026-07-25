/** Shop drawer open/closed state — separate from the component so the toggle can live in the
 *  Workspace toolbar (and to keep the component file export-only for fast refresh). Also holds
 *  the project's finish grade (economy/standard/premium), persisted per the no-DB rule. */
import { create } from 'zustand'
import type { Grade } from './finishes'

const GRADE_KEY = 'wright.finish-grade'
const BUDGET_KEY = 'wright.target-budget'
// Guarded so the store loads under a node test env (no localStorage) without throwing —
// the scene store tolerates the same via zustand's persist middleware.
const ls: Storage | null = typeof localStorage !== 'undefined' ? localStorage : null
const savedGrade = (): Grade => {
  const g = ls?.getItem(GRADE_KEY)
  return g === 'economy' || g === 'premium' ? g : 'standard'
}
const savedBudget = (): number | null => {
  const b = Number(ls?.getItem(BUDGET_KEY))
  return Number.isFinite(b) && b > 0 ? b : null
}

interface DrawerState {
  open: boolean
  grade: Grade
  /** Target project budget in EGP (W4). When set, the bill fits finish grades to it (the
   *  budget allocator) instead of pricing everything at one uniform grade. */
  targetBudget: number | null
  /** Spec-sheet print view (W4.3) — a separate flag so it can open over a closed drawer. */
  specOpen: boolean
  toggle: () => void
  close: () => void
  setGrade: (g: Grade) => void
  setBudget: (amount: number | null) => void
  openSpec: () => void
  closeSpec: () => void
}

export const useShopDrawer = create<DrawerState>((set) => ({
  open: false,
  grade: savedGrade(),
  targetBudget: savedBudget(),
  specOpen: false,
  toggle: () => set((s) => ({ open: !s.open })),
  close: () => set({ open: false }),
  setGrade: (g) => { ls?.setItem(GRADE_KEY, g); set({ grade: g }) },
  setBudget: (amount) => {
    if (amount && amount > 0) ls?.setItem(BUDGET_KEY, String(amount))
    else ls?.removeItem(BUDGET_KEY)
    set({ targetBudget: amount && amount > 0 ? amount : null })
  },
  openSpec: () => set({ specOpen: true }),
  closeSpec: () => set({ specOpen: false }),
}))
