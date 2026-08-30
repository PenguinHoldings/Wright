import { describe, it, expect } from 'vitest'
import { dollhouseView } from './dollhouse'

const living = { name: 'Living', polygon: [[0, 0], [6, 0], [6, 5], [0, 5]] as [number, number][] }

describe('dollhouseView', () => {
  it('sits just outside the corner, above the walls, aimed at the room centre', () => {
    const v = dollhouseView(living, [{ type: 'door', at: [3, 0] }])
    console.log('door [3,0] -> cam', JSON.stringify([v.position[0], v.position[1], -v.position[2]]), 'fov', v.fov)
    // Above the 2.8 m walls, so they cannot occlude the floor — the failure of every
    // from-outside view tried at eye level.
    expect(v.position[1]).toBeGreaterThan(2.8)
    // Just beyond the footprint on whichever side, not far back: 2.6 m out at 5.2 m up filled
    // half the frame with the OUTSIDE of the near wall.
    const outX = Math.max(0 - v.position[0], v.position[0] - 6)
    const outY = Math.max(0 - -v.position[2], -v.position[2] - 5)
    expect(outX).toBeGreaterThan(0)
    expect(outX).toBeLessThan(1.5)
    expect(outY).toBeGreaterThan(0)
    expect(outY).toBeLessThan(1.5)
    // Aimed at the middle of the room.
    expect(v.target[0]).toBeCloseTo(3, 1)
    expect(-v.target[2]).toBeCloseTo(2.5, 1)
  })

  it('is deterministic — same room, same frame', () => {
    const a = dollhouseView(living, [{ type: 'window', at: [3, 5] }])
    const b = dollhouseView(living, [{ type: 'window', at: [3, 5] }])
    expect(a).toEqual(b)
  })

  it('stands opposite the door, whatever the windows do', () => {
    // The rule is the door and only the door: windows no longer move the camera, so a room's
    // view cannot drift as it is designed.
    const v = dollhouseView(living, [{ type: 'window', at: [3, 5] }, { type: 'door', at: [3, 0] }])
    const cam: [number, number] = [v.position[0], -v.position[2]]
    console.log('door [3,0]       -> camera', JSON.stringify(cam))
    expect(cam[1]).toBeGreaterThan(2.5)          // far side from the door
  })

  it('widens the field of view for a bigger room', () => {
    const small = dollhouseView({ name: 'S', polygon: [[0, 0], [3, 0], [3, 3], [0, 3]] }, [])
    const big = dollhouseView({ name: 'B', polygon: [[0, 0], [9, 0], [9, 7], [0, 7]] }, [])
    console.log('fov small/big    ->', small.fov, big.fov)
    expect(big.fov).toBeGreaterThan(small.fov)
  })
})

describe('doors', () => {
  const room = { name: 'Living', polygon: [[0, 0], [6, 0], [6, 5], [0, 5]] as [number, number][] }
  it('does not stand next to a door, even when that corner is furthest from the window', () => {
    // The common plan: window on the north wall, entry door on the south. Maximising distance
    // from the window alone puts the camera in the doorway and the leaf fills the frame.
    const v = dollhouseView(room, [
      { type: 'window', at: [3, 5] },
      { type: 'door', at: [0.6, 0] },
    ])
    const cam: [number, number] = [v.position[0], -v.position[2]]
    console.log('window [3,5] + door [0.6,0] -> camera', JSON.stringify(cam))
    expect(Math.hypot(cam[0] - 0.6, cam[1] - 0)).toBeGreaterThan(1.4)
  })
  it('is unaffected by windows — only the door moves it', () => {
    const a = dollhouseView(room, [{ type: 'door', at: [0.6, 0] }])
    const b = dollhouseView(room, [{ type: 'door', at: [0.6, 0] }, { type: 'window', at: [3, 5] }])
    expect(a).toEqual(b)
  })
})
