import { create } from 'zustand'

export interface StyleProfile {
  id: string
  name: string
  description: string
  reference_images: string[]
  material_palette: {
    walls: string[]
    floors: string[]
    accent?: string[]
  }
  object_preferences: Record<string, string>
  lighting_default: string
  mood_keywords: string[]
  render_style_prompt: string
}

interface StyleProfileState {
  profiles: StyleProfile[]
  activeId: string
  setProfiles: (profiles: StyleProfile[]) => void
  setActive: (id: string) => void
  getActive: () => StyleProfile | null
}

const STORAGE_KEY = 'wright_active_profile'

export const useStyleProfile = create<StyleProfileState>((set, get) => ({
  profiles: [],
  activeId: localStorage.getItem(STORAGE_KEY) ?? 'japandi',

  setProfiles(profiles) {
    set({ profiles })
  },

  setActive(id) {
    localStorage.setItem(STORAGE_KEY, id)
    set({ activeId: id })
  },

  getActive() {
    const { profiles, activeId } = get()
    return profiles.find((p) => p.id === activeId) ?? profiles[0] ?? null
  },
}))
