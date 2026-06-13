/**
 * Style Profile store (The Studio) — the persistent aesthetic identity that conditions
 * every decision (main.tex §2.3). v1 profiles are hand-authored and served by the backend;
 * the active profile is consulted by the Resolver and the Render.
 */
import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export interface StyleProfile {
  id: string
  name: string
  description: string
  reference_images?: string[]
  material_palette: Record<string, string[]>
  object_preferences: Record<string, string>
  lighting_default: string
  mood_keywords: string[]
  render_style_prompt: string
  /** Per-tool phrasing used by ChatPanel as the "thinking aloud" line before a tool
   *  fires. Falls back to a generic phrase when the profile doesn't define one. */
  voice?: Record<string, string>
}

interface StyleProfileState {
  profiles: StyleProfile[]
  activeId: string
  load: () => Promise<void>
  setActive: (id: string) => void
  active: () => StyleProfile | undefined
}

export const useStyleProfile = create<StyleProfileState>()(
  persist(
    (set, get) => ({
      profiles: [],
      activeId: 'japandi',
      load: async () => {
        const res = await fetch('/api/catalog/profiles')
        if (res.ok) {
          const profiles: StyleProfile[] = await res.json()
          set((s) => ({ profiles, activeId: profiles.some((p) => p.id === s.activeId) ? s.activeId : profiles[0]?.id ?? s.activeId }))
        }
      },
      setActive: (id) => set({ activeId: id }),
      active: () => get().profiles.find((p) => p.id === get().activeId),
    }),
    { name: 'wright.profile', partialize: (s) => ({ activeId: s.activeId }) },
  ),
)
