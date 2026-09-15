// Work-package derivation (plan §H: "Approved design revisions produce contractor-facing
// work packages and milestone acceptance criteria"). Given an approved design projected to a
// build-relevant shape — rooms, their specification bindings, and any structural notes — this
// derives draft ProjectWorkPackage records and a paired milestone for each, with dependencies
// that reflect real build order (structural → surfaces → install). Pure and deterministic; it
// proposes packages, it does not issue them (issuing is a governed transaction elsewhere).

import type { ProjectWorkPackage, ProjectMilestone } from './project-document'

export interface BuildBinding {
  id: string
  roomId: string
  kind: 'product' | 'finish' | 'custom-fabrication' | 'labor'
  nodeId?: string
}

export interface StructuralNote {
  id: string
  roomId?: string
  description: string
}

export interface DesignForBuild {
  graphRevision: number
  rooms: { id: string; name: string }[]
  bindings: BuildBinding[]
  structural: StructuralNote[]
  now?: string
}

export interface DerivedBuild {
  packages: ProjectWorkPackage[]
  milestones: ProjectMilestone[]
}

function pkg(base: Omit<ProjectWorkPackage, 'status' | 'assignedActorIds' | 'createdAt' | 'updatedAt'>, now: string): ProjectWorkPackage {
  return { ...base, status: 'draft', assignedActorIds: [], createdAt: now, updatedAt: now }
}

function milestone(id: string, workPackageId: string, title: string, graphRevision: number, acceptanceCriteria: string[]): ProjectMilestone {
  return { id, workPackageId, title, status: 'not-started', graphRevision, acceptanceCriteria, evidenceIds: [] }
}

/**
 * Derive draft work packages + milestones from an approved design. Order encoded in
 * `dependencyPackageIds`: structural work blocks the surfaces of its room, which block
 * that room's install. A package is only created when there is real scope for it.
 */
export function deriveWorkPackages(design: DesignForBuild): DerivedBuild {
  const now = design.now ?? new Date().toISOString()
  const rev = design.graphRevision
  const packages: ProjectWorkPackage[] = []
  const milestones: ProjectMilestone[] = []
  const roomName = (id: string) => design.rooms.find((room) => room.id === id)?.name ?? id

  // Structural packages, keyed by room so downstream work can depend on them.
  const structuralByRoom = new Map<string, string>()
  design.structural.forEach((note, index) => {
    const id = `wp_struct_${index}`
    packages.push(pkg({ id, title: `Structural — ${note.description}`, graphRevision: rev, nodeIds: [], bindingIds: [], dependencyPackageIds: [], acceptanceCriteria: ['Licensed engineer sign-off', 'Structural inspection passed'] }, now))
    milestones.push(milestone(`ms_${id}`, id, 'Structural verification', rev, ['Engineer sign-off recorded', 'Site inspection evidence attached']))
    if (note.roomId) structuralByRoom.set(note.roomId, id)
  })

  for (const room of design.rooms) {
    const inRoom = design.bindings.filter((binding) => binding.roomId === room.id)
    if (inRoom.length === 0 && !structuralByRoom.has(room.id)) continue
    const structuralDep = structuralByRoom.has(room.id) ? [structuralByRoom.get(room.id)!] : []

    const finishes = inRoom.filter((binding) => binding.kind === 'finish')
    let surfacesId: string | null = null
    if (finishes.length) {
      surfacesId = `wp_${room.id}_surfaces`
      packages.push(pkg({ id: surfacesId, title: `Surfaces — ${roomName(room.id)}`, graphRevision: rev, nodeIds: finishes.flatMap((b) => (b.nodeId ? [b.nodeId] : [])), bindingIds: finishes.map((b) => b.id), dependencyPackageIds: structuralDep, acceptanceCriteria: ['Substrate prepared and sound', 'Finish matches the approved specification', 'Coverage and edges inspected'] }, now))
      milestones.push(milestone(`ms_${surfacesId}`, surfacesId, `Surfaces accepted — ${roomName(room.id)}`, rev, ['Finish matches approved spec', 'Customer or Wright review passed']))
    }

    const installables = inRoom.filter((binding) => binding.kind === 'product' || binding.kind === 'custom-fabrication' || binding.kind === 'labor')
    if (installables.length) {
      const installId = `wp_${room.id}_install`
      const deps = [...structuralDep, ...(surfacesId ? [surfacesId] : [])]
      packages.push(pkg({ id: installId, title: `Furnish & install — ${roomName(room.id)}`, graphRevision: rev, nodeIds: installables.flatMap((b) => (b.nodeId ? [b.nodeId] : [])), bindingIds: installables.map((b) => b.id), dependencyPackageIds: deps, acceptanceCriteria: ['All items delivered and unpacked', 'Placed per the approved plan', 'No damage; assembly complete'] }, now))
      milestones.push(milestone(`ms_${installId}`, installId, `Install accepted — ${roomName(room.id)}`, rev, ['Placement matches plan', 'Site proof attached', 'Customer walkthrough passed']))
    }
  }

  return { packages, milestones }
}
