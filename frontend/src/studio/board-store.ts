/**
 * Studio board state. References live on a free canvas — position, rotation, size — and
 * carry a typed extraction note that Wright wrote when the reference was added. The board
 * persists to localStorage so a designer can leave and come back to the same arrangement.
 */
import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type ReferenceKind = 'object' | 'source' | 'mood' | 'material' | 'spatial' | 'unknown'

export interface ReferenceCard {
  id: string
  /** Image URL — local /refs/* path or a blob: URL from a drop-upload. */
  src: string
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
}

interface BoardState {
  cards: ReferenceCard[]
  add: (card: Omit<ReferenceCard, 'addedAt'>) => void
  move: (id: string, x: number, y: number) => void
  remove: (id: string) => void
  setNote: (id: string, note: string, kind?: ReferenceKind) => void
  markNoteAnimated: (id: string) => void
  /** Replace all cards (used by the demo seed). */
  setAll: (cards: ReferenceCard[]) => void
  clear: () => void
}

export const useBoard = create<BoardState>()(
  persist(
    (set) => ({
      cards: [],

      add: (card) =>
        set((s) => ({ cards: [...s.cards, { ...card, addedAt: Date.now() }] })),

      move: (id, x, y) =>
        set((s) => ({ cards: s.cards.map((c) => (c.id === id ? { ...c, x, y } : c)) })),

      remove: (id) =>
        set((s) => ({ cards: s.cards.filter((c) => c.id !== id) })),

      setNote: (id, note, kind) =>
        set((s) => ({
          cards: s.cards.map((c) => (c.id === id ? { ...c, note, kind: kind ?? c.kind } : c)),
        })),

      markNoteAnimated: (id) =>
        set((s) => ({
          cards: s.cards.map((c) => (c.id === id ? { ...c, noteAnimatedAt: Date.now() } : c)),
        })),

      setAll: (cards) => set({ cards }),
      clear: () => set({ cards: [] }),
    }),
    { name: 'wright.studio.board' },
  ),
)
