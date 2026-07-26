/**
 * Whether this project has been committed to build, and on what terms.
 *
 * Deliberately thin, and deliberately NOT a payment record: reserving a build in Wright
 * schedules a crew and locks the specification — no card is taken here and no money moves.
 * The figure stored is the deposit the buyer is agreeing to, not one that has been charged.
 *
 * Persisted so a reserved project still reads as reserved after a reload.
 */
import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export interface BuildOrder {
  /** Job reference at the moment of reservation (see programme.ts). */
  reference: string
  /** Contract value agreed — the bill total when the build was reserved. */
  total: number
  /** Deposit due to mobilise. Agreed, not charged. */
  deposit: number
  /** Expected completion, as an ISO date string (Date doesn't survive JSON). */
  completesOn: string
  reservedAt: number
}

interface BuildState {
  order: BuildOrder | null
  reserve: (order: Omit<BuildOrder, 'reservedAt'>) => void
  cancel: () => void
}

export const useBuildOrder = create<BuildState>()(
  persist(
    (set) => ({
      order: null,
      reserve: (order) => set({ order: { ...order, reservedAt: Date.now() } }),
      cancel: () => set({ order: null }),
    }),
    { name: 'wright.build.v1' },
  ),
)
