/**
 * Render-style bridge — the legacy profile store, kept ONLY because the render path and
 * the `apply_style_profile` tool still key off a backend profile id (Looks map to one via
 * `profile_id`). No taste object: nothing here conditions the resolver. Retire this file
 * when W5 moves the render contract to `look_id` → render_style_prompt.
 */
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { apiUrl } from '../api-base'
import { once } from '../once'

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
      // Deduped: App boots this and StrictMode doubles every effect in dev.
      load: once(async () => {
        const res = await fetch(apiUrl('/api/catalog/profiles'))
        if (res.ok) {
          const profiles: StyleProfile[] = await res.json()
          set((s) => ({ profiles, activeId: profiles.some((p) => p.id === s.activeId) ? s.activeId : profiles[0]?.id ?? s.activeId }))
        }
      }),
      setActive: (id) => set({ activeId: id }),
      active: () => get().profiles.find((p) => p.id === get().activeId),
    }),
    { name: 'wright.profile', partialize: (s) => ({ activeId: s.activeId }) },
  ),
)
