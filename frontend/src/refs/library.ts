/**
 * Reference library — the project's references as a flat, ordered collection. Replaces the
 * old spatial Studio board: arrangement carried no semantics, so cards no longer have
 * positions. What a card IS: an image URL, its factual index (W2.2), a pin flag, and a
 * caption note. The References tab renders this as a grid; the resolver retrieves from it.
 */
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { RefIndex } from './types'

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
  kind: ReferenceKind
  /** The caption Wright wrote (index.caption once indexing lands). */
  note: string
  addedAt: number
}

interface LibraryState {
  cards: ReferenceCard[]
  add: (card: Omit<ReferenceCard, 'addedAt'>) => void
  remove: (id: string) => void
  setNote: (id: string, note: string, kind?: ReferenceKind) => void
  /** Swap a transient blob: preview for the hosted URL once the upload lands. */
  setSrc: (id: string, src: string) => void
  /** Attach the factual index; the caption becomes the card note. */
  setIndex: (id: string, index: RefIndex) => void
  togglePin: (id: string) => void
  /** Replace all cards (used by the demo seed). */
  setAll: (cards: ReferenceCard[]) => void
  clear: () => void
}

export const useLibrary = create<LibraryState>()(
  persist(
    (set) => ({
      cards: [],

      add: (card) =>
        set((s) => ({ cards: [{ ...card, addedAt: Date.now() }, ...s.cards] })),

      remove: (id) =>
        set((s) => ({ cards: s.cards.filter((c) => c.id !== id) })),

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

      setAll: (cards) => set({ cards }),
      clear: () => set({ cards: [] }),
    }),
    { name: 'wright.refs.library' },
  ),
)
