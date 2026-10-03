'use client'

/**
 * The room designer in the app: the engine runs the whole sequence in the browser (plan → search →
 * choose → lay out, engine/src/agent/designer.ts); only the model call goes to the backend. With no
 * model configured the backend says so (503) and the engine lays out a plain stand-in room.
 */
import type { Design } from '@wright/engine'
import { candidateCode, designRoom, specSchema, type DesignedRoom, type DesignStep, type Found } from '@wright/engine/agent'

let schema: unknown
const askBackend = async (prompt: string, images: string[]): Promise<unknown | undefined> => {
  const { apiFetch } = await import('./auth')
  schema ??= specSchema()
  const res = await apiFetch('/api/designer/spec', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt, schema, images }) })
  // No model configured (503), or a backend from before the room designer (404): the plain stand-in.
  if (res.status === 503 || res.status === 404) return undefined
  if (!res.ok) {
    const body = await res.json().catch(() => ({})) as { detail?: string }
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
  'laying out': 'Laying it out in your apartment…',
  done: 'Done',
}

export function designRoomInApp(design: Design, roomId: string, onStep: (s: DesignStep) => void): Promise<DesignedRoom> {
  return designRoom(design, roomId, askBackend, { onStep, photos: photosOf })
}
