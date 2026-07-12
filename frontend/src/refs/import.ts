/**
 * Reference import (W2.1) — every path into the Library lands here: drag-drop files,
 * clipboard-pasted screenshots, pasted page URLs. The flow is optimistic: the card
 * appears instantly (blob preview for local images), the upload swaps in the hosted
 * URL, and the factual index is queued off the hosted URL. localStorage only ever
 * keeps URLs — never base64.
 */
import { useBoard, type ReferenceCard } from '../studio/board-store'
import { uploadRefImage, fetchRefFromUrl } from './client'
import { queueIndex } from './indexer'

const newId = () => `ref_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`

function addCard(partial: Pick<ReferenceCard, 'id' | 'src' | 'source' | 'x' | 'y'>): void {
  useBoard.getState().add({
    ...partial,
    rotation: 0,
    width: 220,
    kind: 'unknown',
    note: '',
  })
}

/** Import a local image (dropped file or pasted clipboard image). */
export async function importImageBlob(blob: Blob, x: number, y: number, source: 'upload' | 'paste'): Promise<void> {
  const id = newId()
  const preview = URL.createObjectURL(blob)
  addCard({ id, src: preview, source, x, y })

  const hosted = await uploadRefImage(blob)
  const { cards, setSrc, setNote } = useBoard.getState()
  if (!cards.some((c) => c.id === id)) return // deleted while uploading
  if (hosted) {
    setSrc(id, hosted)
    URL.revokeObjectURL(preview)
    queueIndex(id, hosted)
  } else {
    // Upload failed: keep the session-local preview so the user isn't punished,
    // but say why the card won't be readable across reloads.
    setNote(id, 'upload failed — backend offline?')
  }
}

/** Import from a pasted URL (a direct image link or a page with og:image). */
export async function importFromUrl(url: string, x: number, y: number): Promise<boolean> {
  const hosted = await fetchRefFromUrl(url)
  if (!hosted) return false
  const id = newId()
  addCard({ id, src: hosted, source: 'url', x, y })
  queueIndex(id, hosted)
  return true
}

/** Does a pasted string look like something /api/refs/fetch can handle? */
export const looksLikeUrl = (text: string): boolean => /^https?:\/\/\S+$/i.test(text.trim())
