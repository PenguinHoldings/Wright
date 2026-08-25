/**
 * Async job client (Stage B) — the render path now goes request → job id → poll, instead of
 * a single blocking call. This is why a slow render no longer ties up a backend request
 * thread. `runRenderJob` hides the polling behind one awaitable that resolves to the image
 * URL, so callers (renderScene) keep the same shape.
 */
export interface RenderJobParams {
  description: string
  profile_id: string
  view_hint?: string | null
  viewport_image_url?: string | null
  reference_urls?: string[]
  idempotency_key?: string
}

export type JobStatus = 'queued' | 'running' | 'done' | 'error'

export interface Job {
  id: string
  kind: string
  status: JobStatus
  result: { image_url?: string } | null
  error: string | null
}

import { bearerHeader } from '../auth/store'
import { apiUrl } from '../api-base'

/** Auth header seam — dev/signed-out: none; signed in: the Supabase bearer token. */
function authHeaders(): Record<string, string> {
  return bearerHeader()
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(apiUrl(`/api${path}`), {
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    ...init,
  })
  if (!res.ok) throw new Error(`${init?.method ?? 'GET'} ${path} → ${res.status}`)
  return (await res.json()) as T
}

export const submitRender = (params: RenderJobParams) =>
  request<Job>('/jobs/render', { method: 'POST', body: JSON.stringify(params) })

export const getJob = (id: string) => request<Job>(`/jobs/${id}`)

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Enqueue a render and poll until it finishes; resolves to the durable image URL. */
export async function runRenderJob(
  params: RenderJobParams,
  { intervalMs = 1200, timeoutMs = 180_000 }: { intervalMs?: number; timeoutMs?: number } = {},
): Promise<string> {
  let job = await submitRender(params)
  const start = Date.now()
  while (job.status === 'queued' || job.status === 'running') {
    if (Date.now() - start > timeoutMs) throw new Error('render timed out')
    await sleep(intervalMs)
    job = await getJob(job.id)
  }
  if (job.status === 'error') throw new Error(job.error ?? 'render failed')
  const url = job.result?.image_url
  if (!url) throw new Error('render returned no image')
  return url
}
