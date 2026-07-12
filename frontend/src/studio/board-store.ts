/**
 * Studio board state. References live on a free canvas — position, rotation, size — and
 * carry a typed extraction note that Wright wrote when the reference was added. The board
 * persists to localStorage so a designer can leave and come back to the same arrangement.
 */
import { create } from 'zustand'
import { persist, createJSONStorage, type StateStorage } from 'zustand/middleware'
import type { RefIndex } from '../refs/types'

// Drag emits a state change per pointer event. Writing localStorage 60 Hz × N cards
// causes stutter; debouncing the writes hides the cost while still surviving reloads.
function debouncedLocalStorage(delayMs = 250): StateStorage {
  const pending = new Map<string, { value: string; timer: ReturnType<typeof setTimeout> }>()
  const flush = (key: string) => {
    const p = pending.get(key)
    if (!p) return
    clearTimeout(p.timer)
    try { localStorage.setItem(key, p.value) } catch { /* quota / private mode */ }
    pending.delete(key)
  }
  if (typeof window !== 'undefined') {
    // Make sure we don't lose the latest state if the tab is closed mid-debounce.
    window.addEventListener('pagehide', () => pending.forEach((_, k) => flush(k)))
  }
  return {
    getItem: (k) => {
      const p = pending.get(k)
      if (p) return p.value
      try { return localStorage.getItem(k) } catch { return null }
    },
    setItem: (k, value) => {
      const existing = pending.get(k)
      if (existing) clearTimeout(existing.timer)
      pending.set(k, { value, timer: setTimeout(() => flush(k), delayMs) })
    },
    removeItem: (k) => {
      const existing = pending.get(k)
      if (existing) clearTimeout(existing.timer)
      pending.delete(k)
      try { localStorage.removeItem(k) } catch { /* noop */ }
    },
  }
}

export type ReferenceKind = 'object' | 'source' | 'mood' | 'material' | 'spatial' | 'unknown'

/** How the reference entered the library. Seed cards ship pre-baked indexes. */
export type ReferenceSource = 'upload' | 'paste' | 'url' | 'seed'

export interface ReferenceCard {
  id: string
  /** Image URL — hosted (fal) for imports, local /refs/* for the seed set. A blob: URL
   *  may appear transiently while an upload is in flight; it never persists usefully. */
  src: string
  /** Import path (W2.1). Older persisted cards may lack it. */
  source?: ReferenceSource
  /** Factual index (W2.2), filled async after import. Absent = not retrievable. */
  index?: RefIndex
  /** Pinned refs ride along in every resolver turn (text index only). */
  pinned?: boolean
  /** Free position on the canvas, in canvas pixels relative to the canvas origin. */
  x: number
  y: number
  /** Slight rotation in degrees, for tactile feel. */
  rotation: number
  /** Card width in pixels; height auto from aspect. Cards come in three sizes for visual
   *  rhythm — sm/md/lg. */
  width: number
  kind: ReferenceKind
  /** The handwritten marginalia Wright wrote. Empty until extraction completes. */
  note: string
  /** When the note finished animating; used to suppress re-animation on subsequent renders. */
  noteAnimatedAt?: number
  addedAt: number
  /** Stacking order. Bumped on bringToFront; persisted so layering survives reloads. */
  z?: number
  /** Increments any time the card's centre wraps across a canvas edge. The render
   *  layer reads this to suppress CSS position transitions on the wrap frame so the
   *  toroidal seam looks instantaneous rather than a long animated slide. */
  wrapVersion?: number
}

interface Bounds { w: number; h: number }

interface BoardState {
  cards: ReferenceCard[]
  selectedIds: string[]
  zCounter: number
  /** Canvas size in pixels — the board is toroidal, so cards wrap modulo bounds.
   *  Set by StudioBoard via a ResizeObserver. */
  bounds: Bounds
  setBounds: (w: number, h: number) => void
  add: (card: Omit<ReferenceCard, 'addedAt'>) => void
  move: (id: string, x: number, y: number) => void
  remove: (id: string) => void
  removeMany: (ids: string[]) => void
  setNote: (id: string, note: string, kind?: ReferenceKind) => void
  /** Swap a transient blob: preview for the hosted URL once the upload lands. */
  setSrc: (id: string, src: string) => void
  /** Attach the factual index; the caption becomes the card note. */
  setIndex: (id: string, index: RefIndex) => void
  togglePin: (id: string) => void
  setWidth: (id: string, width: number) => void
  markNoteAnimated: (id: string) => void
  select: (id: string, additive?: boolean) => void
  clearSelection: () => void
  bringToFront: (id: string) => void
  /** Replace all cards (used by the demo seed). */
  setAll: (cards: ReferenceCard[]) => void
  clear: () => void
}

