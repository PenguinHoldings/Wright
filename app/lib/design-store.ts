'use client'

/**
 * The design store: the current Design (a few choices), undo history and a preview slot for
 * proposed changes. Everything else (scene, bill, spec) is derived with `compile`.
 */
import {
  compile, defaultDesign, fitBudget, setGrade, setLayout, setLook, setTaste, swap,
  type Compiled, type Design, type Grade, type Profile, type Slot, type Surface,
} from '@wright/engine'
import type { DesignStep } from '@wright/engine/agent'
import { track } from './analytics'
import type { GateCode } from './room-designer'
import { create } from 'zustand'

const STORAGE_KEY = 'wright.design.v1'

export type CameraView = { kind: 'overview' } | { kind: 'room'; roomId: string; cameraId?: string }

export type Selection =
  | { kind: 'slot'; roomId: string; slot: Slot; itemId?: string }
  | { kind: 'surface'; roomId: string; surface: Surface }
  | null

interface DesignState {
  design: Design | null
  past: Design[]
  future: Design[]
  /** A proposed design (from the agent) shown as a preview until kept or discarded. */
  preview: Design | null
  previewSummary: string | null
  showBefore: boolean
  view: CameraView
  selection: Selection
  error: string | null

  start: (planId: string, lookId?: string, grade?: Grade) => void
  /** Replace the design with a fresh history (a newly built or reopened design). */
  open: (d: Design) => void
  load: () => boolean
  apply: (next: Design) => void
  swap: (roomId: string, target: Slot | Surface, optionId: string, scope?: 'room' | 'home') => void
  setLook: (lookId: string) => void
  /** Replace the taste profile (sliders, style edits); choices re-derive from taste. */
  setTaste: (profile: Profile) => void
  setGrade: (grade: Grade, roomId?: string) => void
  setLayout: (roomId: string, layoutId: string) => void
  fitBudget: (budget: number, priorities?: string[]) => ReturnType<typeof fitBudget> | null
  undo: () => void
  redo: () => void
  propose: (next: Design, summary?: string) => void
  keepPreview: () => void
  discardPreview: () => void
  setShowBefore: (v: boolean) => void
  setView: (view: CameraView) => void
  select: (s: Selection) => void
  clearError: () => void
  /** The room the designer is working on, and how far it has got. */
  designing: { roomId: string; step: DesignStep } | null
  /** Why the designer stopped short of a call (sign in, or the free allowance is used): the app offers the way on. */
  gate: { code: GateCode; limit?: number } | null
  closeGate: () => void
  /** Have the designer design (or redesign) one room; the result becomes the design, undoable. */
  designRoom: (roomId: string) => Promise<void>
  /** Ask the designer to change a designed room in words; the change is previewed (keep or undo). Resolves to what changed. */
  reviseRoom: (roomId: string, request: string) => Promise<string>
}

function persist(d: Design | null) {
  try {
    if (d) localStorage.setItem(STORAGE_KEY, JSON.stringify(d))
  } catch { /* storage unavailable — the session still works */ }
}

