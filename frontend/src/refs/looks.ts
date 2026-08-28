/**
 * Looks (W2.5) — curated starting points. A Look is honest: a name, a set of seed
 * decisions (written into the confirmed-decisions log, visibly, like any user choice),
 * and a render bridge (profile_id → render_style_prompt). Choosing one never installs
 * hidden weights — everything it does is inspectable in the Session panel afterward.
 */
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { useDecisions } from './decisions'
import { useStyleProfile } from './profile-bridge'
import { apiUrl } from '../api-base'
import { once } from '../once'

export interface Look {
  id: string
  name: string
  description: string
  profile_id: string
  decisions: { key: string; value: string }[]
}

interface LooksState {
  looks: Look[]
  activeId: string | null
  load: () => Promise<void>
  choose: (id: string) => void
}

export const useLooks = create<LooksState>()(
  persist(
    (set, get) => ({
      looks: [],
      activeId: null,
      // Deduped: Home mounts this and StrictMode doubles every effect in dev.
      load: once(async () => {
        try {
          const res = await fetch(apiUrl('/api/catalog/looks'))
          if (res.ok) {
            const looks = (await res.json()) as Look[]
            if (Array.isArray(looks)) set({ looks })
          }
        } catch { /* backend down — Looks simply don't render */ }
      }),
      choose: (id) => {
        const look = get().looks.find((l) => l.id === id)
        if (!look) return
        set({ activeId: id })
        // Seed the decision log — same log, same visibility, same override rules as
        // any user choice. The render keeps working through the bridged profile.
        for (const d of look.decisions) useDecisions.getState().record(d.key, d.value)
        useStyleProfile.getState().setActive(look.profile_id)
      },
    }),
    { name: 'wright.look', partialize: (s) => ({ activeId: s.activeId }) as unknown as LooksState },
  ),
)
