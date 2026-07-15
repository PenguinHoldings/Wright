import { describe, it, expect } from 'vitest'
import { solveScale, snappedRects, deriveWalls, buildScene, groupParts, unionOutline, type PlanRead, type PlanRoom } from './from-plan'

// A synthetic 1000×1000 plan: two 4×3 m rooms side by side sharing a vertical wall,
// with a hallway of the pair below. Boxes are drawn slightly misaligned (±4 units)
// to exercise the snap.
const IMG = 1000

const room = (name: string, category: string, w: number, d: number, box: [number, number, number, number]): PlanRoom => ({
  name, category, stated_width_m: w, stated_depth_m: d, box_2d: box,
})

// 100 units = 1 m (so scale should solve to ~0.01 m/px on a 1000px image)
const READ: PlanRead = {
  rooms: [
    room('Bedroom', 'bedroom', 4, 3, [100, 100, 400, 500]),
    room('Living', 'living', 4, 3, [104, 496, 396, 900]), // misaligned shared edge ~500
    room('Hallway', 'hallway', 8, 1.5, [400, 100, 550, 900]),
  ],
  doors: [{ box_2d: [420, 280, 440, 320] }], // on the bedroom/hallway boundary
  windows: [{ box_2d: [90, 250, 110, 350] }], // top edge of the bedroom (exterior)
  total_area_m2: null,
}

describe('solveScale', () => {
  it('recovers the metre-per-pixel factor from stated areas', () => {
    const s = solveScale(READ.rooms, IMG, IMG)
    expect(s).toBeGreaterThan(0.0095)
    expect(s).toBeLessThan(0.0105)
  })

  it('is orientation-invariant (swapped W/D labels still solve)', () => {
    const swapped = READ.rooms.map((r) => ({ ...r, stated_width_m: r.stated_depth_m, stated_depth_m: r.stated_width_m }))
    const s = solveScale(swapped, IMG, IMG)
    expect(s).toBeGreaterThan(0.0095)
    expect(s).toBeLessThan(0.0105)
  })
})

describe('snappedRects', () => {
  it('snaps the misaligned shared edge to one coordinate', () => {
    const rects = groupParts(snappedRects(READ.rooms, IMG, IMG, solveScale(READ.rooms, IMG, IMG)))
    const bedroom = rects.find((r) => r.name === 'Bedroom')!
    const living = rects.find((r) => r.name === 'Living')!
    expect(bedroom.x1).toBe(living.x0)
  })
})

describe('L-shaped rooms (multi-part groups)', () => {
  // An L-shaped reception tiled by two same-name rects, plus a separate kitchen filling
  // the L's notch. 100 units = 1 m.
  const L_READ: PlanRead = {
    rooms: [
      room('Reception', 'living', 6, 3, [100, 100, 400, 700]),          // wide top bar
      { ...room('Reception', 'living', 0, 0, [400, 100, 700, 400]), stated_width_m: null, stated_depth_m: null }, // lower-left leg
      room('Kitchen', 'kitchen', 3, 3, [400, 400, 700, 700]),           // fills the notch
    ],
    doors: [],
    windows: [],
    total_area_m2: null,
  }

  it('merges same-name touching parts into one group', () => {
    const rects = groupParts(snappedRects(L_READ.rooms, IMG, IMG, solveScale(L_READ.rooms, IMG, IMG)))
    expect(new Set(rects.map((r) => r.group)).size).toBe(2) // Reception + Kitchen
  })

  it('keeps same-name NON-touching rooms separate', () => {
    const twoTerraces: PlanRead['rooms'] = [
      room('Terrace', 'terrace', 2, 2, [0, 0, 200, 200]),
      room('Terrace', 'terrace', 2, 2, [800, 800, 1000, 1000]),
    ]
    const rects = groupParts(snappedRects(twoTerraces, IMG, IMG, solveScale(twoTerraces, IMG, IMG)))
    expect(new Set(rects.map((r) => r.group)).size).toBe(2)
  })

  it('emits no wall between two parts of the same room', () => {
    const rects = groupParts(snappedRects(L_READ.rooms, IMG, IMG, solveScale(L_READ.rooms, IMG, IMG)))
    const runs = deriveWalls(rects)
    // the horizontal line y≈3 between the top bar and the left leg: covered by Reception
    // on both sides for x in [1,4] → must NOT be a wall there. The Reception|Kitchen
    // boundary at the same y for x in [4,7] must be a wall.
    const atY3 = runs.filter((r) => r.a[1] === r.b[1] && Math.abs(r.a[1] - 3) < 0.2)
    for (const w of atY3) {
      const [xlo, xhi] = [Math.min(w.a[0], w.b[0]), Math.max(w.a[0], w.b[0])]
      expect(xlo).toBeGreaterThanOrEqual(3.8) // nothing left of the kitchen edge
      expect(xhi).toBeGreaterThan(xlo)
    }
    expect(atY3.length).toBeGreaterThan(0)
  })

  it('gives the L room its true 6-vertex outline and one zone', () => {
    const scene = buildScene(L_READ, IMG, IMG)
    const reception = scene.zones.filter((z) => z.name === 'Reception')
    expect(reception).toHaveLength(1)
    expect(reception[0].polygon.length).toBe(6)
    // shoelace area ≈ 6×3 + 3×3 = 27 m²
    const area = Math.abs(shoelace(reception[0].polygon))
    expect(area).toBeGreaterThan(27 * 0.9)
    expect(area).toBeLessThan(27 * 1.1)
  })
})

