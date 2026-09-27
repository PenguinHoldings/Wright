'use client'

/**
 * The Design Book's cover: a still of the buyer's own design, captured quietly from the 3D while
 * they look at it (no upload, no spend). A room view beats the dollhouse; the latest capture of
 * the same kind wins. Kept per device, keyed to the design it shows.
 */
import type { Design } from '@wright/engine'

const KEY = 'wright.cover.v1'

interface Cover { key: string; room: boolean; url: string }

/** A short, stable key for a design (the cover must show this design, not an earlier one). */
export function designKey(d: Design): string {
  const s = JSON.stringify({ ...d, name: undefined })
  let h = 5381
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0
  return (h >>> 0).toString(36)
}

function read(): Cover | null {
  try { return JSON.parse(localStorage.getItem(KEY) ?? 'null') as Cover | null } catch { return null }
}

export function coverFor(d: Design): string | null {
  const c = read()
  return c && c.key === designKey(d) ? c.url : null
}

/** Whether a new capture of this kind should replace the stored cover. */
export function wantsCover(d: Design, room: boolean): boolean {
  const c = read()
  return !c || c.key !== designKey(d) || (room && !c.room)
}

export async function saveCover(d: Design, room: boolean, blob: Blob): Promise<void> {
  // Re-encode small: localStorage holds a few MB, and a cover needs ~1200 px.
  const bitmap = await createImageBitmap(blob)
  const w = Math.min(1200, bitmap.width)
  const canvas = new OffscreenCanvas(w, Math.round((bitmap.height * w) / bitmap.width))
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  const jpeg = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.8 })
  const url = await new Promise<string>((res, rej) => {
    const r = new FileReader()
    r.onload = () => res(r.result as string)
    r.onerror = () => rej(r.error)
    r.readAsDataURL(jpeg)
  })
  try { localStorage.setItem(KEY, JSON.stringify({ key: designKey(d), room, url } satisfies Cover)) } catch { /* storage full */ }
}
