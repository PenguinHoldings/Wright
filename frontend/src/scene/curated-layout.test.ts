import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { CURATED, curatedFor, hasCuratedLayout } from './curated-layout'
import { furnishRoom } from './schemes'
import { dispatch } from './mutators'
import { buildWaypoints } from './waypoints'
import { useScene } from './store'
import { DEMO_SCENE } from './demo-template'
import { _setCatalogForTest, type Asset } from './asset-catalog'

const SOFA = 'sofa.test'
const LAMP = 'lamp.test'
const FIXTURE: Asset[] = [
  { key: SOFA, name: 'Test Sofa', category: 'sofa', profile_tags: [], glb_url: '/a.glb',
    dimensions: { width: 2.1, depth: 0.9, height: 0.8 }, description: '' } as Asset,
  { key: LAMP, name: 'Test Lamp', category: 'lamp', profile_tags: [], glb_url: '/b.glb',
    dimensions: { width: 0.4, depth: 0.4, height: 1.5 }, description: '' } as Asset,
]

const run = () => {
  const scene = useScene.getState().scene
  return furnishRoom(buildWaypoints(scene), 'region:zone_living', [{ template: 'seating_group' }],
    (calls) => dispatch(calls))
}

beforeEach(() => {
  _setCatalogForTest(FIXTURE)
  useScene.setState({ scene: { ...structuredClone(DEMO_SCENE), items: [] } })
})
afterEach(() => { delete CURATED.zone_living })

describe('curated layouts', () => {
  it('falls through to the rule-based compiler when a room is not curated', () => {
    // The living room ships an art-directed layout now, so test with a room that does not:
    // the hall has no pinned layout, so it must fall through to the compiler.
    expect(hasCuratedLayout('zone_hall')).toBe(false)
    expect(curatedFor('zone_hall')).toBeNull()
  })

  it('places the pinned pieces at exactly their pinned coordinates', () => {
    CURATED.zone_living = [
      { assetKey: SOFA, position: [3.2, 6.1], rotation: 180 },
      { assetKey: LAMP, position: [1.1, 7.2], rotation: 45 },
    ]
    expect(run().ok).toBe(true)
    const items = useScene.getState().scene.items
    expect(items).toHaveLength(2)
    const sofa = items.find((i) => i.assetKey === SOFA)!
    expect(sofa.position).toEqual([3.2, 6.1])
    expect(sofa.rotation).toBe(180)
  })

  it('does not duplicate on a second compile — the pinned room is idempotent', () => {
    CURATED.zone_living = [{ assetKey: SOFA, position: [3.2, 6.1], rotation: 180 }]
    run()
    run()
    expect(useScene.getState().scene.items).toHaveLength(1)
  })

  it('reports an unknown key rather than silently placing nothing', () => {
    CURATED.zone_living = [{ assetKey: 'ghost.missing', position: [3, 6], rotation: 0 }]
    expect(run().detail).toContain('not in catalog')
  })

  it('leaves un-curated rooms to the compiler in the same flat', () => {
    CURATED.zone_living = [{ assetKey: SOFA, position: [3.2, 6.1], rotation: 180 }]
    const scene = useScene.getState().scene
    const out = furnishRoom(buildWaypoints(scene), 'region:zone_master',
      [{ template: 'bed_wall' }], (calls) => dispatch(calls))
    // No pinned layout for the master, so it went through the rules — whatever it managed
    // to place, it did not consult CURATED.
    expect(out.roomName).toBe('Master Bedroom')
  })
})
