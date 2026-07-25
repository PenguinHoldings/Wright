/** Construction-markup layer visibility (W7). The annotation overlay (wall removals,
 *  electrical/water/AC points) is a professional markup you can toggle off to judge the
 *  finished look, on to review the buildable scope. Defaults on so a just-added annotation
 *  is visible (the render-gating rule: the tool's effect must show). */
import { create } from 'zustand'

interface MarkupState {
  show: boolean
  toggle: () => void
  set: (v: boolean) => void
}

export const useMarkupLayer = create<MarkupState>((set) => ({
  show: true,
  toggle: () => set((s) => ({ show: !s.show })),
  set: (v) => set({ show: v }),
}))
