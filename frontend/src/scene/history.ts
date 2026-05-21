/**
 * Temporal waypoints — named scene snapshots the designer can save and restore.
 *
 * Backs the save_state / restore_state tools ("save this", "go back to the japandi
 * version"). Snapshots persist to localStorage alongside the scene.
 */
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Scene } from './types'
import { useScene } from './store'

interface NamedSnapshot {
  name: string
  scene: Scene
  savedAt: number
}

interface HistoryState {
  snapshots: NamedSnapshot[]
  save: (name: string) => void
  restore: (name: string) => boolean
  names: () => string[]
}

export const useSceneHistory = create<HistoryState>()(
  persist(
    (set, get) => ({
      snapshots: [],

      save: (name) =>
        set((s) => {
          const scene = JSON.parse(JSON.stringify(useScene.getState().scene)) as Scene
          const without = s.snapshots.filter((snap) => snap.name !== name)
          return { snapshots: [...without, { name, scene, savedAt: Date.now() }] }
        }),

      restore: (name) => {
        const snap = get().snapshots.find((s) => s.name === name)
        if (!snap) return false
        useScene.getState().setScene(JSON.parse(JSON.stringify(snap.scene)))
        return true
      },

      names: () => get().snapshots.map((s) => s.name),
    }),
    { name: 'wright.history' },
  ),
)
