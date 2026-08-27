/**
 * Share client (Stage E). Create is authed (owner); read is public by token. The public
 * response carries only the render + room label — never the owner's private work.
 */
import { bearerHeader } from '../auth/store'
import { apiUrl } from '../api-base'
import { track } from '../analytics/track'

export interface ShareCreated {
  token: string
  path: string
}

export interface SharePublic {
  title: string
  subtitle: string | null
  image_url: string
  created_at: string
}

export async function createShare(body: {
  image_url: string
  title?: string
  subtitle?: string
  project_id?: string
}): Promise<ShareCreated> {
  const res = await fetch(apiUrl('/api/share'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...bearerHeader() },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`share failed (${res.status})`)
  track('share_created')
  return (await res.json()) as ShareCreated
}

export async function getShare(token: string): Promise<SharePublic | null> {
  const res = await fetch(apiUrl(`/api/share/${token}`))
  if (!res.ok) return null
  return (await res.json()) as SharePublic
}
