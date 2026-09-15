import { describe, expect, it } from 'vitest'
import { deriveWorkPackages, type DesignForBuild } from './work-packages'

const NOW = '2026-09-02T12:00:00.000Z'

const design: DesignForBuild = {
  graphRevision: 12,
  now: NOW,
  rooms: [{ id: 'zone_living', name: 'Living room' }, { id: 'zone_kitchen', name: 'Kitchen' }],
  bindings: [
    { id: 'b_floor', roomId: 'zone_living', kind: 'finish', nodeId: 'n1' },
    { id: 'b_sofa', roomId: 'zone_living', kind: 'product', nodeId: 'n2' },
    { id: 'b_rug', roomId: 'zone_living', kind: 'product', nodeId: 'n3' },
    { id: 'b_cabinets', roomId: 'zone_kitchen', kind: 'custom-fabrication', nodeId: 'n4' },
  ],
  structural: [{ id: 's1', roomId: 'zone_living', description: 'remove partition wall W3' }],
}

describe('deriveWorkPackages', () => {
  it('derives structural, surfaces and install packages with real build order', () => {
    const { packages } = deriveWorkPackages(design)
    const byId = Object.fromEntries(packages.map((p) => [p.id, p]))
    // structural exists
    const struct = packages.find((p) => p.title.startsWith('Structural'))!
    expect(struct.acceptanceCriteria).toContain('Licensed engineer sign-off')
    // living surfaces depends on structural
    expect(byId['wp_zone_living_surfaces']!.dependencyPackageIds).toContain(struct.id)
    expect(byId['wp_zone_living_surfaces']!.bindingIds).toEqual(['b_floor'])
    // living install depends on structural AND surfaces
    expect(byId['wp_zone_living_install']!.dependencyPackageIds).toEqual(expect.arrayContaining([struct.id, 'wp_zone_living_surfaces']))
    expect(byId['wp_zone_living_install']!.bindingIds).toEqual(['b_sofa', 'b_rug'])
    // all draft, revision-bound
    expect(packages.every((p) => p.status === 'draft' && p.graphRevision === 12)).toBe(true)
  })

  it('creates a kitchen install package with no surfaces dependency when there is no finish', () => {
    const { packages } = deriveWorkPackages(design)
    const kitchen = packages.find((p) => p.id === 'wp_zone_kitchen_install')!
    expect(kitchen).toBeTruthy()
    expect(packages.find((p) => p.id === 'wp_zone_kitchen_surfaces')).toBeUndefined()
    expect(kitchen.dependencyPackageIds).toEqual([]) // no structural or surfaces in kitchen
  })

  it('pairs every package with a milestone carrying acceptance criteria', () => {
    const { packages, milestones } = deriveWorkPackages(design)
    for (const p of packages) {
      const ms = milestones.find((m) => m.workPackageId === p.id)
      expect(ms).toBeTruthy()
      expect(ms!.acceptanceCriteria.length).toBeGreaterThan(0)
      expect(ms!.status).toBe('not-started')
    }
  })

  it('produces nothing for an empty design', () => {
    const { packages, milestones } = deriveWorkPackages({ graphRevision: 1, rooms: [], bindings: [], structural: [], now: NOW })
    expect(packages).toEqual([])
    expect(milestones).toEqual([])
  })
})
