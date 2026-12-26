/**
 * Draw a floor plan, made for standing in the apartment with a phone and a tape measure: add a
 * room, type its size, drag it against the next one, tap a wall for a door or a window.
 */
import { useMemo, useRef, useState, type PointerEvent } from 'react'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { track } from '../analytics/track'
import { drawingIssues, drawnPlan, newId, openingOn, resizeRoom, suggestOpenings, type DrawnRoom, type Drawing } from './draw'
import PlanCanvas from './PlanCanvas'
import { INPUT, viewOf, type Selection, type View } from './view'
import { categoryLabel, dist, planArea, type PlanOpeningType } from './plan'
import { startPlanProject } from './start'
import { Chip, Field, Metres, PlanScreen, PrimaryButton, RoomFields } from './ui'

const FIRST: Drawing = {
  name: 'My plan',
  rooms: [{ id: 'room-1', name: 'Living room', category: 'living', x: 0, y: 0, w: 5, h: 4 }],
  openings: [],
}

/** Kept on the device until it becomes a project: a phone locking mid-survey loses nothing. */
const useDrawing = create<{ drawing: Drawing; set: (d: Drawing) => void }>()(
  persist((set) => ({ drawing: FIRST, set: (drawing) => set({ drawing }) }), { name: 'wright.plan-drawing' }),
)

const NEW_ROOMS: [name: string, category: string, w: number, h: number][] = [
  ['Bedroom', 'bedroom', 3.6, 3.6], ['Bathroom', 'bathroom', 2, 2.4], ['Kitchen', 'kitchen', 3.2, 3],
  ['Hall', 'hallway', 1.4, 4], ['Living room', 'living', 5, 4], ['Balcony', 'balcony', 3, 1.4], ['Office', 'office', 3, 3],
]

const round = (n: number) => Math.round(n * 20) / 20 // 5 cm

interface Drag { id: string; mode: 'move' | 'resize'; from: [number, number]; room: DrawnRoom; before: Drawing; view: View }

