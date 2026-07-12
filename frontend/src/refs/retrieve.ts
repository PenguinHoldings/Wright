/**
 * Retrieval (W2.4) — how library references reach the agent without being attached.
 * Plain term overlap between the user's directive and each card's factual index:
 * materials and objects weigh most (they're what directives name), caption fills in.
 * No embeddings — at library size (tens of cards) string matching is transparent,
 * deterministic, and debuggable. No tags/mood matching by design.
 */
import type { ReferenceCard } from '../studio/board-store'

const STOP = new Set([
  'the', 'and', 'for', 'with', 'like', 'that', 'this', 'make', 'made', 'put', 'add',
  'set', 'into', 'onto', 'from', 'wall', 'walls', 'floor', 'floors', 'room', 'want',
  'more', 'less', 'very', 'some', 'one', 'two', 'them', 'its', 'his', 'her', 'our',
])

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9#]+/)
    .filter((t) => t.length >= 3 && !STOP.has(t))
}

/** True when a query token names (part of) an index term — "brick" hits "red brick". */
const termHit = (term: string, token: string): boolean =>
  term === token || term.split(/\s+/).includes(token)

export interface Retrieved {
  card: ReferenceCard
  score: number
}

/** Score one card's index against the directive tokens. 0 = not relevant. */
export function scoreCard(card: ReferenceCard, tokens: string[]): number {
  const idx = card.index
  if (!idx) return 0
  const captionTokens = tokenize(idx.caption ?? '')
  let score = 0
  for (const token of tokens) {
    if ((idx.materials ?? []).some((m) => termHit(m, token))) score += 3
    if ((idx.objects ?? []).some((o) => termHit(o, token))) score += 2.5
    if (idx.room && termHit(idx.room, token)) score += 2
    if (captionTokens.includes(token)) score += 1
  }
  return score
}

/** Top-k index-bearing cards relevant to the directive. Pinned cards are the caller's
 *  business (they ride along regardless — see chat wiring). */
export function retrieve(cards: ReferenceCard[], query: string, k = 3): Retrieved[] {
  const tokens = tokenize(query)
  if (tokens.length === 0) return []
  return cards
    .map((card) => ({ card, score: scoreCard(card, tokens) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, k)
}

/** One compact prompt line per card — what the resolver actually sees. */
export function promptLine(card: ReferenceCard): string {
  const idx = card.index
  if (!idx) return `${card.id} — (unindexed)`
  const bits = [`"${idx.caption}"`]
  if (idx.objects?.length) bits.push(`objects: ${idx.objects.join(', ')}`)
  if (idx.materials?.length) bits.push(`materials: ${idx.materials.join(', ')}`)
  if (idx.colors?.length) bits.push(`colors: ${idx.colors.join(', ')}`)
  if (idx.room) bits.push(`room: ${idx.room}`)
  return `${card.id} — ${bits.join('; ')}`
}
