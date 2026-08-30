/**
 * Layout builder (Stage D) — draw your floor plan. Rooms are rectangles on a metric grid you
 * drag to move and drag by the corner to resize; buildScene turns their real positions into
 * walls, shared-wall doors and windows. The honest replacement for the faked plan import.
 */
import { useRef, useState } from 'react'
import { buildScene, type RoomRect } from './build-rooms'
import { useProjects } from '../projects/store'
import { useView } from '../app-view'
import { track } from '../analytics/track'

const PLAN_W = 14 // metres of plan width
const PLAN_H = 10 // metres of plan height
const MIN = 1
const CATEGORIES = ['living', 'bedroom', 'kitchen', 'bathroom', 'hallway', 'office', 'garden']

const snap = (v: number) => Math.round(v * 2) / 2
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

type Drag =
  | { mode: 'move'; id: number; dx: number; dy: number }
  | { mode: 'resize'; id: number }
  | null

export default function RoomBuilder({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('My space')
  const [rooms, setRooms] = useState<RoomRect[]>([
    { name: 'Living room', category: 'living', x: 1, y: 1, w: 5, h: 4 },
  ])
  const [sel, setSel] = useState(0)
  const [busy, setBusy] = useState(false)
  const svgRef = useRef<SVGSVGElement>(null)
  const drag = useRef<Drag>(null)

  const patch = (i: number, p: Partial<RoomRect>) =>
    setRooms((rs) => rs.map((r, idx) => (idx === i ? { ...r, ...p } : r)))

  const addRoom = () => {
    const n = rooms.length
    const room: RoomRect = {
      name: `Room ${n + 1}`,
      category: 'bedroom',
      x: clamp(1 + n * 0.5, 0, PLAN_W - 3),
      y: clamp(1 + n * 0.5, 0, PLAN_H - 3),
      w: 3,
      h: 3,
    }
    setRooms((rs) => [...rs, room])
    setSel(n)
  }

  const removeRoom = (i: number) => {
    setRooms((rs) => rs.filter((_, idx) => idx !== i))
    setSel((s) => (s >= i ? Math.max(0, s - 1) : s))
  }

  const toMetres = (e: React.PointerEvent): { x: number; y: number } | null => {
    const svg = svgRef.current
    const ctm = svg?.getScreenCTM()
    if (!svg || !ctm) return null
    const pt = svg.createSVGPoint()
    pt.x = e.clientX
    pt.y = e.clientY
    const m = pt.matrixTransform(ctm.inverse())
    return { x: m.x, y: m.y }
  }

  const onMove = (e: React.PointerEvent) => {
    // Snapshot the drag BEFORE the state updater closes over it. The updater does not run
    // synchronously, so `drag.current` could be nulled by endDrag (a pointerup arriving between
    // this handler and the render, or StrictMode replaying the updater) before the closure read
    // it — which threw `can't access property "id", drag.current is null` and took down the
    // whole plan builder mid-drag. The guard above cannot help: it tests a different moment.
    const d = drag.current
    if (!d) return
    const p = toMetres(e)
    if (!p) return
    const { x, y } = p
    setRooms((rs) =>
      rs.map((r, idx) => {
        if (idx !== d.id) return r
        if (d.mode === 'move') {
          const nx = clamp(snap(x - d.dx), 0, PLAN_W - r.w)
          const ny = clamp(snap(y - d.dy), 0, PLAN_H - r.h)
          return { ...r, x: nx, y: ny }
        }
        const nw = clamp(snap(x - r.x), MIN, PLAN_W - r.x)
        const nh = clamp(snap(y - r.y), MIN, PLAN_H - r.y)
        return { ...r, w: nw, h: nh }
      }),
    )
  }

  const startMove = (e: React.PointerEvent, i: number) => {
    e.stopPropagation()
    setSel(i)
    const p = toMetres(e)
    drag.current = { mode: 'move', id: i, dx: p ? p.x - rooms[i].x : 0, dy: p ? p.y - rooms[i].y : 0 }
    ;(e.target as Element).setPointerCapture?.(e.pointerId)
  }
  const startResize = (e: React.PointerEvent, i: number) => {
    e.stopPropagation()
    setSel(i)
    drag.current = { mode: 'resize', id: i }
    ;(e.target as Element).setPointerCapture?.(e.pointerId)
  }
  const endDrag = () => { drag.current = null }

  const build = async () => {
    if (rooms.length === 0 || busy) return
    setBusy(true)
    track('room_built', { rooms: rooms.length })
    await useProjects.getState().startProject(buildScene(rooms, name), name)
    setBusy(false)
    useView.getState().setView('workspace')
    onClose()
  }

  const cur = rooms[sel]

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink/30 p-4" onClick={onClose}>
      <div
        className="flex w-full max-w-[860px] flex-col rounded-2xl border border-hairline bg-panel p-5 shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-1 flex items-center justify-between">
          <div className="text-[18px] font-semibold tracking-tight">Draw your layout</div>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-[220px] rounded-lg border border-hairline bg-panel px-2.5 py-1.5 text-[13px] text-ink outline-none focus:border-brass"
          />
        </div>
        <div className="mb-3 text-[12.5px] text-mute">Drag a room to move it, drag its corner to resize. Rooms that touch get a connecting door.</div>

        <div className="flex flex-col gap-3 sm:flex-row">
          {/* The plan canvas */}
          <div className="flex-1 overflow-hidden rounded-xl border border-hairline bg-inset">
            <svg
              ref={svgRef}
              viewBox={`-0.3 -0.3 ${PLAN_W + 0.6} ${PLAN_H + 0.6}`}
              className="block w-full touch-none select-none"
              style={{ aspectRatio: `${PLAN_W} / ${PLAN_H}` }}
              onPointerMove={onMove}
              onPointerUp={endDrag}
              onPointerLeave={endDrag}
              onPointerDown={() => { /* background: keep selection */ }}
            >
              {/* grid */}
              {Array.from({ length: PLAN_W + 1 }, (_, i) => (
                <line key={'v' + i} x1={i} y1={0} x2={i} y2={PLAN_H} stroke="var(--color-line)" strokeWidth={0.02} opacity={0.5} />
              ))}
              {Array.from({ length: PLAN_H + 1 }, (_, i) => (
                <line key={'h' + i} x1={0} y1={i} x2={PLAN_W} y2={i} stroke="var(--color-line)" strokeWidth={0.02} opacity={0.5} />
              ))}

              {rooms.map((r, i) => (
                <g key={i}>
                  <rect
                    x={r.x} y={r.y} width={r.w} height={r.h} rx={0.1}
                    fill={i === sel ? 'var(--color-gold-wash)' : 'var(--color-panel)'}
                    stroke={i === sel ? 'var(--color-brass)' : 'var(--color-line)'}
                    strokeWidth={i === sel ? 0.08 : 0.05}
                    style={{ cursor: 'move' }}
                    onPointerDown={(e) => startMove(e, i)}
                  />
                  <text x={r.x + r.w / 2} y={r.y + r.h / 2 - 0.15} textAnchor="middle" fontSize={0.42} fill="var(--color-ink)" style={{ pointerEvents: 'none', fontWeight: 600 }}>
                    {r.name}
                  </text>
                  <text x={r.x + r.w / 2} y={r.y + r.h / 2 + 0.5} textAnchor="middle" fontSize={0.34} fill="var(--color-mute)" style={{ pointerEvents: 'none', fontFamily: 'var(--font-data, monospace)' }}>
                    {r.w}×{r.h} m
                  </text>
                  {/* resize handle at the far corner */}
                  <rect
                    x={r.x + r.w - 0.28} y={r.y + r.h - 0.28} width={0.56} height={0.56} rx={0.08}
                    fill="var(--color-brass)" stroke="var(--color-panel)" strokeWidth={0.04}
                    style={{ cursor: 'nwse-resize' }}
                    onPointerDown={(e) => startResize(e, i)}
                  />
                </g>
              ))}
            </svg>
          </div>

          {/* Side panel: rooms + selected room's props */}
          <div className="w-full shrink-0 sm:w-[220px]">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[11px] font-medium uppercase tracking-wide text-mute">Rooms</span>
              <button onClick={addRoom} className="text-[12px] text-brass hover:underline">+ Add</button>
            </div>
            <div className="mb-4 flex max-h-[120px] flex-col gap-1 overflow-y-auto">
              {rooms.map((r, i) => (
                <button
                  key={i}
                  onClick={() => setSel(i)}
                  className={`flex items-center justify-between rounded-md px-2.5 py-1.5 text-left text-[12.5px] transition-colors ${i === sel ? 'bg-gold-wash text-ink' : 'text-ink-soft hover:bg-inset'}`}
                >
                  <span className="truncate">{r.name}</span>
                  <span className="font-data text-[10.5px] text-mute">{r.w}×{r.h}</span>
                </button>
              ))}
            </div>

            {cur && (
              <div className="rounded-lg border border-hairline p-3">
                <label className="mb-1 block text-[10px] uppercase tracking-wide text-mute">Name</label>
                <input value={cur.name} onChange={(e) => patch(sel, { name: e.target.value })} className="mb-2 w-full rounded-md border border-hairline bg-panel px-2 py-1 text-[12.5px] outline-none focus:border-brass" />
                <label className="mb-1 block text-[10px] uppercase tracking-wide text-mute">Type</label>
                <select value={cur.category} onChange={(e) => patch(sel, { category: e.target.value })} className="mb-2 w-full rounded-md border border-hairline bg-panel px-2 py-1 text-[12.5px] text-ink-soft outline-none">
                  {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                {rooms.length > 1 && (
                  <button onClick={() => removeRoom(sel)} className="text-[11.5px] text-mute hover:text-ink">Delete room</button>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="mt-4 flex items-center justify-end gap-2">
          <button onClick={onClose} className="rounded-lg px-3 py-2 text-[13px] text-ink-soft hover:bg-inset">Cancel</button>
          <button
            onClick={() => void build()}
            disabled={busy || rooms.length === 0}
            className="rounded-lg bg-brass px-4 py-2 text-[13.5px] font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {busy ? 'Building…' : 'Build space'}
          </button>
        </div>
      </div>
    </div>
  )
}
