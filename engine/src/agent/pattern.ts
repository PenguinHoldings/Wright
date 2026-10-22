/**
 * Arrangement patterns (docs/archive/designer-agent.md §Solver): how designers arrange a kind of group — a
 * conversation group, a dining set, a bed wall, a games table — written as DATA (data/patterns), in a
 * small vocabulary of spatial relations. The solver (arrange.ts) knows the relations, not the
 * patterns: a new room type or a new way of arranging is a new pattern, never new solver code.
 *
 * A pattern has members (a rug, a table, a sofa, a pair of chairs…). Each member says which pieces
 * it takes (by slot) and where they may go: relations in order of preference, each standing for many
 * candidate places. A relation whose anchor isn't in the room is skipped, which is how one pattern
 * covers "with a focal piece" and "without".
 */
import { z } from 'zod'
import patternsJson from '../../../data/patterns/index.json'
import { RoomType, Slot } from '../types'

/** A member's role in the same group ("sofa"), a slot, the room's focal piece ("@focal"), or the group's pieces so far ("@group"). */
const Anchor = z.string().regex(/^@?[a-z][a-z0-9_]*$/)
/** One value, or several to try in order of preference. */
const Nums = z.union([z.number(), z.array(z.number()).min(1)])

export const Rel = z.object({
  /** Against a wall: by its role in the room, a side wall, or any wall. */
  wall: z.enum(['focal', 'opposite', 'window', 'entry', 'side', 'any']).optional(),
  /** Where along it: the group's zone, the main seating zone, the centre, an end, or anywhere free. */
  along: z.enum(['zone', 'primary', 'centre', 'start', 'end', 'any']).optional(),
  gap: Nums.optional(),
  /** Free-standing at the centre of the group's zone; `turn` is how its long side runs to the focal wall. */
  zone: z.boolean().optional(),
  turn: z.enum(['parallel', 'across', 'either']).optional(),
  /** Opposite an anchor, looking back at it · in front of an anchor, looking the same way. */
  facing: Anchor.optional(), in_front_of: Anchor.optional(),
  distance: Nums.optional(),
  /** Sideways shift; "pair" spreads a member's pieces either side of the axis. */
  offset: z.union([Nums, z.literal('pair')]).optional(),
  /** Beside an anchor (several = try each): a side, either, or "each" (a member's pieces alternate). */
  beside: z.union([Anchor, z.array(Anchor).min(1)]).optional(),
  side: z.enum(['left', 'right', 'either', 'each']).optional(),
  /** Close by an anchor (several = try each), on whichever side is free: a lamp by a chair, a table by a seat. */
  by: z.union([Anchor, z.array(Anchor).min(1)]).optional(),
  /** At an anchor's side, turned to face it across (a chair or sofa flanking the coffee table). */
  flank: Anchor.optional(),
  /** Hung on the wall above an anchor, centred on it (a member's pieces spread along it). */
  above: Anchor.optional(),
  /** Centred on an anchor (a rug under a table, a pendant over it); `ahead` shifts toward its front. */
  over: Anchor.optional(), ahead: Nums.optional(),
  /** Angled out of a corner. */
  corner: z.literal('any').optional(),
  under_window: z.boolean().optional(),
  /** What a free choice (any wall, any corner) should be near. */
  near: z.enum(['window', 'entry', 'zone']).optional(),
  /** Seats round a table: as many as fit, long sides first. The member takes its pieces as a set. */
  around: Anchor.optional(),
  /** Turn to face an anchor. */
  toward: Anchor.optional(),
  elevation: z.number().optional(),
}).strict()
export type Rel = z.infer<typeof Rel>

export const Member = z.object({
  role: z.string().regex(/^[a-z][a-z0-9_]*$/),
  /** The pieces it takes, by slot. */
  slots: z.array(Slot).min(1),
  /** How many of them (the rest fall to later members, or to the slot's default place). */
  take: z.number().int().min(1).max(14).default(1),
  /** A member the pattern can do without, whatever the spec says. */
  optional: z.boolean().default(false),
  place: z.array(Rel).min(1),
})
export type Member = z.infer<typeof Member>

export const Pattern = z.object({
  id: z.string().regex(/^[a-z][a-z0-9_]*$/),
  name: z.string(),
  /** What it is and when to use it — shown to the designer. */
  note: z.string(),
  /** What it takes of the room: a stretch of wall, a zone of floor, a corner, or nothing in particular. */
  claims: z.enum(['wall', 'floor', 'corner', 'none']),
  /** A floor pattern's share of the room's length against the others. */
  weight: z.number().default(1),
  /** Which end of the room it wants: by the light, or by the way in. */
  prefers: z.enum(['light', 'entry']).optional(),
  /** Its first member is what the room looks at (the seating faces it). */
  focal: z.boolean().default(false),
  rooms: z.array(RoomType).optional(),
  members: z.array(Member),
})
export type Pattern = z.infer<typeof Pattern>

const Library = z.object({
  patterns: z.array(Pattern),
  /** Where a piece goes when no member of its group's pattern takes it — so nothing the designer asks for is ever silently dropped. `_` is every other slot. */
  defaults: z.record(z.string(), z.array(Rel).min(1)),
})

const LIB = Library.parse(patternsJson)
export const PATTERNS: readonly Pattern[] = LIB.patterns
export const pattern = (id: string): Pattern | undefined => PATTERNS.find((p) => p.id === id)
export const defaultPlace = (slot: Slot): Rel[] => LIB.defaults[slot] ?? LIB.defaults._!

/** The pattern library in the designer's words, for its prompt. */
export function patternGuide(room?: RoomType): string {
  return PATTERNS.filter((p) => !room || !p.rooms || p.rooms.includes(room)).map((p) =>
    `- ${p.id}: ${p.note} Takes: ${[...new Set(p.members.flatMap((m) => m.slots))].join(', ').replaceAll('_', ' ') || 'any piece'}.`).join('\n')
}