export const useDesign = create<DesignState>((set, get) => {
  const commit = (next: Design) => {
    const { design, past } = get()
    set({ design: next, past: design ? [...past.slice(-49), design] : past, future: [], error: null })
    persist(next)
  }
  const guarded = (fn: (d: Design) => Design) => {
    const d = get().design
    if (!d) return
    try {
      commit(fn(d))
    } catch (err) {
      set({ error: (err as Error).message })
    }
  }
  return {
    design: null,
    past: [],
    future: [],
    preview: null,
    previewSummary: null,
    showBefore: false,
    view: { kind: 'overview' },
    selection: null,
    error: null,
    designing: null,
    gate: null,
    closeGate: () => set({ gate: null }),

    start: (planId, lookId, grade) => {
      const d = defaultDesign(planId, lookId, grade)
      set({ design: d, past: [], future: [], preview: null, selection: null, view: { kind: 'overview' } })
      persist(d)
    },
    open: (d) => {
      compile(d) // validates
      set({ design: d, past: [], future: [], preview: null, selection: null, view: { kind: 'overview' }, error: null })
      persist(d)
    },
    load: () => {
      try {
        const raw = localStorage.getItem(STORAGE_KEY)
        if (!raw) return false
        const d = JSON.parse(raw) as Design
        compile(d) // validates
        set({ design: d })
        return true
      } catch {
        return false
      }
    },
    apply: (next) => commit(next),
    swap: (roomId, target, optionId, scope = 'room') => guarded((d) => swap(d, roomId, target, optionId, scope)),
    setLook: (lookId) => guarded((d) => setLook(d, lookId)),
    setTaste: (profile) => guarded((d) => setTaste(d, profile)),
    setGrade: (grade, roomId) => guarded((d) => setGrade(d, grade, roomId)),
    setLayout: (roomId, layoutId) => guarded((d) => setLayout(d, roomId, layoutId)),
    fitBudget: (budget, priorities) => {
      const d = get().design
      if (!d) return null
      const r = fitBudget(d, budget, priorities)
      commit(r.design)
      return r
    },
    undo: () => {
      const { past, design, future } = get()
      const prev = past[past.length - 1]
      if (!prev || !design) return
      set({ design: prev, past: past.slice(0, -1), future: [design, ...future] })
      persist(prev)
    },
    redo: () => {
      const { past, design, future } = get()
      const next = future[0]
      if (!next || !design) return
      set({ design: next, past: [...past, design], future: future.slice(1) })
      persist(next)
    },
    propose: (next, summary) => set({ preview: next, previewSummary: summary ?? null, showBefore: false }),
    keepPreview: () => {
      const p = get().preview
      if (p) commit(p)
      set({ preview: null, previewSummary: null, showBefore: false })
    },
    discardPreview: () => set({ preview: null, previewSummary: null, showBefore: false }),
    setShowBefore: (v) => set({ showBefore: v }),
    setView: (view) => set({ view, selection: null }),
    select: (selection) => set({ selection }),
    clearError: () => set({ error: null }),
    designRoom: async (roomId) => {
      const d = get().design
      if (!d || get().designing) return
      set({ designing: { roomId, step: 'planning' }, selection: null, error: null })
      try {
        const { designRoomInApp } = await import('./room-designer')
        const r = await designRoomInApp({ ...d, designer: true }, roomId, (step) => set({ designing: { roomId, step } }))
        commit(r.design)
        track('room_designed', { room: roomId, standin: r.fake, real: r.real.chosen, pieces: r.real.of })
      } catch (err) {
        const g = err as { code?: GateCode; limit?: number }
        if (g.code) { track('designer_gate', { code: g.code, at: 'design' }); set({ gate: { code: g.code, limit: g.limit } }) }
        else set({ error: `The designer couldn't finish this room: ${(err as Error).message}` })
      } finally {
        set({ designing: null })
      }
    },
    reviseRoom: async (roomId, request) => {
      const d = get().design
      if (!d) return ''
      if (get().designing) throw new Error('Your designer is still working — one change at a time.')
      set({ designing: { roomId, step: 'revising' }, selection: null, error: null })
      try {
        const { reviseRoomInApp } = await import('./room-designer')
        const r = await reviseRoomInApp(d, roomId, request, (step) => set({ designing: { roomId, step } }))
        if (!r.changes.length) return 'Nothing to change for that. Say what to add, take out or replace.'
        const summary = r.changes.join(' ')
        get().propose(r.design, summary)
        return summary
      } catch (err) {
        const g = err as { code?: GateCode; limit?: number }
        if (g.code) { track('designer_gate', { code: g.code, at: 'change' }); set({ gate: { code: g.code, limit: g.limit } }) }
        throw err
      } finally {
        set({ designing: null })
      }
    },
  }
})

/** The design currently shown (preview wins unless the user is peeking at "before"). */
export function shownDesign(s: Pick<DesignState, 'design' | 'preview' | 'showBefore'>): Design | null {
  return s.preview && !s.showBefore ? s.preview : s.design
}

const compileCache = new Map<string, Compiled>()
export function compiled(d: Design): Compiled {
  const key = JSON.stringify(d)
  let c = compileCache.get(key)
  if (!c) {
    c = compile(d)
    compileCache.set(key, c)
    if (compileCache.size > 40) compileCache.delete(compileCache.keys().next().value!)
  }
  return c
}

export const egp = (n: number) =>
  n >= 1_000_000 ? `EGP ${(n / 1_000_000).toFixed(2)}M` : `EGP ${Math.round(n).toLocaleString('en-US')}`

export const egpFull = (n: number) => `EGP ${Math.round(n).toLocaleString('en-US')}`
