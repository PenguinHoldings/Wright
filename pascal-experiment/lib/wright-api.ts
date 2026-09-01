import type { SceneGraph } from '@pascal-app/core'
import { DEFAULT_SCENE } from './default-scene'
import { readEditorialBrief, type EditorialBrief } from './editorial-brief'
import {
  createProjectDocument,
  isProjectDocument,
  migrateProjectDocument,
  updateProjectDocument,
  type ProjectDecision,
  type ProjectDocumentPatch,
  type ProjectReference,
  type WrightProjectDocument,
} from './project-document'
import { wrightToPascal } from './wright-pascal'
import type { WrightAsset } from './wright-types'
import { authHeaders } from './supabase'

const STORAGE_KEY = 'wright.project.v2'
const FIXTURE_STORAGE_KEY = 'wright.project.fixture.v2'
const LEGACY_STORAGE_KEY = 'wright.pascal.experiment.v1'
const LEGACY_FIXTURE_STORAGE_KEY = 'wright.pascal.fixture.v1'

interface ProjectSummary { id: string; name: string; updated_at: string }
interface Project extends ProjectSummary { scene: unknown }

export class ProjectApiError extends Error {
  constructor(readonly status: number, message: string) { super(message) }
}

let remoteProjectId: string | null = null
let currentDocument: WrightProjectDocument | null = null
let saveQueue: Promise<unknown> = Promise.resolve()

export function runtimeAssetUrl(url: string, origin: string): string {
  if (!url) return url
  try {
    const parsed = new URL(url, `${origin.replace(/\/$/, '')}/`)
    const isWrightAsset = parsed.pathname.startsWith('/assets/')
    const isLocalHost = ['localhost', '127.0.0.1'].includes(parsed.hostname)
    if (!/^[a-z][a-z\d+.-]*:/i.test(url) || (isWrightAsset && isLocalHost)) {
      return new URL(`${parsed.pathname}${parsed.search}${parsed.hash}`, origin).href
    }
    return url
  } catch {
    return url
  }
}

export function graphWithRuntimeAssetUrls(graph: SceneGraph, origin: string): SceneGraph {
  const nodes = Object.fromEntries(Object.entries(graph.nodes).map(([id, node]) => {
    if (node.type !== 'item') return [id, node]
    const item = node as typeof node & { asset?: { src?: string } }
    const src = item.asset?.src
    if (!src) return [id, node]
    const next = runtimeAssetUrl(src, origin)
    return [id, next === src ? node : { ...node, asset: { ...item.asset, src: next } }]
  })) as SceneGraph['nodes']
  return { ...graph, nodes }
}

function runtimeGraph(graph: SceneGraph): SceneGraph {
  return typeof window === 'undefined' ? graph : graphWithRuntimeAssetUrls(graph, window.location.origin)
}

function fixtureMode(): boolean {
  return typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('fixture') === '1'
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, { ...init, headers: { 'Content-Type': 'application/json', ...(await authHeaders()) } })
  if (!response.ok) {
    const detail = await response.json().catch(() => null) as { detail?: string | { message?: string } } | null
    const message = typeof detail?.detail === 'string' ? detail.detail : detail?.detail?.message
    throw new ProjectApiError(response.status, message ?? `${init?.method ?? 'GET'} ${path} returned ${response.status}`)
  }
  return response.status === 204 ? undefined as T : response.json() as Promise<T>
}

export async function loadAssets(): Promise<WrightAsset[]> {
  try {
    const response = await fetch('/api/catalog/assets')
    if (!response.ok) return []
    const assets = await response.json()
    if (!Array.isArray(assets)) return []
    const origin = window.location.origin
    return (assets as WrightAsset[]).map((asset) => ({ ...asset, glb_url: runtimeAssetUrl(asset.glb_url, origin) }))
  } catch { return [] }
}

function parseArray<T>(key: string): T[] {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? '[]')
    return Array.isArray(value) ? value as T[] : []
  } catch { return [] }
}

function legacyState(): { budget: number | null; direction: EditorialBrief | null; references: ProjectReference[]; decisions: string[] } {
  const budget = Number(localStorage.getItem('wright.pascal.budget'))
  return {
    budget: Number.isFinite(budget) && budget > 0 ? budget : null,
    direction: readEditorialBrief(),
    references: parseArray<ProjectReference>('wright.pascal.references'),
    decisions: parseArray<string>('wright.pascal.decisions'),
  }
}

function activate(document: WrightProjectDocument): WrightProjectDocument {
  currentDocument = { ...document, graph: runtimeGraph(document.graph) }
  return currentDocument
}

function storageKey(projectId?: string | null): string {
  if (fixtureMode()) return FIXTURE_STORAGE_KEY
  return projectId ? `${STORAGE_KEY}:${projectId}` : STORAGE_KEY
}

function localDocument(assets: WrightAsset[], projectId?: string | null): WrightProjectDocument | null {
  const storage = fixtureMode() ? sessionStorage : localStorage
  const keys = fixtureMode() ? [FIXTURE_STORAGE_KEY, LEGACY_FIXTURE_STORAGE_KEY] : projectId ? [storageKey(projectId)] : [STORAGE_KEY, LEGACY_STORAGE_KEY]
  for (const key of keys) {
    try {
      const raw = storage.getItem(key)
      if (!raw) continue
      const migrated = migrateProjectDocument(JSON.parse(raw), assets, legacyState())
      if (migrated) return migrated
    } catch { /* corrupt local state falls through to the backend or example */ }
  }
  return null
}

function persistLocal(document: WrightProjectDocument): void {
  const storage = fixtureMode() ? sessionStorage : localStorage
  storage.setItem(storageKey(document.meta.projectId), JSON.stringify(document))
}

