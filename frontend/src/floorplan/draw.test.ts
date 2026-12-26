import { describe, expect, it } from 'vitest'
import { drawingIssues, drawnPlan, openingOn, resizeRoom, suggestOpenings, type Drawing } from './draw'
import { planToScene } from './plan'

const two: Drawing = {
  name: 'Two rooms',
  rooms: [
    { id: 'a', name: 'Living room', category: 'living', x: 0, y: 0, w: 5, h: 4 },
    { id: 'b', name: 'Bedroom', category: 'bedroom', x: 5, y: 1, w: 3, h: 4 },
  ],
  openings: [],
}

describe('a drawn plan', () => {
  it('has one wall where two rooms touch', () => {
    const { walls } = drawnPlan(two)
    const shared = walls.filter((w) => !w.exterior)
    expect(shared).toHaveLength(1)
    expect([shared[0].a, shared[0].b]).toEqual([[5, 1], [5, 4]])
    // No wall is drawn twice.
    const outer = walls.filter((w) => w.exterior).reduce((s, w) => s + Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), 0)
    expect(outer).toBeCloseTo(2 * (5 + 4) + 2 * (3 + 4) - 2 * 3)
  })

  it('keeps a door on its room when the room moves', () => {
    const wall = drawnPlan(two).walls.find((w) => w.exterior && w.rooms[0] === 'b')!
    const door = openingOn(two, wall, 'door')!
    const moved = { ...two, openings: [door], rooms: two.rooms.map((r) => (r.id === 'b' ? { ...r, x: 20 } : r)) }
    expect(drawnPlan({ ...two, openings: [door] }).openings).toHaveLength(1)
    expect(drawnPlan(moved).openings).toHaveLength(1)
  })

  it('suggests a way into every room and light in it', () => {
    const three: Drawing = { ...two, rooms: [...two.rooms, { id: 'c', name: 'Bathroom', category: 'bathroom', x: 0, y: 4, w: 2, h: 2 }] }
    expect(drawingIssues(three)).toHaveLength(3)
    const openings = suggestOpenings(three)
    const done = { ...three, openings }
    expect(drawingIssues(done)).toEqual([])
    expect(openings.filter((o) => o.type === 'window').map((o) => o.roomId).sort()).toEqual(['a', 'b', 'c'])
    // Asking twice adds nothing.
    expect(suggestOpenings(done)).toHaveLength(openings.length)
  })

  it('stops overlapping rooms from being built', () => {
    const bad = { ...two, rooms: [two.rooms[0], { ...two.rooms[1], x: 4 }] }
    expect(drawingIssues(bad).filter((i) => i.blocking).map((i) => i.message)).toEqual(['Bedroom overlaps Living room.'])
  })

  it('removing the wall between two rooms leaves no wall in the scene', () => {
    const wall = drawnPlan(two).walls.find((w) => !w.exterior)!
    const scene = planToScene(drawnPlan({ ...two, openings: [openingOn(two, wall, 'open')!] }), 'Open')
    expect(scene.walls.some((w) => !w.exterior)).toBe(false)
  })

  it('moves the neighbours when a room is measured again', () => {
    const at = (id: string, x: number, y: number, w: number, h: number) => ({ id, name: id, category: 'bedroom', x, y, w, h })
    const d: Drawing = { name: 'p', openings: [], rooms: [at('a', 0, 0, 4, 4), at('b', 4, 0, 3, 4), at('c', 7, 1, 2, 3), at('d', 0, -3, 4, 3), at('n', 0, 4, 9, 2)] }
    const next = resizeRoom(d, 'a', 4.5, 5)
    const pos = Object.fromEntries(next.rooms.map((r) => [r.id, [r.x, r.y]]))
    expect(pos).toEqual({ a: [0, -1], b: [4.5, 0], c: [7.5, 1], d: [0, -4], n: [0, 4] })
    expect(drawingIssues(next).filter((i) => i.blocking)).toEqual([])
  })
})
