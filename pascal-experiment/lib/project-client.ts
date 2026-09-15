import { authHeaders } from './supabase'
import type { WrightProjectDocument } from './project-document'

export interface ProjectSummary {
  id: string
  name: string
  schema_version: number
  created_at: string
  updated_at: string
  graph_revision: number
  domain_revision: number
  room_count: number
  unresolved_count: number
  budget_egp: number | null
}

export interface ProjectRecord extends ProjectSummary { scene: WrightProjectDocument }

export class ProjectClientError extends Error {
  constructor(readonly status: number, message: string) { super(message) }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(await authHeaders()), ...(init?.headers ?? {}) },
  })
  if (!response.ok) {
    const payload = await response.json().catch(() => null) as { detail?: string | { message?: string } } | null
    const detail = typeof payload?.detail === 'string' ? payload.detail : payload?.detail?.message
    throw new ProjectClientError(response.status, detail ?? `Project request returned ${response.status}`)
  }
  return response.status === 204 ? undefined as T : response.json() as Promise<T>
}

export const listProjects = () => request<ProjectSummary[]>('/projects')
export const getProject = (id: string) => request<ProjectRecord>(`/projects/${id}`)
export const createProject = (name: string, mode: 'blank' | 'example' = 'blank') =>
  request<ProjectRecord>('/wright/projects', { method: 'POST', body: JSON.stringify({ name, mode }) })
export const renameProject = (id: string, name: string, baseGraphRevision: number, baseDomainRevision: number) =>
  request<ProjectRecord>(`/projects/${id}`, {
    method: 'PUT',
    body: JSON.stringify({
      name,
      base_revision: baseGraphRevision,
      base_domain_revision: baseDomainRevision,
    }),
  })
export const deleteProject = (id: string) => request<void>(`/projects/${id}`, { method: 'DELETE' })