export async function loadProject(assets: WrightAsset[], requestedProjectId?: string): Promise<{ document: WrightProjectDocument; graph: SceneGraph; source: string }> {
  remoteProjectId = requestedProjectId ?? null
  const local = localDocument(assets, requestedProjectId)
  if (local) {
    remoteProjectId = local.meta.projectId ?? null
    let selected = local
    let source = fixtureMode() ? 'synthetic fixture' : 'local project'
    if (!fixtureMode() && remoteProjectId) {
      try {
        const project = await request<Project>(`/projects/${remoteProjectId}`)
        const remote = migrateProjectDocument(project.scene, assets, { ...legacyState(), name: project.name, sourceProjectId: project.id })
        const syncedRevision = local.meta.syncedGraphRevision ?? local.graphRevision
        if (remote && local.graphRevision === syncedRevision && remote.graphRevision > syncedRevision) {
          selected = { ...remote, meta: { ...remote.meta, projectId: project.id, syncedGraphRevision: remote.graphRevision } }
          source = project.name
        }
      } catch { /* keep the local recovery copy when the backend is unavailable */ }
    }
    const document = activate(selected)
    persistLocal(document)
    return { document, graph: document.graph, source }
  }
  if (!fixtureMode() && requestedProjectId) {
    const project = await request<Project>(`/projects/${requestedProjectId}`)
    const migrated = migrateProjectDocument(project.scene, assets, { ...legacyState(), name: project.name, sourceProjectId: project.id })
    if (!migrated) throw new ProjectApiError(422, 'This project uses an unsupported scene format.')
    remoteProjectId = project.id
    const document = activate({ ...migrated, meta: { ...migrated.meta, projectId: project.id, syncedGraphRevision: migrated.graphRevision } })
    persistLocal(document)
    return { document, graph: document.graph, source: isProjectDocument(project.scene) ? project.name : `Migrated ${project.name}` }
  }
  if (!fixtureMode()) {
    try {
      const projects = (await request<ProjectSummary[]>('/projects')).sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at))
      for (const summary of projects) {
        const project = await request<Project>(`/projects/${summary.id}`)
        const migrated = migrateProjectDocument(project.scene, assets, { ...legacyState(), name: project.name, sourceProjectId: project.id })
        if (!migrated) continue
        remoteProjectId = project.id
        const document = activate({ ...migrated, meta: { ...migrated.meta, projectId: project.id, syncedGraphRevision: migrated.graphRevision } })
        persistLocal(document)
        return { document, graph: document.graph, source: isProjectDocument(project.scene) ? project.name : `Migrated ${project.name}` }
      }
    } catch { /* authenticated backend is optional during local/offline work */ }
  }
  const document = activate(createProjectDocument(wrightToPascal(DEFAULT_SCENE, assets), { name: DEFAULT_SCENE.name }))
  persistLocal(document)
  return { document, graph: document.graph, source: fixtureMode() ? 'synthetic fixture' : 'Example apartment' }
}

export interface ProjectSaveResult {
  document: WrightProjectDocument
  remote: 'saved' | 'offline' | 'fixture'
}

async function performSave(graph: SceneGraph, patch: ProjectDocumentPatch, options?: { keepalive?: boolean }): Promise<ProjectSaveResult> {
  const base = currentDocument ?? createProjectDocument(graph, { name: 'Untitled home' })
  const baseRevision = base.meta.syncedGraphRevision ?? base.graphRevision
  const next = updateProjectDocument(base, graph, patch)
  currentDocument = next
  persistLocal(next)
  if (fixtureMode()) return { document: next, remote: 'fixture' }
  try {
    const outbound = { ...next, meta: { ...next.meta, syncedGraphRevision: next.graphRevision } }
    if (remoteProjectId) {
      await request<Project>(`/projects/${remoteProjectId}`, {
        method: 'PUT', body: JSON.stringify({ name: next.meta.name, scene: outbound, base_revision: baseRevision }), keepalive: options?.keepalive,
      })
    } else {
      const created = await request<Project>('/projects', {
        method: 'POST', body: JSON.stringify({ name: next.meta.name, scene: outbound }), keepalive: options?.keepalive,
      })
      remoteProjectId = created.id
      currentDocument = { ...outbound, meta: { ...outbound.meta, projectId: created.id } }
      persistLocal(currentDocument)
      return { document: currentDocument, remote: 'saved' }
    }
    currentDocument = outbound
    persistLocal(outbound)
    return { document: outbound, remote: 'saved' }
  } catch (error) {
    if (error instanceof ProjectApiError && error.status === 409) throw error
    return { document: next, remote: 'offline' }
  }
}

export function saveProject(graph: SceneGraph, patch: ProjectDocumentPatch = {}, options?: { keepalive?: boolean }): Promise<ProjectSaveResult> {
  const task = saveQueue.then(() => performSave(graph, patch, options))
  saveQueue = task.catch(() => undefined)
  return task
}

export function currentProject(): WrightProjectDocument | null { return currentDocument }

export function addProjectDecision(statement: string, status: ProjectDecision['status'] = 'confirmed'): Promise<ProjectSaveResult> | null {
  if (!currentDocument) return null
  const decision: ProjectDecision = { id: `decision-${Date.now()}`, statement, status, createdAt: new Date().toISOString() }
  return saveProject(currentDocument.graph, { decisions: [...currentDocument.decisions, decision].slice(-50) })
}

export function clearLocalProject(): void {
  if (fixtureMode()) {
    sessionStorage.removeItem(FIXTURE_STORAGE_KEY)
    sessionStorage.removeItem(LEGACY_FIXTURE_STORAGE_KEY)
  } else {
    localStorage.removeItem(storageKey(currentDocument?.meta.projectId))
    localStorage.removeItem(LEGACY_STORAGE_KEY)
  }
  currentDocument = null
}
