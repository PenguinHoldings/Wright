/**
 * Concepts (docs/archive/taste-intake.md §Concepts): the design idea between a person's taste and their
 * home — what a designer presents as two or three directions before any product is chosen.
 *
 * A concept is small and structured, so a model can write it and code can build it:
 *  - `moves`: where this direction takes the taste (stronger contrast, a terracotta accent…);
 *  - `rooms`: per room type, the programme (how the salon seats people, how many dine, a reading
 *    corner, TV or not) and that room's own shift (the master calmer, the study darker);
 *  - words for the board: name, idea, signature moves.
 * The resolver turns programmes into generated layouts (layout/auto.ts) and moves into the profile
 * the style compiler picks from, so two concepts give genuinely different homes.
 */
import { Concept, type Move, type RoomMove } from './concept-schema'
import { parseToken } from './deck'
import type { Profile } from './profile'
import { traits, tokenLabel } from './intake'
import { clamp1, type Scale } from './vocabulary'

export * from './concept-schema'

// ─── Applying moves ────────────────────────────────────────────────────────

/** A profile moved by a concept's moves: scales shift toward the pole, set values gain or lose. */
export function applyMoves(p: Profile, moves: readonly Move[]): Profile {
  if (!moves.length) return p
  const scales = { ...p.scales }
  const sets = { ...p.sets } as Record<string, Record<string, number>>
  const multi = { ...p.multi } as Record<string, Record<string, number>>
  for (const m of moves) {
    const t = parseToken(m.token)
    if (!t) continue
    if (t.kind === 'scale') {
      const [mu, spread] = scales[t.dim] ?? [0, 0.6]
      // A concept states a direction firmly: the mean moves and the compiler trusts it more.
      scales[t.dim as Scale] = [r2(clamp1(mu + t.sign * m.sign * 0.7 * m.strength)), r2(Math.min(spread, 0.3))]
    } else {
      const bucket = t.kind === 'set' ? sets : multi
      const w = { ...(bucket[t.dim] ?? {}) }
      w[t.value] = r2(clamp1((w[t.value] ?? 0) + m.sign * 1.2 * m.strength))
      bucket[t.dim] = w
    }
  }
  return { ...p, scales, sets: sets as Profile['sets'], multi: multi as Profile['multi'] }
}

/** The concept's room entry for a room type (bedrooms share one; guest WC follows the bath). */
export function roomMove(c: Concept | undefined, type: string): RoomMove | undefined {
  if (!c) return undefined
  const key = type === 'guest_wc' ? 'bath' : type
  return c.rooms[key as keyof Concept['rooms']]
}

// ─── Three directions without a model ──────────────────────────────────────

/**
 * Three honest directions from a profile when no designer model is configured: the calm one (the
 * taste as learned), the signature one (its strongest traits pushed, a formal salon if they host),
 * and a braver one (an accent colour and pattern, a conversation salon, no TV).
 */
export function templateConcepts(p: Profile): Concept[] {
  const t = traits(p, 4)
  const hosts = p.lifestyle?.includes('formal_guests') || p.lifestyle?.includes('extended')
  const big = p.lifestyle?.includes('extended') ? 12 : hosts ? 10 : 8
  const top = t.loves.slice(0, 2)
  const accentW = p.sets.accent ?? {}
  const accent = Object.entries(accentW).filter(([k, v]) => k !== 'none' && v > 0).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'terracotta'
  const first = top[0]?.label ?? 'calm'
  return [
    Concept.parse({
      id: 'calm', name: 'The quiet version', idea: `Your taste exactly as you described it — ${first}, nothing forced.`,
      signature: ['Every room in one calm family of colour', 'A relaxed salon: sofa and two chairs', 'The master kept soft and simple'],
      moves: [], rooms: { reception: { program: { seating: 'sofa_chairs', dining: hosts ? 8 : 6 } }, living: { program: { tv: true } }, master: { program: {}, moves: [{ token: 'saturation:-', sign: 1, strength: 0.5 }] } },
    }),
    Concept.parse({
      id: 'signature', name: 'The signature', idea: `What you love, turned up: ${top.map((x) => x.label).join(' and ') || 'your strongest instincts'}, with a salon built for guests.`,
      signature: [hosts ? 'A formal salon: two sofas facing, the Egyptian way' : 'A generous salon around one big table', `Dining for ${big}`, 'A reading corner in the master'],
      moves: [...top.map((x) => ({ token: x.token, sign: 1 as const, strength: 1 })), { token: 'contrast:+', sign: 1, strength: 0.5 }, { token: 'formality:+', sign: 1, strength: 0.4 }].slice(0, 8),
      rooms: { reception: { program: { seating: hosts ? 'facing_sofas' : 'sofa_chairs', dining: big } }, living: { program: { tv: true, reading: true } }, master: { program: { reading: true } } },
    }),
    Concept.parse({
      id: 'brave', name: 'The braver one', idea: `The same home with more nerve: ${tokenLabel(`accent:${accent}`)}, pattern where it counts, a salon for conversation.`,
      signature: [`${tokenLabel(`accent:${accent}`)} carried through the home`, 'A conversation salon around a round table', 'No TV in the family room — a reading corner instead'],
      moves: [{ token: `accent:${accent}`, sign: 1, strength: 1 }, { token: 'saturation:+', sign: 1, strength: 0.7 }, { token: 'pattern:+', sign: 1, strength: 0.6 }, { token: 'contrast:+', sign: 1, strength: 0.6 }],
      rooms: { reception: { program: { seating: 'conversation', dining: hosts ? 10 : 6 } }, living: { program: { tv: false, reading: true } }, master: { program: { desk: true }, moves: [{ token: 'lightness:-', sign: 1, strength: 0.5 }] } },
    }),
  ]
}

const r2 = (n: number) => Math.round(n * 100) / 100