function shoelace(poly: [number, number][]): number {
  let s = 0
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i]
    const [x2, y2] = poly[(i + 1) % poly.length]
    s += x1 * y2 - x2 * y1
  }
  return s / 2
}

describe('unionOutline', () => {
  it('returns the rect corners for a single part', () => {
    const rects = groupParts(snappedRects([room('A', 'living', 4, 3, [100, 100, 400, 500])], IMG, IMG, 0.01))
    expect(unionOutline(rects)).toHaveLength(4)
  })
})

describe('deriveWalls', () => {
  it('classifies shared edges interior and outer edges exterior', () => {
    const rects = groupParts(snappedRects(READ.rooms, IMG, IMG, solveScale(READ.rooms, IMG, IMG)))
    const runs = deriveWalls(rects)
    const interior = runs.filter((r) => !r.exterior)
    const exterior = runs.filter((r) => r.exterior)
    // bedroom|living divider + bedroom/hallway + living/hallway boundaries
    expect(interior.length).toBeGreaterThanOrEqual(2)
    expect(exterior.length).toBeGreaterThanOrEqual(4) // the outer boundary
    // the shared vertical wall carries both room names
    const divider = interior.find((r) => r.a[0] === r.b[0])
    expect(divider).toBeDefined()
    expect(divider!.rooms).toContain('Bedroom')
    expect(divider!.rooms).toContain('Living')
  })
})

describe('buildScene', () => {
  const scene = buildScene(READ, IMG, IMG, 'Test unit')

  it('produces one zone per room with ~correct areas', () => {
    expect(scene.zones).toHaveLength(3)
    const bedroom = scene.zones.find((z) => z.name === 'Bedroom')!
    const [w, d] = [
      Math.abs(bedroom.polygon[2][0] - bedroom.polygon[0][0]),
      Math.abs(bedroom.polygon[1][1] - bedroom.polygon[0][1]),
    ]
    expect(w * d).toBeGreaterThan(4 * 3 * 0.9)
    expect(w * d).toBeLessThan(4 * 3 * 1.1)
  })

  it('snaps the door to an interior wall and the window to an exterior wall', () => {
    const door = scene.openings.find((o) => o.id === 'door_0')!
    const win = scene.openings.find((o) => o.type === 'window')!
    expect(scene.walls.find((w) => w.id === door.wallId)!.exterior).toBe(false)
    expect(scene.walls.find((w) => w.id === win.wallId)!.exterior).toBe(true)
  })

  it('guarantees every non-circulation room a door (connectivity fallback)', () => {
    // Living got no VLM door — bedroom did; living is circulation-adjacent ('living' skipped).
    // Strip the VLM door: the bedroom must then receive an auto door.
    const bare = buildScene({ ...READ, doors: [] }, IMG, IMG)
    const autoDoor = bare.openings.find((o) => o.id.startsWith('door_auto_bedroom'))
    expect(autoDoor).toBeDefined()
    expect(bare.walls.find((w) => w.id === autoDoor!.wallId)!.exterior).toBe(false)
  })

  it('scene passes basic IR invariants (every opening references a real wall)', () => {
    const wallIds = new Set(scene.walls.map((w) => w.id))
    for (const o of scene.openings) expect(wallIds.has(o.wallId)).toBe(true)
  })
})