// Cards bump each other rather than stack. The leader (dragging/resizing/just-added)
// stays pinned by user intent; every overlap pushes the *other* card outward.
//
// Stability matters here — the previous implementation chose the push axis by the
// smaller overlap, which flips as the leader crosses ~45° relative to a neighbour and
// produced visible snap-back jitter. We now choose the push axis from the *line
// between centres*, which is stable as the leader moves smoothly. The push amount is
// always exactly enough to clear, so cards never bounce or oscillate.
//
// Cascades (non-leader pairs) resolve over a few iterations; cards that are nearly
// concentric get a deterministic nudge so we never deadlock on a degenerate vector.
const IMG_H_OVER_W = 5 / 4
const PAD = 12
const EPS = 0.01

interface Box { x: number; y: number; w: number; h: number; cx: number; cy: number }

function box(c: ReferenceCard): Box {
  const w = c.width + PAD * 2
  const h = c.width * IMG_H_OVER_W + PAD * 2
  const x = c.x - PAD
  const y = c.y - PAD
  return { x, y, w, h, cx: x + w / 2, cy: y + h / 2 }
}

/** Push `b` out of `a` along the centre-to-centre axis. null if disjoint. */
function pushOut(a: Box, b: Box, idxA: number, idxB: number): { dx: number; dy: number } | null {
  const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)
  const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)
  if (ox <= 0 || oy <= 0) return null

  let dx = b.cx - a.cx
  let dy = b.cy - a.cy
  // Degenerate case: cards are (nearly) concentric. Pick a deterministic axis from
  // the index pair so the result is stable across renders.
  if (Math.abs(dx) < EPS && Math.abs(dy) < EPS) {
    dx = (idxB - idxA) || 1
    dy = 0
  }

  if (Math.abs(dx) >= Math.abs(dy)) {
    return { dx: dx >= 0 ? ox : -ox, dy: 0 }
  }
  return { dx: 0, dy: dy >= 0 ? oy : -oy }
}

/** Toroidal push: consider the 9 wrapped positions of `b` and use whichever variant
 *  is closest to `a` (so cards on opposite edges of the canvas can still see each
 *  other through the seam). Push delta is applied to b's actual position. */
function pushOutToroidal(a: Box, bBox: Box, bounds: Bounds, idxA: number, idxB: number): { dx: number; dy: number } | null {
  if (bounds.w <= 0 || bounds.h <= 0) return pushOut(a, bBox, idxA, idxB)
  let bestBox = bBox
  let bestDist = (bBox.cx - a.cx) ** 2 + (bBox.cy - a.cy) ** 2
  for (const sx of [-bounds.w, 0, bounds.w]) {
    for (const sy of [-bounds.h, 0, bounds.h]) {
      if (sx === 0 && sy === 0) continue
      const cx = bBox.cx + sx
      const cy = bBox.cy + sy
      const d = (cx - a.cx) ** 2 + (cy - a.cy) ** 2
      if (d < bestDist) {
        bestDist = d
        bestBox = { x: bBox.x + sx, y: bBox.y + sy, w: bBox.w, h: bBox.h, cx, cy }
      }
    }
  }
  return pushOut(a, bestBox, idxA, idxB)
}

/** Wrap a card so its centre lands inside [0, w) × [0, h). No-op if bounds unknown. */
function wrapCard(c: ReferenceCard, b: Bounds): ReferenceCard {
  if (b.w <= 0 || b.h <= 0) return c
  const hPx = c.width * IMG_H_OVER_W
  const cx = c.x + c.width / 2
  const cy = c.y + hPx / 2
  const wrappedCx = ((cx % b.w) + b.w) % b.w
  const wrappedCy = ((cy % b.h) + b.h) % b.h
  if (wrappedCx === cx && wrappedCy === cy) return c
  return {
    ...c,
    x: wrappedCx - c.width / 2,
    y: wrappedCy - hPx / 2,
    wrapVersion: (c.wrapVersion ?? 0) + 1,
  }
}

function resolveCollisions(cards: ReferenceCard[], leaderId: string, bounds: Bounds, maxIter = 8): ReferenceCard[] {
  if (cards.length < 2) return cards.map((c) => wrapCard(c, bounds))
  const out = cards.map((c) => ({ ...c }))
  for (let iter = 0; iter < maxIter; iter++) {
    let moved = false
    for (let i = 0; i < out.length; i++) {
      const a = box(out[i])
      for (let j = 0; j < out.length; j++) {
        if (i === j) continue
        if (out[j].id === leaderId) continue
        const v = pushOutToroidal(a, box(out[j]), bounds, i, j)
        if (v) {
          out[j] = { ...out[j], x: out[j].x + v.dx, y: out[j].y + v.dy }
          moved = true
        }
      }
    }
    if (!moved) break
  }
  // Wrap everyone (leader included) so positions stay in canonical centre frame.
  return out.map((c) => wrapCard(c, bounds))
}

