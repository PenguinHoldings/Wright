/**
 * The swipe deck: ~48 photographs of rooms spanning the taste space (generated offline with GPT
 * Image from data/taste/deck-src.json, then read onto the vocabulary by a vision model —
 * engine/scripts/deck-annotate.ts). Each card carries the whole room's tags and the elements a
 * person might love or hate in it, so "keep", "pass" and "I love the arches" are all evidence.
 */
import { z } from 'zod'
import deckJson from '../../../data/taste/deck.json'
import { MULTIS, SCALES, SETS, type MultiDim, type Scale, type SetDim } from './vocabulary'

/**
 * A token names one point in the vocabulary: `lightness:+` / `lightness:-` for a scale's poles,
 * `wood_tone:pale` for a set value, `textiles:boucle` for a textile. Interview signals, element
 * tags and vetoes all speak in tokens.
 */
export const DECK_TOKENS: string[] = [
  ...Object.keys(SCALES).flatMap((k) => [`${k}:+`, `${k}:-`]),
  ...Object.entries(SETS).flatMap(([k, vs]) => vs.map((v) => `${k}:${v}`)),
  ...Object.entries(MULTIS).flatMap(([k, vs]) => vs.map((v) => `${k}:${v}`)),
]
export const Token = z.string().refine((t) => DECK_TOKENS.includes(t), 'not a taste token')

export type ParsedToken = { kind: 'scale'; dim: Scale; sign: 1 | -1 } | { kind: 'set'; dim: SetDim; value: string } | { kind: 'multi'; dim: MultiDim; value: string }

export function parseToken(t: string): ParsedToken | null {
  const [dim, v] = t.split(':') as [string, string]
  if (dim in SCALES && (v === '+' || v === '-')) return { kind: 'scale', dim: dim as Scale, sign: v === '+' ? 1 : -1 }
  if (dim in SETS && (SETS[dim as SetDim] as readonly string[]).includes(v)) return { kind: 'set', dim: dim as SetDim, value: v }
  if (dim in MULTIS && (MULTIS[dim as MultiDim] as readonly string[]).includes(v)) return { kind: 'multi', dim: dim as MultiDim, value: v }
  return null
}

const scaleShape = Object.fromEntries(Object.keys(SCALES).map((k) => [k, z.number().min(-1).max(1).nullable()])) as Record<Scale, z.ZodNullable<z.ZodNumber>>
const setShape = Object.fromEntries(Object.keys(SETS).map((k) => [k, z.string().nullable()])) as Record<SetDim, z.ZodNullable<z.ZodString>>

export const DeckCard = z.object({
  id: z.string(),
  room: z.enum(['reception', 'living', 'dining', 'master', 'bedroom', 'kitchen', 'bath', 'entrance', 'detail']),
  genre: z.string(),
  line: z.string(),
  scales: z.object(scaleShape),
  sets: z.object(setShape),
  textiles: z.array(z.string()),
  elements: z.array(z.object({ label: z.string(), tokens: z.array(Token) })),
})
export type DeckCard = z.infer<typeof DeckCard>

export const DECK: readonly DeckCard[] = z.object({ cards: z.array(DeckCard) }).parse(deckJson).cards

export const deckCard = (id: string) => DECK.find((c) => c.id === id)

export const deckImage = (id: string) => `/taste/deck/${id}.jpg`
