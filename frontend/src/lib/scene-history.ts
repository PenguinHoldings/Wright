/**
 * Temporal waypoint stack.
 *
 * Every tool call that mutates the scene appends an auto-checkpoint.
 * Users can name a checkpoint via save_state and restore via restore_state.
 * Checkpoints are full Pascal scene snapshots (nodes + rootNodeIds) so
 * restore() is simply setScene() — no delta logic, no dangling refs.
 */

import { create } from 'zustand'
import { useScene } from '@pascal-app/core'

export interface Checkpoint {
  id: string          // auto-generated
  name: string | null // null = auto checkpoint, string = user-named
  timestamp: number
  nodes: Record<string, any>
  rootNodeIds: string[]
}

interface SceneHistoryState {
  checkpoints: Checkpoint[]
  checkpoint: () => string          // returns checkpoint id
  save: (name: string) => void      // name the latest checkpoint
  restore: (name: string) => boolean // restore by name; false if not found
  restoreById: (id: string) => boolean
  clear: () => void
}

export const useSceneHistory = create<SceneHistoryState>((set, get) => ({
  checkpoints: [],

  checkpoint() {
    const { nodes, rootNodeIds } = useScene.getState()
    const id = `cp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
    const entry: Checkpoint = {
      id,
      name: null,
      timestamp: Date.now(),
      nodes: JSON.parse(JSON.stringify(nodes)),
      rootNodeIds: [...rootNodeIds],
    }
    set((s) => ({ checkpoints: [...s.checkpoints, entry] }))
    return id
  },

  save(name: string) {
    const { checkpoints } = get()
    if (checkpoints.length === 0) {
      // Nothing to name — create a checkpoint first
      const id = get().checkpoint()
      set((s) => ({
        checkpoints: s.checkpoints.map((cp) =>
          cp.id === id ? { ...cp, name } : cp
        ),
      }))
      return
    }
    // Name the most recent checkpoint
    set((s) => {
      const next = [...s.checkpoints]
      next[next.length - 1] = { ...next[next.length - 1], name }
      return { checkpoints: next }
    })
  },

  restore(name: string) {
    const { checkpoints } = get()
    // Search from newest first
    const cp = [...checkpoints].reverse().find((c) => c.name === name)
    if (!cp) return false
    useScene.getState().setScene(cp.nodes, cp.rootNodeIds)
    return true
  },

  restoreById(id: string) {
    const cp = get().checkpoints.find((c) => c.id === id)
    if (!cp) return false
    useScene.getState().setScene(cp.nodes, cp.rootNodeIds)
    return true
  },

  clear() {
    set({ checkpoints: [] })
  },
}))