export const useBoard = create<BoardState>()(
  persist(
    (set) => ({
      cards: [],
      selectedIds: [],
      zCounter: 1,
      bounds: { w: 1600, h: 900 },

      setBounds: (w, h) =>
        set((s) => {
          if (w === s.bounds.w && h === s.bounds.h) return s
          const next = { w, h }
          // Re-wrap (don't reflow collisions) so cards already on-board snap to the
          // new toroidal frame after a viewport resize.
          return { bounds: next, cards: s.cards.map((c) => wrapCard(c, next)) }
        }),

      add: (card) =>
        set((s) => {
          const fresh: ReferenceCard = { ...card, addedAt: Date.now(), z: s.zCounter + 1 }
          return {
            cards: resolveCollisions([...s.cards, fresh], fresh.id, s.bounds),
            zCounter: s.zCounter + 1,
          }
        }),

      move: (id, x, y) =>
        set((s) => {
          const next = s.cards.map((c) => (c.id === id ? { ...c, x, y } : c))
          return { cards: resolveCollisions(next, id, s.bounds) }
        }),

      remove: (id) =>
        set((s) => ({
          cards: s.cards.filter((c) => c.id !== id),
          selectedIds: s.selectedIds.filter((sid) => sid !== id),
        })),

      removeMany: (ids) =>
        set((s) => {
          const drop = new Set(ids)
          return {
            cards: s.cards.filter((c) => !drop.has(c.id)),
            selectedIds: s.selectedIds.filter((sid) => !drop.has(sid)),
          }
        }),

      setNote: (id, note, kind) =>
        set((s) => ({
          cards: s.cards.map((c) => (c.id === id ? { ...c, note, kind: kind ?? c.kind } : c)),
        })),

      setSrc: (id, src) =>
        set((s) => ({
          cards: s.cards.map((c) => (c.id === id ? { ...c, src } : c)),
        })),

      setIndex: (id, index) =>
        set((s) => ({
          cards: s.cards.map((c) => (c.id === id ? { ...c, index, note: index.caption || c.note } : c)),
        })),

      togglePin: (id) =>
        set((s) => ({
          cards: s.cards.map((c) => (c.id === id ? { ...c, pinned: !c.pinned } : c)),
        })),

      setWidth: (id, width) =>
        set((s) => {
          const clamped = Math.max(120, Math.min(560, width))
          const next = s.cards.map((c) => (c.id === id ? { ...c, width: clamped } : c))
          return { cards: resolveCollisions(next, id, s.bounds) }
        }),

      markNoteAnimated: (id) =>
        set((s) => ({
          cards: s.cards.map((c) => (c.id === id ? { ...c, noteAnimatedAt: Date.now() } : c)),
        })),

      select: (id, additive) =>
        set((s) => {
          const has = s.selectedIds.includes(id)
          if (additive) {
            return { selectedIds: has ? s.selectedIds.filter((sid) => sid !== id) : [...s.selectedIds, id] }
          }
          return { selectedIds: [id] }
        }),

      clearSelection: () => set({ selectedIds: [] }),

      bringToFront: (id) =>
        set((s) => {
          const next = s.zCounter + 1
          return {
            zCounter: next,
            cards: s.cards.map((c) => (c.id === id ? { ...c, z: next } : c)),
          }
        }),

      setAll: (cards) =>
        set((s) => {
          const maxZ = cards.reduce((m, c) => Math.max(m, c.z ?? 0), 0)
          // Resolve any authored overlaps by pinning the first card and pushing the
          // rest into editorial space.
          const resolved = cards.length > 0 ? resolveCollisions(cards, cards[0].id, s.bounds) : cards
          return { cards: resolved, selectedIds: [], zCounter: maxZ + 1 }
        }),
      clear: () => set({ cards: [], selectedIds: [], zCounter: 1 }),
    }),
    {
      name: 'wright.studio.board',
      storage: createJSONStorage(() => debouncedLocalStorage(250)),
      // Selection is ephemeral — don't carry it across reloads.
      partialize: (s) => ({ cards: s.cards, zCounter: s.zCounter }) as unknown as BoardState,
    },
  ),
)
