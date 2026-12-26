import { describe, expect, it } from 'vitest'
import {
  Arc, BlockRecord, CadDocument, DwgWriter, DxfWriter, Insert, Layer, Line, MLine, MLineSegment, MLineVertex, TextEntity, XYZ, ACadVersion,
  type Entity,
} from '@node-projects/acad-ts'
import { CadReadError, readCad } from './cad-read'
import { detectPlans } from './detect'
import { planArea, planToScene, polygonArea } from './plan'

/** Draws a 9 × 6 m flat the way a drafter does, in millimetres, to feed through the real reader:
 *  25 cm outside walls, 12 cm partitions, a hall door, a bedroom door in a block, one window. */
class Sheet {
  doc = new CadDocument()
  layers = new Map<string, Layer>()
  unit: number
  turn: number
  shift: number
  constructor(unit = 1, turn = 0, shift = 0) {
    this.unit = unit
    this.turn = turn
    this.shift = shift
    this.doc.header!.version = ACadVersion.AC1032
    this.doc.header!.insUnits = 4
  }
  pt(x: number, y: number): XYZ {
    const c = Math.cos(this.turn), s = Math.sin(this.turn)
    return new XYZ((x * c - y * s) * this.unit + this.shift, (x * s + y * c) * this.unit + this.shift, 0)
  }
  on<T extends Entity>(e: T, layer: string): T {
    let l = this.layers.get(layer)
    if (!l) { l = new Layer(layer); this.doc.layers!.add(l); this.layers.set(layer, l) }
    e.layer = l
    return e
  }
  line(x0: number, y0: number, x1: number, y1: number, layer: string) {
    this.doc.modelSpace!.entities.add(this.on(new Line(this.pt(x0, y0), this.pt(x1, y1)), layer))
  }
  box(x0: number, y0: number, x1: number, y1: number, layer: string) {
    this.line(x0, y0, x1, y0, layer); this.line(x1, y0, x1, y1, layer); this.line(x1, y1, x0, y1, layer); this.line(x0, y1, x0, y0, layer)
  }
  text(value: string, x: number, y: number) {
    const t = this.on(new TextEntity(value), 'A-TEXT')
    t.insertPoint = this.pt(x, y)
    t.height = 200 * this.unit
    this.doc.modelSpace!.entities.add(t)
  }
  swing(x: number, y: number, r: number, from: number) {
    this.doc.modelSpace!.entities.add(this.on(new Arc(this.pt(x, y), r * this.unit, from + this.turn, from + Math.PI / 2 + this.turn), 'A-DOOR'))
  }
  dxf(): Uint8Array {
    const chunks: string[] = []
    new DxfWriter({ write: (s: string) => { chunks.push(s) } } as never, this.doc, false).write()
    return new TextEncoder().encode(chunks.join(''))
  }
  dwg(): Uint8Array { return new Uint8Array(DwgWriter.writeToBuffer(this.doc)) }
}

function flat(sheet = new Sheet(), wall = 'A-WALL'): Sheet {
  // Outside walls, 9000 × 6000 to the outer face, with a 1500 window in the south wall and a
  // 1000 front door in the north wall.
  sheet.box(0, 0, 1500, 250, wall); sheet.box(3000, 0, 9000, 250, wall)
  sheet.box(0, 5750, 6500, 6000, wall); sheet.box(7500, 5750, 9000, 6000, wall)
  sheet.box(0, 250, 250, 5750, wall); sheet.box(8750, 250, 9000, 5750, wall)
  for (const y of [0, 125, 250]) sheet.line(1500, y, 3000, y, 'A-WINDOW')
  sheet.swing(6500, 5875, 1000, -Math.PI / 2)
  // A partition with a 900 door that starts 100 from the south wall.
  sheet.box(4940, 250, 5060, 350, wall); sheet.box(4940, 1250, 5060, 5750, wall)
  sheet.swing(5000, 350, 900, 0)
  sheet.text('MASTER BEDROOM', 2000, 3000)
  sheet.text('ريسبشن', 7000, 3000)
  sheet.text('4.70 x 5.50', 2000, 2600)
  return sheet
}

const read = (bytes: Uint8Array) => detectPlans(readCad(bytes))

function expectFlat(d: ReturnType<typeof detectPlans>) {
  expect(d.plans).toHaveLength(1)
  const [plan] = d.plans
  expect(plan.rooms.map((r) => [r.name, r.category]).sort()).toEqual([['Master bedroom', 'bedroom'], ['ريسبشن', 'living']])
  // Rooms are measured to wall centrelines: 8.75 × 5.75.
  expect(planArea(plan)).toBeCloseTo(8.75 * 5.75, 1)
  const kinds = plan.openings.map((o) => `${o.type} ${o.width.toFixed(1)}`).sort()
  expect(kinds).toEqual(['door 0.9', 'door 1.0', 'window 1.5'])
  expect(plan.openings.every((o) => !o.guessed)).toBe(true)
  return plan
}

