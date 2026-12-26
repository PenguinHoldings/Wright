/** Opens a CAD file and finds the plan off the main thread, so a big drawing never freezes the
 *  page. The drawing stays here: only the plan it found goes back. */
import { readCad, type CadDrawing } from './cad-read'
import { detectPlans, type DetectOptions, type Detection } from './detect'

export type CadRequest = { id: number; open?: ArrayBuffer; options?: DetectOptions }
export type CadReply = { id: number; detection: Detection & { unread: Record<string, number> } } | { id: number; error: string }

let drawing: CadDrawing | null = null

self.onmessage = (e: MessageEvent<CadRequest>) => {
  const { id, open, options } = e.data
  let reply: CadReply
  try {
    if (open) drawing = readCad(new Uint8Array(open))
    if (!drawing) throw new Error('Choose a file first.')
    reply = { id, detection: { ...detectPlans(drawing, options), unread: drawing.unread } }
  } catch (err) {
    reply = { id, error: (err as Error).message }
  }
  self.postMessage(reply)
}
