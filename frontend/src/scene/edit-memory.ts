/**
 * Session memory — a rolling log of the most recent successful scene edits, surfaced
 * to the Resolver so it can resolve back-references like "the wall I just painted",
 * "the sofa", "what I added last". The backend is stateless (main.tex §3), so this
 * lives on the client and ships in each /api/chat body alongside the scene snapshot.
 *
 * We keep this deliberately small (last 8 entries) — too much history dilutes the
 * model's context; the most recent few are what "the / it / that" actually refer to.
 */
import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type EditRecord =
  | { kind: 'wall_material';  wall: string;    material: string;   at: number }
  | { kind: 'floor_material'; region: string;  material: string;   at: number }
  | { kind: 'place_object';   itemId: string;  assetKey: string;   category: string; where: string; at: number }
  | { kind: 'move_object';    itemId: string;  target: string;     at: number }
  | { kind: 'rotate_object';  itemId: string;  assetKey: string;   degrees: number; at: number }
  | { kind: 'delete_object';  itemId: string;  assetKey: string;   at: number }
  | { kind: 'swap_object';    itemId: string;  fromAsset: string;  toAsset: string; at: number }
  | { kind: 'duplicate_object'; itemId: string; assetKey: string;  at: number }
  | { kind: 'clear_region';   region: string;  count: number;      at: number }
  | { kind: 'scale_object';   itemId: string;  assetKey: string;   factor: number; at: number }
  | { kind: 'lighting';       preset: string;  at: number }
  | { kind: 'lighting_intensity'; level: number; at: number }
  | { kind: 'time_of_day';    hour: number;    at: number }
  | { kind: 'profile';        profileId: string; at: number }
  | { kind: 'annotate_construction'; annotationId: string; annotationKind: string; where: string; at: number }

const MAX_ENTRIES = 8

// Distributive Omit so each variant of the discriminated union keeps its own fields.
type DistributiveOmit<T, K extends keyof T> = T extends unknown ? Omit<T, K> : never

interface EditMemoryState {
  entries: EditRecord[]
  record: (entry: DistributiveOmit<EditRecord, 'at'>) => void
  recent: () => EditRecord[]
  clear: () => void
}

export const useEditMemory = create<EditMemoryState>()(
  persist(
    (set, get) => ({
      entries: [],
      record: (entry) =>
        set((s) => {
          const withTs = { ...entry, at: Date.now() } as EditRecord
          const next = [...s.entries, withTs]
          if (next.length > MAX_ENTRIES) next.splice(0, next.length - MAX_ENTRIES)
          return { entries: next }
        }),
      recent: () => get().entries,
      clear: () => set({ entries: [] }),
    }),
    { name: 'wright.edit-memory' },
  ),
)