describe('reading an AutoCAD plan', () => {
  it('reads a DWG', () => {
    const plan = expectFlat(read(flat().dwg()))
    expect(plan.walls.filter((w) => !w.exterior)).toHaveLength(1)
  })

  it('reads the same plan from a DXF', () => { expectFlat(read(flat().dxf())) })

  it('reads a plan drawn at an angle, far from the origin', () => {
    const plan = expectFlat(read(flat(new Sheet(1, 0.41, 5_000_000)).dwg()))
    for (const w of plan.walls) expect(Math.min(Math.abs(w.a[0] - w.b[0]), Math.abs(w.a[1] - w.b[1]))).toBeLessThan(0.01)
  })

  it('works out the unit when the file states the wrong one', () => {
    const d = read(flat(new Sheet(0.001)).dwg()) // drawn in metres, header still says millimetres
    expect(d.metresPerUnit).toBe(1)
    expectFlat(d)
  })

  it('finds the walls when no layer is named for them', () => {
    const d = read(flat(new Sheet(), 'Layer7').dwg())
    expect(d.wallLayers).toEqual(['Layer7'])
    expectFlat(d)
  })

  it('reads walls that are on a layer switched off', () => {
    const s = flat()
    s.layers.get('A-WALL')!.isOn = false
    expectFlat(read(s.dwg()))
  })

  it('reads walls drawn as multilines', () => {
    const s = new Sheet()
    const m = s.on(new MLine(), 'WALLS')
    const corners = [[0, 0], [6000, 0], [6000, 4000], [0, 4000]]
    m.vertices = corners.map(([x, y], i) => {
      const v = new MLineVertex()
      v.position = new XYZ(x, y, 0)
      const [nx, ny] = corners[(i + 1) % 4]
      const len = Math.hypot(nx - x, ny - y)
      v.direction = new XYZ((nx - x) / len, (ny - y) / len, 0)
      const inX = x ? -1 : 1, inY = y ? -1 : 1
      v.miter = new XYZ(inX / Math.SQRT2, inY / Math.SQRT2, 0)
      v.segments = [0, 200 * Math.SQRT2].map((d) => { const g = new MLineSegment(); g.parameters = [d]; return g })
      return v
    })
    m.flags = 3 as never // has vertices + closed
    s.doc.modelSpace!.entities.add(m)
    const { plans } = detectPlans(readCad(s.dxf()))
    expect(plans).toHaveLength(1)
    expect(polygonArea(plans[0].rooms[0].polygon)).toBeCloseTo(5.8 * 3.8, 1)
  })

  it('places blocks: a mirrored, turned door block still opens the wall it sits in', () => {
    const s = new Sheet()
    const w = 'A-WALL'
    s.box(0, 0, 8000, 200, w); s.box(0, 3800, 8000, 4000, w); s.box(0, 200, 200, 3800, w); s.box(7800, 200, 8000, 3800, w)
    s.box(3900, 200, 4100, 1500, w); s.box(3900, 2400, 4100, 3800, w)
    const block = new BlockRecord('Door_900')
    s.doc.blockRecords!.add(block)
    const leaf = new Line(new XYZ(0, 0, 0), new XYZ(0, 900, 0))
    block.entities.add(leaf)
    block.entities.add(new Arc(new XYZ(0, 0, 0), 900, 0, Math.PI / 2))
    const insert = s.on(new Insert(block), 'Openings')
    insert.insertPoint = new XYZ(4000, 1500, 0)
    insert.rotation = Math.PI / 2
    insert.yScale = -1
    s.doc.modelSpace!.entities.add(insert)
    const [plan] = read(s.dwg()).plans
    expect(plan.rooms).toHaveLength(2)
    expect(plan.openings.map((o) => o.type)).toEqual(['door'])
    expect(plan.openings[0].width).toBeCloseTo(0.9, 2)
  })

  it('offers each floor when a file holds several', () => {
    const s = flat()
    const w = 'A-WALL'
    s.box(20000, 0, 26000, 250, w); s.box(20000, 4000, 26000, 4250, w); s.box(20000, 250, 20250, 4000, w); s.box(25750, 250, 26000, 4000, w)
    const { plans } = read(s.dwg())
    expect(plans.map((p) => p.rooms.length)).toEqual([2, 1])
  })

  it('says what to do with a file it cannot read', () => {
    expect(() => readCad(new TextEncoder().encode('%PDF-1.7 a plan'))).toThrow(CadReadError)
    expect(() => readCad(new TextEncoder().encode('AC1032 and then nothing useful'))).toThrow(/Save As/)
  })
})

describe('a detected plan as a scene', () => {
  it('hangs every door and window on a wall it fits', () => {
    const [plan] = read(flat().dwg()).plans
    const scene = planToScene(plan, 'Flat')
    expect(scene.zones).toHaveLength(2)
    expect(scene.openings).toHaveLength(3)
    for (const o of scene.openings) {
      const wall = scene.walls.find((x) => x.id === o.wallId)!
      const len = Math.hypot(wall.end[0] - wall.start[0], wall.end[1] - wall.start[1])
      expect(o.position * len - o.width / 2).toBeGreaterThan(0)
      expect(o.position * len + o.width / 2).toBeLessThan(len)
    }
  })

  it('leaves an open gap out of the wall', () => {
    const [plan] = read(flat().dwg()).plans
    const door = plan.openings.find((o) => o.width === 0.9)!
    const before = planToScene(plan, 'Flat').walls.length
    const scene = planToScene({ ...plan, openings: [{ ...door, type: 'open' }] }, 'Flat')
    expect(scene.openings).toHaveLength(0)
    expect(scene.walls.length).toBe(before + 1)
  })
})
