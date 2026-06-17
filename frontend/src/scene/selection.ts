/**
 * Selection — which surface/zone the designer has clicked in the 3D view. Drives the
 * material picker (direct manipulation, no LLM round-trip). Transient UI state, not persisted.
 */
import { create } from 'zustand'

export type Selection =
  | { kind: 'wall'; id: string }
  | { kind: 'zone'; id: string }
  | { kind: 'item'; id: string }
  | null

interface SelectionState {
  selection: Selection
  select: (s: Selection) => void
  clear: () => void
}

export const useSelection = create<SelectionState>((set) => ({
  selection: null,
  select: (selection) => set({ selection }),
  clear: () => set({ selection: null }),
}))
