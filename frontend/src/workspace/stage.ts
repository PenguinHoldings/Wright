/**
 * Stage state — which tab owns the workspace's right side. The Viewport tab is the 3D
 * canvas (always mounted underneath — unmounting would tear down the WebGL context);
 * References / Bill / Renders render as panels over it. Also carries the Home → Workspace
 * handoff: a directive typed on Home fires as the first chat message when the workspace
 * mounts.
 */
import { create } from 'zustand'

export type StageTab = 'viewport' | 'references' | 'catalog' | 'bill' | 'drawings' | 'renders' | 'build'

interface StageState {
  tab: StageTab
  setTab: (t: StageTab) => void
  /** One-shot directive from the Home composer; ChatPanel consumes it on mount. */
  pendingDirective: string | null
  setPendingDirective: (d: string | null) => void
  /** Pop-and-clear so a re-mount can't double-fire. */
  takePendingDirective: () => string | null
}

export const useStage = create<StageState>((set, get) => ({
  tab: 'viewport',
  setTab: (tab) => set({ tab }),
  pendingDirective: null,
  setPendingDirective: (pendingDirective) => set({ pendingDirective }),
  takePendingDirective: () => {
    const d = get().pendingDirective
    if (d) set({ pendingDirective: null })
    return d
  },
}))
