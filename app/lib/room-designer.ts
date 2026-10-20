'use client'

/**
 * The room designer in the app: the engine runs the whole sequence in the browser (plan → search →
 * choose → lay out, engine/src/agent/designer.ts); only the model call goes to the backend. With no
 * model configured the backend says so (503) and the engine lays out a plain stand-in room.
 */
import type { Design } from '@wright/engine'
import { candidateCode, designRoom, reviseRoom, specSchema, type AskPurpose, type DesignedRoom, type DesignStep, type Found, type RevisedRoom } from '@wright/engine/agent'

/** Why the designer won't take a call: the visitor isn't signed in, or the free rooms or changes in words are used. */
export type GateCode = 'signin' | 'rooms' | 'changes'
export class DesignerGate extends Error {
  constructor(public code: GateCode, message: string, public limit?: number) { super(message) }
}

let schema: unknown
const askBackend = async (prompt: string, images: string[], purpose: AskPurpose): Promise<unknown | undefined> => {
  const { apiFetch } = await import('./auth')
  schema ??= specSchema()
  const res = await apiFetch('/api/designer/spec', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt, schema, images, purpose }) })
  // No model configured (503), or a backend from before the room designer (404): the plain stand-in.
  if (res.status === 503 || res.status === 404) return undefined
  if (!res.ok) {
    const body = await res.json().catch(() => ({})) as { detail?: string | { code?: GateCode; message?: string; limit?: number } }
    // Sign-in (401) and the free allowance (402): the app offers the way on, not an error.
    if ((res.status === 401 || res.status === 402) && typeof body.detail === 'object' && body.detail.code) throw new DesignerGate(body.detail.code, body.detail.message ?? 'Your designer needs you to sign in or unlock.', body.detail.limit)
    throw new Error(typeof body.detail === 'string' ? body.detail : `The designer is unavailable (${res.status}).`)
  }
  return ((await res.json()) as { json: unknown }).json
}

/** The candidates' own photographs, one per product, under the codes the shortlist gives them. */
async function photosOf(found: Found[]) {
  const images: string[] = []
  const codes: string[] = []
  for (const f of found) {
    for (const [i, m] of f.matches.entries()) {
      if (!m.entry.image?.startsWith('https://') || images.length >= 60) continue
      images.push(m.entry.image)
      codes.push(candidateCode(found, f, i))
    }
  }
  return { images, codes }
}

export const STEP_LABEL: Record<DesignStep, string> = {
  planning: 'Reading your brief and planning the room…',
  searching: 'Looking through the real products…',
  choosing: 'Choosing what to buy and what to have made…',
  revising: 'Your designer is changing the room…',
  'laying out': 'Laying it out in your apartment…',
  done: 'Done',
}

export function designRoomInApp(design: Design, roomId: string, onStep: (s: DesignStep) => void): Promise<DesignedRoom> {
  return designRoom(design, roomId, askBackend, { onStep, photos: photosOf })
}

/** Change a designed room in the client's words; the designer revises its own spec for the room. */
export function reviseRoomInApp(design: Design, roomId: string, request: string, onStep: (s: DesignStep) => void): Promise<RevisedRoom> {
  return reviseRoom(design, roomId, request, askBackend, { onStep })
}
