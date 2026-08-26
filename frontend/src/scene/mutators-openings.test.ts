/**
 * Opening tools (pillar A) — add / move / resize / remove doors & windows through the same
 * deterministic dispatch path chat drives. The IR always modelled openings; these tools make
 * them editable instead of frozen at generation time.
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { TEMPLATE_SCENE } from './template'
import { useScene } from './store'
import { dispatch } from './mutators'
import { openingsOnWall } from './openings'

const BACK = 'wall_top_lv' // semantic 'back_wall', 8 m long
const scene = () => useScene.getState().scene
const backOpenings = () => openingsOnWall(scene().openings, BACK)

beforeEach(() => {
  useScene.setState({ scene: structuredClone(TEMPLATE_SCENE) })
})

describe('add_opening', () => {
  it('adds a window (with a sill) to a named wall', () => {
    const before = backOpenings().length
    const [res] = dispatch([{ name: 'add_opening', arguments: { type: 'window', wall_waypoint: 'wall:back_wall' } }])
    expect(res.ok, res.error).toBe(true)
    const after = backOpenings()
    expect(after.length).toBe(before + 1)
    const added = after.find((o) => o.type === 'window' && o.sill != null)
    expect(added).toBeTruthy()
    expect(added!.wallId).toBe(BACK)
  })

  it('adds a door (no sill) to a named wall', () => {
    const [res] = dispatch([{ name: 'add_opening', arguments: { type: 'door', wall_waypoint: 'wall:back_wall' } }])
    expect(res.ok, res.error).toBe(true)
    expect(backOpenings().some((o) => o.type === 'door' && o.sill == null)).toBe(true)
  })

  it('honours an explicit width and position', () => {
    // Clear anything already on this wall so the requested centre slot is deterministic.
    const s = scene()
    useScene.setState({ scene: { ...s, openings: s.openings.filter((o) => o.wallId !== BACK) } })
    const [res] = dispatch([{ name: 'add_opening', arguments: { type: 'window', wall_waypoint: 'wall:back_wall', width: 2, position: 0.5 } }])
    expect(res.ok, res.error).toBe(true)
    const w = backOpenings().find((o) => o.width === 2)
    expect(w).toBeTruthy()
    expect(w!.position).toBeCloseTo(0.5, 5)
  })

  it('refuses an opening too wide for the wall', () => {
    const [res] = dispatch([{ name: 'add_opening', arguments: { type: 'window', wall_waypoint: 'wall:back_wall', width: 40 } }])
    expect(res.ok).toBe(false)
    expect(res.error).toMatch(/no room|smaller|fit/i)
  })

  it('errors on an unresolvable wall', () => {
    const [res] = dispatch([{ name: 'add_opening', arguments: { type: 'window', wall_waypoint: 'wall:nonsense_xyz' } }])
    expect(res.ok).toBe(false)
  })
})

describe('move / resize / remove', () => {
  it('moves the first opening on a wall to a new position', () => {
    dispatch([{ name: 'add_opening', arguments: { type: 'window', wall_waypoint: 'wall:back_wall', width: 1, position: 0.5 } }])
    const [res] = dispatch([{ name: 'move_opening', arguments: { wall_waypoint: 'wall:back_wall', opening_type: 'window', position: 0.2 } }])
    expect(res.ok, res.error).toBe(true)
    const w = openingsOnWall(scene().openings, BACK, 'window')[0]
    expect(w.position).toBeCloseTo(0.2, 5)
  })

  it('resizes an opening when the new width fits', () => {
    dispatch([{ name: 'add_opening', arguments: { type: 'window', wall_waypoint: 'wall:back_wall', width: 1, position: 0.5 } }])
    const [res] = dispatch([{ name: 'resize_opening', arguments: { wall_waypoint: 'wall:back_wall', opening_type: 'window', width: 2.4 } }])
    expect(res.ok, res.error).toBe(true)
    expect(openingsOnWall(scene().openings, BACK, 'window').some((o) => o.width === 2.4)).toBe(true)
  })

  it('refuses a resize that no longer fits', () => {
    dispatch([{ name: 'add_opening', arguments: { type: 'window', wall_waypoint: 'wall:back_wall', width: 1, position: 0.5 } }])
    const [res] = dispatch([{ name: 'resize_opening', arguments: { wall_waypoint: 'wall:back_wall', opening_type: 'window', width: 40 } }])
    expect(res.ok).toBe(false)
  })

  it('removes an opening', () => {
    dispatch([{ name: 'add_opening', arguments: { type: 'door', wall_waypoint: 'wall:back_wall' } }])
    const beforeDoors = openingsOnWall(scene().openings, BACK, 'door').length
    const [res] = dispatch([{ name: 'remove_opening', arguments: { wall_waypoint: 'wall:back_wall', opening_type: 'door' } }])
    expect(res.ok, res.error).toBe(true)
    expect(openingsOnWall(scene().openings, BACK, 'door').length).toBe(beforeDoors - 1)
  })

  it('errors when addressing an opening that is not there', () => {
    const [res] = dispatch([{ name: 'remove_opening', arguments: { wall_waypoint: 'wall:back_wall', opening_type: 'door', index: 9 } }])
    expect(res.ok).toBe(false)
  })
})
