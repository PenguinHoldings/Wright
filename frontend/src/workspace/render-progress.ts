/**
 * Render-in-progress signal — shared so the Renders tab can show a staged loading card while
 * a ~20s photoreal render runs, whether it was triggered by the Render button or by chat.
 * A counter (not a boolean) so overlapping renders don't end the indicator early.
 */
import { create } from 'zustand'

interface RenderProgress {
  count: number
  begin: () => void
  end: () => void
}

export const useRenderProgress = create<RenderProgress>((set) => ({
  count: 0,
  begin: () => set((s) => ({ count: s.count + 1 })),
  end: () => set((s) => ({ count: Math.max(0, s.count - 1) })),
}))
