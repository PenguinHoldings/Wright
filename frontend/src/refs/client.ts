/**
 * Refs API client — import + index calls behind the Library. All three endpoints are
 * stateless; failures resolve to null so import UX degrades (card keeps its local
 * preview / stays unindexed) instead of throwing into React.
 */
import type { RefIndex } from './types'
import { bearerHeader } from '../auth/store'
import { apiUrl } from '../api-base'

/** Upload an image blob → stable hosted URL (never store base64 in localStorage). */
export async function uploadRefImage(blob: Blob): Promise<string | null> {
  try {
    const form = new FormData()
    form.append('file', blob, blob instanceof File ? blob.name : 'reference.png')
    const res = await fetch(apiUrl('/api/refs/upload'), { method: 'POST', body: form })
    if (!res.ok) return null
    const data = (await res.json()) as { url?: string }
    return data.url ?? null
  } catch {
    return null
  }
}

/** Resolve a pasted page URL (Pinterest pin, article, direct image) → hosted image URL. */
export async function fetchRefFromUrl(url: string): Promise<string | null> {
  try {
    const res = await fetch(apiUrl('/api/refs/fetch'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
    })
    if (!res.ok) return null
    const data = (await res.json()) as { url?: string }
    return data.url ?? null
  } catch {
    return null
  }
}

/** One-time factual read of a reference image. null = not indexed (card stays importable). */
export async function indexRef(imageUrl: string): Promise<RefIndex | null> {
  try {
    const res = await fetch(apiUrl('/api/refs/index'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...bearerHeader() },
      body: JSON.stringify({ image_url: imageUrl }),
    })
    if (!res.ok) return null
    return (await res.json()) as RefIndex
  } catch {
    return null
  }
}
