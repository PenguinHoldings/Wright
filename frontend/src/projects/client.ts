/**
 * Projects API client — durable scenes via the backend (Stage B), replacing localStorage as
 * the source of record. In dev the backend resolves a local user with no header; the real
 * Supabase bearer token slots into `authHeaders()` once auth is wired, and nothing else here
 * changes. localStorage stays as an offline cache (the scene store still persists locally).
 */
import type { Scene } from '../scene/types'
import { bearerHeader } from '../auth/store'
import { apiUrl } from '../api-base'

export interface ProjectSummary {
  id: string
  name: string
  schema_version: number
  created_at: string
  updated_at: string
}

export interface Project extends ProjectSummary {
  scene: Scene
}

/** Auth header seam. Dev / signed-out: none (backend uses a local user). Signed in:
 *  `Bearer <supabase jwt>` from the auth store. */
function authHeaders(): Record<string, string> {
  return bearerHeader()
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(apiUrl(`/api${path}`), {
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    ...init,
  })
  if (!res.ok) throw new Error(`${init?.method ?? 'GET'} ${path} → ${res.status}`)
  if (res.status === 204) return undefined as T
  return (await res.json()) as T
}

export const listProjects = () => request<ProjectSummary[]>('/projects')

export const createProject = (name: string, scene: Scene) =>
  request<Project>('/projects', { method: 'POST', body: JSON.stringify({ name, scene }) })

export const getProject = (id: string) => request<Project>(`/projects/${id}`)

export const updateProject = (id: string, patch: { name?: string; scene?: Scene }) =>
  request<Project>(`/projects/${id}`, { method: 'PUT', body: JSON.stringify(patch) })

export const deleteProject = (id: string) =>
  request<void>(`/projects/${id}`, { method: 'DELETE' })
