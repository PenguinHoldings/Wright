import type { SceneGraph } from '@pascal-app/core'
import { DEFAULT_SCENE } from './default-scene'
import { pascalToWright, wrightToPascal } from './wright-pascal'
import type { WrightAsset, WrightScene } from './wright-types'

const STORAGE_KEY = 'wright.pascal.experiment.v1'
const FIXTURE_STORAGE_KEY = 'wright.pascal.fixture.v1'
const PROJECT_PREFIX = '[Pascal experiment]'

export interface ExperimentEnvelope {
  format: 'wright-pascal/1'
  graph: SceneGraph
  wrightMeta: {
    name: string
    sourceProjectId?: string
    savedAt: string
  }
}

interface ProjectSummary { id: string; name: string; updated_at: string }
interface Project extends ProjectSummary { scene: unknown }

let remoteProjectId: string | null = null
let sourceProjectId: string | undefined

function fixtureMode(): boolean {
  return typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('fixture') === '1'
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  })
  if (!response.ok) throw new Error(`${init?.method ?? 'GET'} ${path} returned ${response.status}`)
  return response.status === 204 ? undefined as T : response.json() as Promise<T>
}

export async function loadAssets(): Promise<WrightAsset[]> {
  try {
    const response = await fetch('/api/catalog/assets')
    if (!response.ok) return []
    const assets = await response.json()
    return Array.isArray(assets) ? assets as WrightAsset[] : []
  } catch {
    return []
  }
}

function isEnvelope(value: unknown): value is ExperimentEnvelope {
  if (!value || typeof value !== 'object') return false
  const candidate = value as Partial<ExperimentEnvelope>
  return candidate.format === 'wright-pascal/1' && !!candidate.graph?.nodes && Array.isArray(candidate.graph.rootNodeIds)
}

function isWrightScene(value: unknown): value is WrightScene {
  if (!value || typeof value !== 'object') return false
  const candidate = value as Partial<WrightScene>
  return Array.isArray(candidate.walls) && Array.isArray(candidate.zones) && Array.isArray(candidate.items)
}

export async function loadExperiment(assets: WrightAsset[]): Promise<{ graph: SceneGraph; source: string }> {
  if (fixtureMode()) {
    const saved = sessionStorage.getItem(FIXTURE_STORAGE_KEY)
    if (saved) {
      const parsed = JSON.parse(saved)
      if (isEnvelope(parsed)) return { graph: parsed.graph, source: 'synthetic Luna smoke fixture' }
    }
    return { graph: wrightToPascal(DEFAULT_SCENE, assets), source: 'synthetic Luna smoke fixture' }
  }
  try {
    const local = localStorage.getItem(STORAGE_KEY)
    if (local) {
      const parsed = JSON.parse(local)
      if (isEnvelope(parsed)) return { graph: parsed.graph, source: 'local experiment' }
    }
  } catch { /* corrupt experiment cache falls through to the backend */ }

  try {
    const projects = await request<ProjectSummary[]>('/projects')
    const experiment = projects.find((project) => project.name.startsWith(PROJECT_PREFIX))
    if (experiment) {
      const project = await request<Project>(`/projects/${experiment.id}`)
      if (isEnvelope(project.scene)) {
        remoteProjectId = project.id
        sourceProjectId = project.scene.wrightMeta.sourceProjectId
        localStorage.setItem(STORAGE_KEY, JSON.stringify(project.scene))
        return { graph: project.scene.graph, source: `saved experiment ${project.name}` }
      }
    }

    const latest = projects
      .filter((project) => !project.name.startsWith(PROJECT_PREFIX))
      .sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at))[0]
    if (latest) {
      const project = await request<Project>(`/projects/${latest.id}`)
      if (isWrightScene(project.scene)) {
        sourceProjectId = project.id
        return { graph: wrightToPascal(project.scene, assets), source: `imported ${project.name}` }
      }
    }
  } catch { /* backend is optional for the local experiment */ }

  return { graph: wrightToPascal(DEFAULT_SCENE, assets), source: 'built-in experiment apartment' }
}

function envelope(graph: SceneGraph): ExperimentEnvelope {
  const scene = pascalToWright(graph)
  return {
    format: 'wright-pascal/1',
    graph,
    wrightMeta: { name: scene.name, sourceProjectId, savedAt: new Date().toISOString() },
  }
}

export async function saveExperiment(graph: SceneGraph, options?: { keepalive?: boolean }): Promise<void> {
  const document = envelope(graph)
  if (fixtureMode()) {
    sessionStorage.setItem(FIXTURE_STORAGE_KEY, JSON.stringify(document))
    return
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(document))
  try {
    if (remoteProjectId) {
      await request<Project>(`/projects/${remoteProjectId}`, {
        method: 'PUT',
        body: JSON.stringify({ name: `${PROJECT_PREFIX} ${document.wrightMeta.name}`, scene: document }),
        keepalive: options?.keepalive,
      })
    } else {
      const created = await request<Project>('/projects', {
        method: 'POST',
        body: JSON.stringify({ name: `${PROJECT_PREFIX} ${document.wrightMeta.name}`, scene: document }),
        keepalive: options?.keepalive,
      })
      remoteProjectId = created.id
    }
  } catch {
    // The local document remains durable; the host's status callback exposes offline state.
  }
}

export function clearLocalExperiment(): void {
  if (fixtureMode()) sessionStorage.removeItem(FIXTURE_STORAGE_KEY)
  else localStorage.removeItem(STORAGE_KEY)
}
