/**
 * Wall-mounted annotations that name a ROOM instead of a wall.
 *
 * Caught by the live resolver probe (construction-live.test.ts): "put an AC unit in the
 * master bedroom" is the phrasing a user actually says, and the model faithfully emits
 * `at: {ref: "region:master_bedroom"}`. But ac_unit is onWall, so the mutator took the wall
 * branch, handed a region name to resolveWall, got nothing, and failed the call outright.
 * These lock in the fallback that picks a wall of the named room.
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { TEMPLATE_SCENE } from './template'
import { useScene } from './store'
import { dispatch } from './mutators'

const annotations = () => useScene.getState().scene.annotations ?? []

beforeEach(() => {
  useScene.setState({ scene: structuredClone(TEMPLATE_SCENE) })
})

describe('wall-mounted annotation addressed to a region', () => {
  it('mounts an AC unit named by room on an exterior wall of that room', () => {
    const [res] = dispatch([
      { name: 'annotate_construction', arguments: { kind: 'ac_unit', at: { ref: 'region:master_bedroom' } } },
    ])

    expect(res.ok, res.error).toBe(true)
    const ann = annotations().at(-1)!
    expect(ann.kind).toBe('ac_unit')

    const wall = useScene.getState().scene.walls.find((w) => w.id === ann.wallId)
    expect(wall, 'annotation did not land on a wall').toBeTruthy()
    expect(wall!.exterior, 'AC should prefer an exterior wall').toBe(true)
    // The master bedroom is the [0,0]-[6,4] block; the chosen wall must bound it.
    expect(['wall_bot_mb', 'wall_left']).toContain(wall!.id)
  })

  it('mounts an outlet named by room on a wall of that room', () => {
    const [res] = dispatch([
      { name: 'annotate_construction', arguments: { kind: 'add_outlet', at: { ref: 'region:living_room' } } },
    ])

    expect(res.ok, res.error).toBe(true)
    expect(annotations().at(-1)!.wallId).toBeTruthy()
  })

  it('still fails loudly when the room does not exist', () => {
    const [res] = dispatch([
      { name: 'annotate_construction', arguments: { kind: 'ac_unit', at: { ref: 'region:conservatory' } } },
    ])

    expect(res.ok).toBe(false)
    expect(res.error).toMatch(/could not resolve/i)
  })

  it('leaves floor/ceiling point kinds on the region path', () => {
    const [res] = dispatch([
      { name: 'annotate_construction', arguments: { kind: 'drainage_point', at: { ref: 'region:kitchen' } } },
    ])

    expect(res.ok, res.error).toBe(true)
    expect(annotations().at(-1)!.kind).toBe('drainage_point')
  })
})
