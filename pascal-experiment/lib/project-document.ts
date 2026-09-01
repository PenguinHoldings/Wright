import type { SceneGraph } from '@pascal-app/core'
import type { EditorialBrief } from './editorial-brief'
import { wrightToPascal } from './wright-pascal'
import type { WrightAsset, WrightScene } from './wright-types'

export const PROJECT_FORMAT = 'wright-project/2' as const
export const PROJECT_SCHEMA_VERSION = 2 as const

export interface ProjectReference {
  id: string
  url: string
  label: string
  pinned: boolean
  createdAt?: string
  provenance?: { source?: string; license?: string }
}

export interface ProjectDecision {
  id: string
  statement: string
  status: 'confirmed' | 'rejected'
  createdAt: string
}

export interface ProjectUnresolved {
  id: string
  kind: 'measurement' | 'product' | 'finish' | 'construction' | 'professional-review' | 'other'
  label: string
  nodeIds: string[]
  createdAt: string
}

export interface ProjectBrief {
  location?: string
  household?: string
  roomsInScope: string[]
  retainedNotes: string[]
  targetBudgetEgp: number | null
  budgetFlexibility?: 'fixed' | 'some' | 'flexible'
  includesDelivery?: boolean
  includesInstallation?: boolean
}

export interface WrightProjectDocument {
  format: typeof PROJECT_FORMAT
  schemaVersion: typeof PROJECT_SCHEMA_VERSION
  graphRevision: number
  graph: SceneGraph
  meta: {
    name: string
    projectId?: string
    syncedGraphRevision?: number
    sourceProjectId?: string
    createdAt: string
    updatedAt: string
  }
  brief: ProjectBrief
  direction: EditorialBrief | null
  references: ProjectReference[]
  decisions: ProjectDecision[]
  unresolved: ProjectUnresolved[]
}

export interface LegacyExperimentEnvelope {
  format: 'wright-pascal/1'
  graph: SceneGraph
  wrightMeta: { name: string; sourceProjectId?: string; savedAt: string }
}

export interface ProjectDocumentPatch {
  name?: string
  brief?: Partial<ProjectBrief>
  direction?: EditorialBrief | null
  references?: ProjectReference[]
  decisions?: ProjectDecision[]
  unresolved?: ProjectUnresolved[]
}

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' ? value as Record<string, unknown> : null
}

function validGraph(value: unknown): value is SceneGraph {
  const candidate = record(value)
  return !!candidate && !!record(candidate.nodes) && Array.isArray(candidate.rootNodeIds)
}

export function isProjectDocument(value: unknown): value is WrightProjectDocument {
  const candidate = record(value)
  return candidate?.format === PROJECT_FORMAT
    && candidate.schemaVersion === PROJECT_SCHEMA_VERSION
    && Number.isInteger(candidate.graphRevision)
    && Number(candidate.graphRevision) >= 0
    && validGraph(candidate.graph)
    && !!record(candidate.meta)
    && !!record(candidate.brief)
    && Array.isArray(candidate.references)
    && Array.isArray(candidate.decisions)
    && Array.isArray(candidate.unresolved)
}

export function isLegacyExperimentEnvelope(value: unknown): value is LegacyExperimentEnvelope {
  const candidate = record(value)
  return candidate?.format === 'wright-pascal/1' && validGraph(candidate.graph) && !!record(candidate.wrightMeta)
}

export function isLegacyWrightScene(value: unknown): value is WrightScene {
  const candidate = record(value)
  return !!candidate && Array.isArray(candidate.walls) && Array.isArray(candidate.zones) && Array.isArray(candidate.items)
}

function iso(value?: string): string {
  return value && Number.isFinite(Date.parse(value)) ? value : new Date().toISOString()
}

function defaultBrief(): ProjectBrief {
  return { roomsInScope: [], retainedNotes: [], targetBudgetEgp: null }
}

export function createProjectDocument(
  graph: SceneGraph,
  options: {
    name: string
    projectId?: string
    syncedGraphRevision?: number
    sourceProjectId?: string
    createdAt?: string
    updatedAt?: string
    legacyBudget?: number | null
    legacyDirection?: EditorialBrief | null
    legacyReferences?: ProjectReference[]
    legacyDecisions?: string[]
  },
): WrightProjectDocument {
  const createdAt = iso(options.createdAt)
  const updatedAt = iso(options.updatedAt ?? createdAt)
  return {
    format: PROJECT_FORMAT,
    schemaVersion: PROJECT_SCHEMA_VERSION,
    graphRevision: 0,
    graph,
    meta: {
      name: options.name || 'Untitled home', projectId: options.projectId,
      syncedGraphRevision: options.syncedGraphRevision, sourceProjectId: options.sourceProjectId,
      createdAt, updatedAt,
    },
    brief: { ...defaultBrief(), targetBudgetEgp: options.legacyBudget ?? null },
    direction: options.legacyDirection ?? null,
    references: options.legacyReferences ?? [],
    decisions: (options.legacyDecisions ?? []).map((statement, index) => ({
      id: `legacy-decision-${index + 1}`,
      statement,
      status: 'confirmed' as const,
      createdAt: updatedAt,
    })),
    unresolved: [],
  }
}

export function migrateProjectDocument(
  value: unknown,
  assets: WrightAsset[],
  legacy: {
    name?: string
    sourceProjectId?: string
    budget?: number | null
    direction?: EditorialBrief | null
    references?: ProjectReference[]
    decisions?: string[]
  } = {},
): WrightProjectDocument | null {
  if (isProjectDocument(value)) return value
  if (isLegacyExperimentEnvelope(value)) {
    return createProjectDocument(value.graph, {
      name: value.wrightMeta.name,
      sourceProjectId: value.wrightMeta.sourceProjectId,
      createdAt: value.wrightMeta.savedAt,
      updatedAt: value.wrightMeta.savedAt,
      legacyBudget: legacy.budget,
      legacyDirection: legacy.direction,
      legacyReferences: legacy.references,
      legacyDecisions: legacy.decisions,
    })
  }
  if (isLegacyWrightScene(value)) {
    return createProjectDocument(wrightToPascal(value, assets), {
      name: legacy.name ?? value.name ?? 'Imported home',
      sourceProjectId: legacy.sourceProjectId,
      legacyBudget: legacy.budget,
      legacyDirection: legacy.direction,
      legacyReferences: legacy.references,
      legacyDecisions: legacy.decisions,
    })
  }
  return null
}

export function updateProjectDocument(
  current: WrightProjectDocument,
  graph: SceneGraph,
  patch: ProjectDocumentPatch = {},
  now = new Date().toISOString(),
): WrightProjectDocument {
  return {
    ...current,
    graph,
    graphRevision: current.graphRevision + 1,
    meta: { ...current.meta, name: patch.name ?? current.meta.name, updatedAt: now },
    brief: { ...current.brief, ...patch.brief },
    direction: patch.direction === undefined ? current.direction : patch.direction,
    references: patch.references ?? current.references,
    decisions: patch.decisions ?? current.decisions,
    unresolved: patch.unresolved ?? current.unresolved,
  }
}
