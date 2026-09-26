'use client'

/**
 * Saved designs, on the backend's projects API (ownership-scoped, versioned, conflict-checked).
 * The stored document is tiny: the Design (choices) + render URLs + a revision counter.
 */
import { Design, look as getLook, plan as getPlan } from '@wright/engine'
import { apiFetch } from './auth'
import type { RenderItem } from './renders'

export const FORMAT = 'wright-design/1'
const CURRENT = 'wright.project.current'

export interface ProjectDoc { format: typeof FORMAT; graphRevision: number; design: Design; renders: RenderItem[]; meta: { name: string; updatedAt: string } }
export interface ProjectRef { id: string; revision: number }
export interface ProjectSummary { id: string; name: string; updated_at: string; graph_revision: number }

export function currentProject(): ProjectRef | null {
  try { return JSON.parse(localStorage.getItem(CURRENT) ?? 'null') as ProjectRef | null } catch { return null }
}
function setCurrent(ref: ProjectRef | null) {
  try { if (ref) localStorage.setItem(CURRENT, JSON.stringify(ref)); else localStorage.removeItem(CURRENT) } catch { /* noop */ }
}

export const defaultName = (d: Design) => `${getLook(d.look).name} · ${getPlan(d.plan).name}`

export class SaveConflict extends Error {}

export async function saveDesign(design: Design, renders: RenderItem[]): Promise<ProjectRef> {
  const ref = currentProject()
  const revision = (ref?.revision ?? 0) + 1
  const doc: ProjectDoc = { format: FORMAT, graphRevision: revision, design, renders: renders.slice(0, 20), meta: { name: defaultName(design), updatedAt: new Date().toISOString() } }
  const res = ref
    ? await apiFetch(`/api/projects/${ref.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: doc.meta.name, scene: doc, base_revision: ref.revision }) })
    : await apiFetch('/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: doc.meta.name, scene: doc }) })
  if (res.status === 409) throw new SaveConflict('This design was changed in another window. Reload it before saving.')
  if (res.status === 404 && ref) { setCurrent(null); return saveDesign(design, renders) }
  if (!res.ok) throw new Error(`Could not save (${res.status}).`)
  const body = (await res.json()) as { id: string }
  const next = { id: body.id, revision }
  setCurrent(next)
  return next
}

export async function listProjects(): Promise<ProjectSummary[]> {
  const res = await apiFetch('/api/projects')
  if (!res.ok) throw new Error(`Could not load your designs (${res.status}).`)
  return res.json() as Promise<ProjectSummary[]>
}

export async function openProject(id: string): Promise<{ design: Design; renders: RenderItem[] }> {
  const res = await apiFetch(`/api/projects/${id}`)
  if (!res.ok) throw new Error('This design could not be opened.')
  const body = (await res.json()) as { scene: ProjectDoc }
  if (body.scene?.format !== FORMAT) throw new Error('This design was made with an older version of Wright.')
  const design = Design.parse(body.scene.design)
  setCurrent({ id, revision: body.scene.graphRevision ?? 0 })
  return { design, renders: body.scene.renders ?? [] }
}

export function forgetCurrentProject() { setCurrent(null) }
