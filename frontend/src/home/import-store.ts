/**
 * Floor-plan import flow state. Tracing-first: the editor opens on the plan immediately
 * and the user draws/labels rooms directly. The VLM read runs in the background as a
 * PREFILL only — if it lands before the user has touched anything, its rooms appear;
 * once the user has drawn or edited, the read never clobbers their work. Session-only.
 */
import { create } from 'zustand'
import { uploadRefImage } from '../refs/client'
import type { PlanRead, PlanRoom } from '../scene/from-plan'

const EMPTY_READ: PlanRead = { rooms: [], doors: [], windows: [], total_area_m2: null }

interface ImportState {
  status: 'idle' | 'review'
  /** Object URL for the local preview (the trace editor draws on this). */
  preview: string | null
  /** Natural image dimensions — needed to de-normalize 0-1000 boxes. */
  imgW: number
  imgH: number
  read: PlanRead
  /** True while the background VLM prefill is in flight. */
  reading: boolean
  /** Set on the first user edit — from then on the prefill is discarded. */
  touched: boolean
  start: (file: File) => Promise<void>
  patchRoom: (index: number, patch: Partial<PlanRoom>) => void
  removeRoom: (index: number) => void
  /** Add a room at a traced box (or a default centered one). */
  addRoom: (box?: PlanRoom['box_2d']) => void
  cancel: () => void
}

export const useImport = create<ImportState>((set, get) => ({
  status: 'idle',
  preview: null,
  imgW: 0,
  imgH: 0,
  read: EMPTY_READ,
  reading: false,
  touched: false,

  start: async (file) => {
    const prev = get().preview
    if (prev) URL.revokeObjectURL(prev)
    const preview = URL.createObjectURL(file)
    const dims = await new Promise<{ w: number; h: number }>((resolve, reject) => {
      const img = new Image()
      img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight })
      img.onerror = reject
      img.src = preview
    }).catch(() => null)
    if (!dims) { URL.revokeObjectURL(preview); return }

    // The trace editor opens NOW — the user never waits on a model.
    set({ status: 'review', preview, imgW: dims.w, imgH: dims.h, read: EMPTY_READ, reading: true, touched: false })

    // Background prefill: best-effort, discarded if the user got there first.
    try {
      const url = await uploadRefImage(file)
      if (!url) throw new Error('no upload')
      const res = await fetch('/api/floorplan/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image_url: url }),
      })
      if (!res.ok) throw new Error(`read failed (${res.status})`)
      const read = (await res.json()) as PlanRead
      const s = get()
      if (s.status === 'review' && !s.touched) set({ read })
      else if (s.status === 'review') set({ read: { ...s.read, doors: read.doors, windows: read.windows } })
    } catch { /* tracing works without the read */ } finally {
      set((s) => (s.status === 'review' ? { reading: false } : s))
    }
  },

  patchRoom: (index, patch) =>
    set((s) => ({
      touched: true,
      read: { ...s.read, rooms: s.read.rooms.map((r, i) => (i === index ? { ...r, ...patch } : r)) },
    })),

  removeRoom: (index) =>
    set((s) => ({
      touched: true,
      read: { ...s.read, rooms: s.read.rooms.filter((_, i) => i !== index) },
    })),

  addRoom: (box) =>
    set((s) => {
      const room: PlanRoom = {
        name: `Room ${s.read.rooms.length + 1}`,
        category: 'living',
        stated_width_m: null,
        stated_depth_m: null,
        box_2d: box ?? [420, 420, 580, 580],
      }
      return { touched: true, read: { ...s.read, rooms: [...s.read.rooms, room] } }
    }),

  cancel: () => {
    const prev = get().preview
    if (prev) URL.revokeObjectURL(prev)
    set({ status: 'idle', preview: null, read: EMPTY_READ, reading: false, touched: false })
  },
}))
