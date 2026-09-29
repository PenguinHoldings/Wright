/**
 * The concept schema (concept.ts has the behaviour). Kept apart so the profile can carry a chosen
 * concept without an import cycle.
 */
import { z } from 'zod'
import { Token } from './deck'

export const Move = z.object({ token: Token, sign: z.union([z.literal(1), z.literal(-1)]), strength: z.number().min(0).max(1) })
export type Move = z.infer<typeof Move>

/** How a room is used — changes the layout, not just the products. */
export const Program = z.object({
  /** Reception seating: sofa and two chairs (default), two sofas facing (a formal salon), or a conversation circle. */
  seating: z.enum(['sofa_chairs', 'facing_sofas', 'conversation']).optional(),
  /** Reception dining seats; the table and the room's split follow (capped by what fits). */
  dining: z.union([z.literal(4), z.literal(6), z.literal(8), z.literal(10), z.literal(12)]).optional(),
  /** Living: a TV wall, or none (a sideboard and a reading chair instead). */
  tv: z.boolean().optional(),
  /** A reading corner: armchair and floor lamp (living, master). */
  reading: z.boolean().optional(),
  /** Master: a desk or dressing table instead of the dresser. */
  desk: z.boolean().optional(),
})
export type Program = z.infer<typeof Program>

export const RoomMove = z.object({
  program: Program.default({}),
  /** This room's own shift on top of the concept (the master calmer, the bath moodier). */
  moves: z.array(Move).max(4).default([]),
  /** How the room should feel, one line for the board and the walkthrough. */
  note: z.string().max(160).default(''),
})
export type RoomMove = z.infer<typeof RoomMove>

export const CONCEPT_ROOMS = ['reception', 'living', 'master', 'bedroom', 'kitchen', 'bath'] as const

export const Concept = z.object({
  id: z.string().max(24),
  name: z.string().max(48),
  /** The idea in one line: "Zamalek light: sun, old wood, a salon for twelve that never feels stiff". */
  idea: z.string().max(180),
  /** Two or three signature moves, in words. */
  signature: z.array(z.string().max(120)).max(3).default([]),
  moves: z.array(Move).max(8).default([]),
  rooms: z.partialRecord(z.enum(CONCEPT_ROOMS), RoomMove).default({}),
  by: z.enum(['designer', 'template']).default('template'),
})
export type Concept = z.infer<typeof Concept>
