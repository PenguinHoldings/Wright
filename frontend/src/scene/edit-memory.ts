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

export type EditBody =
  | { kind: 'wall_material';  wall: string;    material: string }
  | { kind: 'floor_material'; region: string;  material: string }
  | { kind: 'place_object';   itemId: string;  assetKey: string;   category: string; where: string }
  | { kind: 'move_object';    itemId: string;  target: string }
  | { kind: 'rotate_object';  itemId: string;  assetKey: string;   degrees: number }
  | { kind: 'delete_object';  itemId: string;  assetKey: string }
  | { kind: 'swap_object';    itemId: string;  fromAsset: string;  toAsset: string }
  | { kind: 'duplicate_object'; itemId: string; assetKey: string }
  | { kind: 'clear_region';   region: string;  count: number }
  | { kind: 'scale_object';   itemId: string;  assetKey: string;   factor: number }
  | { kind: 'lighting';       preset: string }
  | { kind: 'lighting_intensity'; level: number }
  | { kind: 'time_of_day';    hour: number }
  | { kind: 'profile';        profileId: string }
  | { kind: 'annotate_construction'; annotationId: string; annotationKind: string; where: string }

/** Who made the edit. The agent and the user both drive the same mutators (ItemGizmo
 *  dispatches real tool calls), so without this the log cannot tell "you moved the sofa"
 *  from "the user moved the sofa by hand" -- and a manual correction right after an agent
 *  placement is exactly the signal worth not overwriting. */
export type EditActor = 'user' | 'agent'

export type EditRecord = EditBody & { at: number; actor: EditActor }

const MAX_ENTRIES = 8

interface EditMemoryState {
  entries: EditRecord[]
  record: (entry: EditBody, actor?: EditActor) => void
  recent: () => EditRecord[]
  clear: () => void
}

export const useEditMemory = create<EditMemoryState>()(
  persist(
    (set, get) => ({
      entries: [],
      record: (entry, actor = 'agent') =>
        set((s) => {
          const withTs = { ...entry, at: Date.now(), actor } as EditRecord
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
