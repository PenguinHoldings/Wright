/**
 * Undo / redo — whole-scene snapshots, not per-tool inverses.
 *
 * The scene is small JSON, so the robust move is to snapshot it before each edit batch
 * (one user turn = one undo step, however many tool calls it contained) and restore on
 * undo. This makes every edit reversible — including delete — with zero per-tool inverse
 * logic and no drift, and removes the need for a soft-delete graveyard.
 *
 * Session-only (not persisted): undo history resets on reload, like an editor.
 *
 * Flow per turn: begin() snapshots the present, the batch mutates the scene, commit() keeps
 * the snapshot only if the scene actually changed (so render-only / no-op turns add no step).
 */
import { create } from 'zustand'
import type { Scene } from './types'
import { useScene } from './store'

const MAX = 32
const clone = (s: Scene): Scene => JSON.parse(JSON.stringify(s))
const equal = (a: Scene, b: Scene): boolean => JSON.stringify(a) === JSON.stringify(b)

interface UndoState {
  past: Scene[]
  future: Scene[]
  pending: Scene | null
  /** Snapshot the present scene before a batch of edits. */
  begin: () => void
  /** Keep the snapshot as an undo step iff the scene changed since begin(); else discard. */
  commit: () => void
  undo: () => boolean
  redo: () => boolean
  canUndo: () => boolean
  canRedo: () => boolean
  clear: () => void
}

export const useUndoStack = create<UndoState>((set, get) => ({
  past: [],
  future: [],
  pending: null,

  begin: () => set({ pending: clone(useScene.getState().scene) }),

  commit: () =>
    set((s) => {
      if (!s.pending) return s
      if (equal(s.pending, useScene.getState().scene)) return { pending: null }
      return { past: [...s.past, s.pending].slice(-MAX), future: [], pending: null }
    }),

  undo: () => {
    const { past } = get()
    if (!past.length) return false
    const prev = past[past.length - 1]
    const present = clone(useScene.getState().scene)
    set((s) => ({ past: s.past.slice(0, -1), future: [present, ...s.future].slice(0, MAX) }))
    useScene.getState().setScene(clone(prev))
    return true
  },

  redo: () => {
    const { future } = get()
    if (!future.length) return false
    const next = future[0]
    const present = clone(useScene.getState().scene)
    set((s) => ({ future: s.future.slice(1), past: [...s.past, present].slice(-MAX) }))
    useScene.getState().setScene(clone(next))
    return true
  },

  canUndo: () => get().past.length > 0,
  canRedo: () => get().future.length > 0,
  clear: () => set({ past: [], future: [], pending: null }),
}))
