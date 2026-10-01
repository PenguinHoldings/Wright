/** Shared by the evaluation and the designer loop: a client's taste profile, and a case's reference. */
import { plan as getPlan } from '../src'
import { matchReferences, type Reference } from '../src/agent'
import { profileFromEvidence, type Profile } from '../src/taste'
import type { Client } from './agent-personas'

export const profileOf = (c: Client): Profile => ({ ...profileFromEvidence(c.evidence, { vetoes: c.vetoes }), lifestyle: c.lifestyle as never, evidence: undefined })

export interface Case { id: string; client: string; plan: string; room: string; reference: string | null; heldOut: boolean }

/** The reference a case starts from: the best match for the client and room. */
export function referenceFor(k: Case, client: Client): Reference | undefined {
  if (!k.reference) return undefined
  const room = getPlan(k.plan).rooms.find((r) => r.id === k.room || r.type === k.room)!
  return matchReferences(profileOf(client), room.type, room)[0]?.ref
}
