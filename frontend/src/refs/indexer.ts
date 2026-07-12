/**
 * Reference indexing queue (W2.2). Every imported card gets exactly one factual read;
 * concurrency 2 so a big paste burst doesn't fan out into a request storm. Indexing is
 * best-effort: a failure leaves the card unindexed (not retrievable) and never blocks
 * or retries in a loop — re-adding the card is the retry.
 */
import { useBoard } from '../studio/board-store'
import { indexRef } from './client'

const queue: { cardId: string; imageUrl: string }[] = []
const inFlight = new Set<string>()
const done = new Set<string>()
const CONCURRENCY = 2

function pump(): void {
  while (inFlight.size < CONCURRENCY && queue.length > 0) {
    const job = queue.shift()!
    if (inFlight.has(job.cardId) || done.has(job.cardId)) continue
    inFlight.add(job.cardId)
    indexRef(job.imageUrl)
      .then((index) => {
        done.add(job.cardId)
        // The card may have been deleted while indexing — setIndex is a no-op then.
        if (index) useBoard.getState().setIndex(job.cardId, index)
      })
      .finally(() => {
        inFlight.delete(job.cardId)
        pump()
      })
  }
}

/** Queue a card for its one-time factual read. Safe to call repeatedly. */
export function queueIndex(cardId: string, imageUrl: string): void {
  if (inFlight.has(cardId) || done.has(cardId)) return
  if (queue.some((j) => j.cardId === cardId)) return
  queue.push({ cardId, imageUrl })
  pump()
}

/** Is this card currently being read? Drives the card's "reading…" shimmer. */
export const isIndexing = (cardId: string): boolean =>
  inFlight.has(cardId) || queue.some((j) => j.cardId === cardId)
