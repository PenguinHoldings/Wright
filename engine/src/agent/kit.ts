/**
 * Signature kits (docs/archive/designer-agent.md §Kits): a real designer's way of doing a home, as data —
 * the palette and what it allows, the finishes, proven room compositions written in spatial
 * words (so they fit any room), and the designer's rules. The agent works INSIDE a kit: the kit's
 * composition is laid down as a first draft (no model needed), and the agent adapts it to the
 * client and the room, curating rather than inventing. Kits live in data/kits/.
 */
import { z } from 'zod'
import kitsJson from '../../../data/kits/index.json'
import { Move } from '../taste/concept-schema'
import { RoomType, Slot } from '../types'

const WhereShape = z.object({
  wall: z.string().optional(), along: z.union([z.string(), z.number()]).optional(), gap: z.number().optional(),
  in_zone: z.enum(['seating', 'dining']).optional(), offset: z.number().optional(),
  facing: z.string().optional(), in_front_of: z.string().optional(), distance: z.number().optional(), toward: z.string().optional(),
  beside: z.string().optional(), side: z.enum(['left', 'right']).optional(),
  corner: z.enum(['NE', 'NW', 'SE', 'SW']).optional(), under_window: z.string().optional(), over: z.string().optional(),
  centre: z.boolean().optional(), rot: z.number().optional(), elevation: z.number().optional(),
})

export const KitStep = z.object({
  id: z.string().regex(/^[a-z][a-z0-9_]*$/),
  slot: Slot,
  /** How to choose the piece: words to search the catalogue by (within the kit's palette)… */
  query: z.string().optional(),
  /** …or a made-to-measure piece the designer always specifies. */
  custom: z.object({ name: z.string(), w: z.number(), d: z.number(), h: z.number(), colors: z.array(z.object({ part: z.string(), hex: z.string() })), curved: z.boolean().default(false), material: z.string().default('') }).optional(),
  where: WhereShape.default({}),
  /** Where else it may go, in order, if the first place doesn't work in this room. */
  alt: z.array(WhereShape).default([]),
  /** Chairs around a table: this many, placed by the table's sides and ends. */
  around: z.object({ table: z.string(), count: z.number().int().min(2).max(14) }).optional(),
  /** Leave it out quietly if it doesn't fit this room. */
  optional: z.boolean().default(false),
  max_w: z.number().optional(),
})
export type KitStep = z.infer<typeof KitStep>

export const Composition = z.object({
  id: z.string(),
  name: z.string(),
  /** What the composition is, in the designer's words. */
  note: z.string(),
  /** Rooms it suits (the room's long and short sides, metres). */
  when: z.object({ minLong: z.number().default(0), minShort: z.number().default(0) }).default({ minLong: 0, minShort: 0 }),
  steps: z.array(KitStep),
})
export type Composition = z.infer<typeof Composition>

export const Kit = z.object({
  id: z.string(),
  name: z.string(),
  designer: z.object({ name: z.string(), studio: z.string(), note: z.string() }),
  story: z.string(),
  palette: z.array(z.object({ name: z.string(), hex: z.string(), role: z.enum(['base', 'secondary', 'accent', 'wood', 'metal', 'stone']) })),
  /** The palette lock: only these values may appear (absent key = anything). */
  allow: z.object({ wood_tone: z.array(z.string()).optional(), metal: z.array(z.string()).optional(), neutral: z.array(z.string()).optional(), accent: z.array(z.string()).optional() }),
  /** Where this kit takes any client's taste (ranking and finishes). */
  moves: z.array(Move).default([]),
  finishes: z.object({ floor: z.string().optional(), walls: z.string().optional(), ceiling: z.string().optional(), bedroom_floor: z.string().optional() }).default({}),
  rooms: z.partialRecord(RoomType, z.array(Composition)),
  /** Most pieces the designer allows per room type — rooms breathe. */
  maxPieces: z.partialRecord(RoomType, z.number()).default({}),
  /** The designer's rules, in words, for the agent. */
  rules: z.array(z.string()),
})
export type Kit = z.infer<typeof Kit>

export const KITS: readonly Kit[] = z.array(Kit).parse(kitsJson)
export const kit = (id: string) => { const k = KITS.find((x) => x.id === id); if (!k) throw new Error(`Unknown kit ${id}. Kits: ${KITS.map((x) => x.id).join(', ')}`); return k }

/** The kit's composition that suits a room best (the first whose size needs are met). */
export function compositionFor(k: Kit, type: string, room: { w: number; h: number }): Composition | undefined {
  const long = Math.max(room.w, room.h), short = Math.min(room.w, room.h)
  return (k.rooms[type as keyof Kit['rooms']] ?? []).find((c) => long >= c.when.minLong && short >= c.when.minShort)
}
