/**
 * Projects store — syncs the live scene (scene/store.ts) to the backend so work survives a
 * refresh and, once auth is real, follows the user across devices. The scene store stays the
 * in-session source of truth (fast, offline via localStorage); this layer loads the active
 * project into it on boot and debounce-saves changes back.
 *
 * Dev mode needs no auth — the backend resolves a stable local user — so this is fully
 * exercisable now; Supabase auth changes only the header in client.ts.
 */
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Scene } from '../scene/types'
import { useScene } from '../scene/store'
import { emptyScene } from '../scene/build-rooms'
import { DEMO_SCENE } from '../scene/demo-template'
import { track } from '../analytics/track'
import * as api from './client'

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error' | 'offline'

interface ProjectsState {
  currentId: string | null
  list: api.ProjectSummary[]
  status: SaveStatus
  booted: boolean
  boot: () => Promise<void>
  open: (id: string) => Promise<void>
  newProject: (name?: string) => Promise<void>
  newExample: () => Promise<void>
  startProject: (scene: Scene, name: string) => Promise<void>
  save: () => Promise<void>
  rename: (name: string) => Promise<void>
  remove: (id: string) => Promise<void>
}

// Suppress auto-save while we push a loaded scene into the store (loading is not an edit).
let hydrating = false

const summary = (p: api.Project): api.ProjectSummary => ({
  id: p.id,
  name: p.name,
  schema_version: p.schema_version,
  created_at: p.created_at,
  updated_at: p.updated_at,
})

export const useProjects = create<ProjectsState>()(
  persist(
    (set, get) => ({
      currentId: null,
      list: [],
      status: 'idle',
      booted: false,

      boot: async () => {
        if (get().booted) return
        try {
          const list = await api.listProjects()
          set({ list })
          let id = get().currentId
          if (id && !list.some((p) => p.id === id)) id = null
          if (!id) id = list[0]?.id ?? null

          if (id) {
            await get().open(id)
          } else {
            // No project yet — start BLANK (the honest default), not the demo flat. The demo
            // is reachable on the home screen via "try an example".
            await get().startProject(emptyScene('Untitled'), 'Untitled')
          }
          set({ booted: true, status: 'saved' })
        } catch {
          // Backend unreachable — the app still runs on localStorage; mark offline.
          set({ booted: true, status: 'offline' })
        }
      },

      open: async (id) => {
        const p = await api.getProject(id)
        hydrating = true
        useScene.getState().setScene(p.scene as Scene)
        hydrating = false
        set({ currentId: id, status: 'saved' })
      },

      // Create a project backed by a given scene, load it, and make it current.
      startProject: async (scene, name) => {
        hydrating = true
        useScene.getState().setScene(scene)
        hydrating = false
        const p = await api.createProject(name, scene)
        set((s) => ({ currentId: p.id, list: [summary(p), ...s.list], status: 'saved' }))
      },

      // A new project starts BLANK — no more booting everyone into the demo flat.
      newProject: async (name = 'Untitled') => {
        track('project_created')
        await get().startProject(emptyScene(name), name)
      },

      // The demo is now an explicit choice, not the default.
      newExample: async () => {
        track('example_opened')
        await get().startProject(structuredClone(DEMO_SCENE), DEMO_SCENE.name || 'Example flat')
      },

      save: async () => {
        const id = get().currentId
        if (!id) return
        set({ status: 'saving' })
        try {
          await api.updateProject(id, { scene: useScene.getState().scene })
          set({ status: 'saved' })
        } catch {
          set({ status: 'error' })
        }
      },

      rename: async (name) => {
        const id = get().currentId
        if (!id) return
        try {
          await api.updateProject(id, { name })
          set((s) => ({ list: s.list.map((p) => (p.id === id ? { ...p, name } : p)) }))
        } catch {
          set({ status: 'error' })
        }
      },

      remove: async (id) => {
        try {
          await api.deleteProject(id)
        } catch {
          /* best-effort; list refreshes on next boot */
        }
        set((s) => ({ list: s.list.filter((p) => p.id !== id) }))
      },
    }),
    {
      name: 'wright.projects',
      // Only the pointer survives a reload; the list + live status are re-fetched on boot.
      partialize: (s) => ({ currentId: s.currentId }),
    },
  ),
)

/**
 * Start syncing scene edits to the backend. Call once on app mount; returns an unsubscribe.
 * Debounced so a burst of edits collapses into one save, and never fires while hydrating or
 * before boot has established a current project.
 */
export function startAutoSave(delayMs = 800): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined
  return useScene.subscribe((state, prev) => {
    if (hydrating || state.scene === prev.scene) return
    const { booted, currentId } = useProjects.getState()
    if (!booted || !currentId) return
    useProjects.setState({ status: 'saving' })
    clearTimeout(timer)
    timer = setTimeout(() => void useProjects.getState().save(), delayMs)
  })
}
