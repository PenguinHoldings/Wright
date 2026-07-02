/** Shop drawer open/closed state — separate from the component so the toggle can live in the
 *  Workspace toolbar (and to keep the component file export-only for fast refresh). */
import { create } from 'zustand'

interface DrawerState {
  open: boolean
  toggle: () => void
  close: () => void
}

export const useShopDrawer = create<DrawerState>((set) => ({
  open: false,
  toggle: () => set((s) => ({ open: !s.open })),
  close: () => set({ open: false }),
}))
