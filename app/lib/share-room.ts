/**
 * Share a designed room (branch `app`): the 3D frame as a picture, and a short link that opens the
 * same home — /s/<token>, stored by the API with the design. On a phone the picture itself goes to
 * the share sheet (Instagram, TikTok, WhatsApp) with the link; elsewhere the link is copied.
 */
import { plan as getPlan, type Design } from '@wright/engine'
import { track } from './analytics'
import { apiFetch } from './auth'

export interface SharedRoom { url: string; image: string; how: 'shared' | 'copied' | 'cancelled' }

export async function shareRoom(design: Design, roomId: string, capture: () => Promise<Blob>): Promise<SharedRoom> {
  const blob = await capture()
  const form = new FormData()
  form.append('file', blob, 'room.webp')
  const up = await apiFetch('/api/refs/upload', { method: 'POST', body: form })
  if (!up.ok) throw new Error('Could not save the picture of your room. Try again in a moment.')
  const { url: image } = (await up.json()) as { url: string }

  const room = getPlan(design.plan).rooms.find((r) => r.id === roomId)?.name ?? 'My room'
  const title = `${room}, designed with Wright`
  const res = await apiFetch('/api/share', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ image_url: absolute(image), title, subtitle: getPlan(design.plan).name, design }),
  })
  if (!res.ok) throw new Error('Could not make a link to your room. Try again in a moment.')
  const { path } = (await res.json()) as { path: string }
  const url = `${window.location.origin}${path}`
  track('share_created', { look: design.look, plan: design.plan, room: roomId, kind: 'room' })

  const file = new File([blob], 'my-room.webp', { type: blob.type || 'image/webp' })
  const text = `My ${room.toLowerCase()}, designed with Wright`
  try {
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title, text, url })
      return { url, image, how: 'shared' }
    }
    if (navigator.share) {
      await navigator.share({ title, text, url })
      return { url, image, how: 'shared' }
    }
  } catch (e) {
    if ((e as Error).name === 'AbortError') return { url, image, how: 'cancelled' }
  }
  await navigator.clipboard?.writeText(url).catch(() => {})
  return { url, image, how: 'copied' }
}

/** Uploads in development come back as a path on this site; a shared page needs a full URL. */
const absolute = (u: string) => (/^https?:\/\//.test(u) ? u : `${window.location.origin}${u.startsWith('/') ? '' : '/'}${u}`)