export default function DrawPlan({ onClose }: { onClose: () => void }) {
  const drawing = useDrawing((s) => s.drawing)
  const set = useDrawing((s) => s.set)
  const [selection, setSelection] = useState<Selection>(null)
  const [drag, setDrag] = useState<Drag | null>(null)
  const [busy, setBusy] = useState(false)
  const svg = useRef<SVGSVGElement>(null)

  const plan = useMemo(() => drawnPlan(drawing), [drawing])
  const issues = useMemo(() => drawingIssues(drawing), [drawing])
  // The view follows the plan, but holds still while a finger is moving something in it.
  const view = drag?.view ?? viewOf(plan)

  const room = selection?.kind === 'room' ? drawing.rooms.find((r) => r.id === selection.id) : undefined
  const wall = selection?.kind === 'wall' ? plan.walls.find((w) => w.id === selection.id) : undefined
  const opening = selection?.kind === 'opening' ? drawing.openings.find((o) => o.id === selection.id) : undefined

  const patchRoom = (id: string, p: Partial<DrawnRoom>) => set({ ...drawing, rooms: drawing.rooms.map((r) => (r.id === id ? { ...r, ...p } : r)) })

  const point = (e: PointerEvent): [number, number] | null => {
    const ctm = svg.current?.getScreenCTM()
    if (!ctm) return null
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse())
    return [p.x, -p.y]
  }

  const startDrag = (e: PointerEvent, id: string, mode: Drag['mode']) => {
    const from = point(e)
    const r = drawing.rooms.find((x) => x.id === id)
    if (!from || !r) return
    svg.current?.setPointerCapture(e.pointerId)
    setDrag({ id, mode, from, room: r, before: drawing, view })
  }

  const onMove = (e: PointerEvent) => {
    const p = drag && point(e)
    if (!drag || !p) return
    const [dx, dy] = [p[0] - drag.from[0], p[1] - drag.from[1]]
    // A tap that wobbles is still a tap.
    if (Math.hypot(dx, dy) < drag.view.w / 100) return
    const others = drag.before.rooms.filter((r) => r.id !== drag.id)
    const reach = Math.max(0.15, drag.view.w / 45)
    const pull = (v: number, lines: number[]) => {
      const best = lines.reduce((b, l) => (Math.abs(l - v) < Math.abs(b - v) ? l : b), Infinity)
      return Math.abs(best - v) < reach ? best - v : null
    }
    const xs = others.flatMap((r) => [r.x, r.x + r.w])
    const ys = others.flatMap((r) => [r.y, r.y + r.h])
    const { room: r } = drag
    if (drag.mode === 'move') {
      const [x, y] = [round(r.x + dx), round(r.y + dy)]
      const nudge = (a: number, len: number, lines: number[]) => {
        const [lo, hi] = [pull(a, lines), pull(a + len, lines)]
        return lo === null ? hi ?? 0 : hi === null || Math.abs(lo) <= Math.abs(hi) ? lo : hi
      }
      patchRoom(r.id, { x: x + nudge(x, r.w, xs), y: y + nudge(y, r.h, ys) })
    } else {
      // The handle is the south-east corner: the north-west one stays put.
      const [right, bottom] = [round(r.x + r.w + dx), round(r.y + dy)]
      const x1 = Math.max(r.x + 0.8, right + (pull(right, xs) ?? 0))
      const y0 = Math.min(r.y + r.h - 0.8, bottom + (pull(bottom, ys) ?? 0))
      set(resizeRoom(drag.before, r.id, x1 - r.x, r.y + r.h - y0))
    }
  }

  const addRoom = ([name, category, w, h]: (typeof NEW_ROOMS)[number]) => {
    const id = newId('room', drawing.rooms.map((r) => r.id))
    let label = name
    for (let n = 2; drawing.rooms.some((r) => r.name === label); n++) label = `${name} ${n}`
    const clear = (x: number, y: number) => drawing.rooms.every((r) => x >= r.x + r.w - 0.01 || x + w <= r.x + 0.01 || y >= r.y + r.h - 0.01 || y + h <= r.y + 0.01)
    // Against the selected room if there is space, else any room; wherever keeps the plan compact.
    const spotsBy = (r: DrawnRoom) => [[r.x + r.w, r.y + r.h - h], [r.x, r.y - h], [r.x - w, r.y + r.h - h], [r.x, r.y + r.h], [r.x + r.w, r.y]].filter(([sx, sy]) => clear(sx, sy))
    const spread = ([sx, sy]: number[]) => Math.max(
      Math.max(sx + w, ...drawing.rooms.map((r) => r.x + r.w)) - Math.min(sx, ...drawing.rooms.map((r) => r.x)),
      Math.max(sy + h, ...drawing.rooms.map((r) => r.y + r.h)) - Math.min(sy, ...drawing.rooms.map((r) => r.y)),
    )
    const spots = room && spotsBy(room).length ? spotsBy(room) : drawing.rooms.flatMap(spotsBy)
    const [x, y] = spots.sort((p, q) => spread(p) - spread(q))[0] ?? [Math.max(0, ...drawing.rooms.map((r) => r.x + r.w)), 0]
    set({ ...drawing, rooms: [...drawing.rooms, { id, name: label, category, x, y, w, h }] })
    setSelection({ kind: 'room', id })
  }

  const removeRoom = (id: string) => {
    set({ ...drawing, rooms: drawing.rooms.filter((r) => r.id !== id), openings: drawing.openings.filter((o) => o.roomId !== id) })
    setSelection(null)
  }

  const addOpening = (type: PlanOpeningType) => {
    const o = wall && openingOn(drawing, wall, type)
    if (!o) return
    const onWall = plan.openings.filter((p) => p.wallId === wall.id)
    // An open wall replaces whatever was on it; otherwise take the first free half.
    if (type === 'open') {
      const gone = new Set(onWall.map((p) => p.id))
      set({ ...drawing, openings: [...drawing.openings.filter((p) => !gone.has(p.id)), o] })
    } else {
      const len = dist(wall.a, wall.b)
      const free = (at: number) => onWall.every((p) => Math.abs(p.position - at) * len > (p.width + o.width) / 2 + 0.1)
      const at = [0.5, 0.25, 0.75, 0.15, 0.85].find((t) => free(t) && t * len > o.width / 2 && (1 - t) * len > o.width / 2)
      const placed = at === undefined ? null : openingOn(drawing, wall, type, at)
      if (!placed) return
      set({ ...drawing, openings: [...drawing.openings, placed] })
    }
    setSelection({ kind: 'opening', id: o.id })
  }

  const patchOpening = (id: string, p: { type?: PlanOpeningType; width?: number; offset?: number }) =>
    set({ ...drawing, openings: drawing.openings.map((o) => (o.id === id ? { ...o, ...p } : o)) })

  const build = async () => {
    if (busy) return
    setBusy(true)
    track('room_built', { rooms: drawing.rooms.length })
    await startPlanProject(plan, drawing.name.trim() || 'My plan')
    set(FIRST)
    onClose()
  }

  const blocking = issues.find((i) => i.blocking)
  const noDoor = issues.filter((i) => !i.blocking)
  const host = opening && drawing.rooms.find((r) => r.id === opening.roomId)
  const sideLength = opening && host ? (opening.side === 'n' || opening.side === 's' ? host.w : host.h) : 0

  return (
    <PlanScreen
      title="Draw a floor plan"
      onClose={onClose}
      canvas={
        <PlanCanvas
          plan={plan} view={view} selection={selection} onSelect={setSelection} svgRef={svg}
          onRoomPointerDown={(e, id) => startDrag(e, id, 'move')} onPointerMove={onMove} onPointerUp={() => setDrag(null)}
          flagged={new Set(issues.map((i) => i.roomId))}
        >
          {room && (
            <g data-testid="plan-resize" className="cursor-nwse-resize" onPointerDown={(e) => { e.stopPropagation(); startDrag(e, room.id, 'resize') }}>
              <circle cx={room.x + room.w} cy={-room.y} r={view.w / 18} fill="transparent" />
              <circle cx={room.x + room.w} cy={-room.y} r={view.w / 45} fill="var(--color-brass)" stroke="var(--color-panel)" strokeWidth={view.w / 200} />
            </g>
          )}
        </PlanCanvas>
      }
      panel={
        room ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              <Metres label="Width (m)" value={room.w} min={0.8} max={60} onCommit={(w) => set(resizeRoom(drawing, room.id, w, room.h))} />
              <Metres label="Depth (m)" value={room.h} min={0.8} max={60} onCommit={(h) => set(resizeRoom(drawing, room.id, room.w, h))} />
            </div>
            <div><RoomFields name={room.name} category={room.category} onChange={(p) => patchRoom(room.id, p)} /></div>
            <div className="flex items-center justify-between">
              <button onClick={() => setSelection(null)} className="h-10 text-[13px] text-brass">Add another room</button>
              {drawing.rooms.length > 1 && <button onClick={() => removeRoom(room.id)} className="h-10 text-[13px] text-mute hover:text-ink">Delete room</button>}
            </div>
          </div>
        ) : opening ? (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-1.5">
              <Chip active={opening.type === 'door'} onClick={() => patchOpening(opening.id, { type: 'door', width: Math.min(opening.width, 1.2) })}>Door</Chip>
              <Chip active={opening.type === 'window'} onClick={() => patchOpening(opening.id, { type: 'window' })}>Window</Chip>
              <Chip active={opening.type === 'open'} onClick={() => patchOpening(opening.id, { type: 'open' })}>Open gap</Chip>
              <Chip onClick={() => { set({ ...drawing, openings: drawing.openings.filter((o) => o.id !== opening.id) }); setSelection(null) }}>Remove</Chip>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Metres label="Width (m)" value={opening.width} min={0.4} max={sideLength} onCommit={(width) => patchOpening(opening.id, { width })} />
              <Metres label="Centre from corner (m)" value={opening.offset} min={0} max={sideLength} onCommit={(offset) => patchOpening(opening.id, { offset })} />
            </div>
          </div>
        ) : wall ? (
          <div>
            <div className="mb-2 text-[13px] font-medium">{wall.exterior ? 'Outside wall' : 'Wall between rooms'}, <span className="font-data">{dist(wall.a, wall.b).toFixed(2)} m</span></div>
            <div className="flex flex-wrap gap-1.5">
              <Chip onClick={() => addOpening('door')}>Add door</Chip>
              <Chip onClick={() => addOpening('window')}>Add window</Chip>
              {!wall.exterior && <Chip onClick={() => addOpening('open')}>Remove wall</Chip>}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div>
              <div className="mb-2 text-[13px] font-medium">Add a room</div>
              <div className="flex flex-wrap gap-1.5">
                {NEW_ROOMS.map((n) => <Chip key={n[0]} onClick={() => addRoom(n)}>{n[1] === 'hallway' ? categoryLabel('hallway') : n[0]}</Chip>)}
              </div>
            </div>
            <p className="text-[12px] leading-relaxed text-mute">Drag a room to move it, and its corner to resize it. Tap a wall to add a door or a window.</p>
            {noDoor.length > 0 && drawing.rooms.length > 1 && (
              <button onClick={() => set({ ...drawing, openings: suggestOpenings(drawing) })} className="h-10 rounded-lg border border-line px-3 text-[13px] text-ink hover:border-brass">
                Add doors and windows for me
              </button>
            )}
            <Field label="Plan name">
              <input value={drawing.name} maxLength={80} onChange={(e) => set({ ...drawing, name: e.target.value })} className={INPUT} />
            </Field>
            {(drawing.rooms.length > 1 || drawing.openings.length > 0) && (
              <button onClick={() => { if (confirm('Clear this plan and start again?')) set(FIRST) }} className="h-10 text-[13px] text-mute hover:text-ink">Start again</button>
            )}
          </div>
        )
      }
      footer={
        <>
          <div className="min-w-0 text-[12.5px] leading-snug text-ink-soft">
            {drawing.rooms.length} {drawing.rooms.length === 1 ? 'room' : 'rooms'}, <span className="font-data">{planArea(plan).toFixed(1)} m²</span>
            {(blocking || noDoor.length > 0) && (
              <span className="block text-brass">{blocking ? blocking.message : noDoor.length === 1 ? noDoor[0].message : `${noDoor.length} rooms have no door.`}</span>
            )}
          </div>
          <PrimaryButton disabled={busy || !!blocking} onClick={() => void build()}>{busy ? 'Building…' : 'Design this plan'}</PrimaryButton>
        </>
      }
    />
  )
}
