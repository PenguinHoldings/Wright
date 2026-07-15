/**
 * ImportReview — the trace editor of floor-plan import. The user draws rooms directly
 * on the plan: drag on empty plan = trace a new room, drag a box = move, corner handles
 * = resize, same name on two boxes = one L-shaped room. The background VLM read only
 * prefills; the human is the source of truth. "Build the unit" compiles the traced
 * rooms into a fresh Scene and opens the session.
 */
import { useMemo, useRef, useState } from 'react'
import { useImport } from './import-store'
import { buildScene, solveScale, type PlanRoom } from '../scene/from-plan'
import { useScene } from '../scene/store'
import { useEditMemory } from '../scene/edit-memory'
import { useUndoStack } from '../scene/undo-stack'
import { useRenders } from '../workspace/renders'
import { useView } from '../app-view'

const CATEGORIES = ['living', 'kitchen', 'bedroom', 'bathroom', 'hallway', 'terrace', 'utility']
const MIN_BOX = 14  // viewBox units — don't let a room collapse
const DRAW_MIN = 12 // smaller than this = it was a click (deselect), not a trace

type DragMode = 'move' | 'nw' | 'ne' | 'sw' | 'se'
interface Drag { index: number; mode: DragMode; startX: number; startY: number; box: [number, number, number, number] }

export default function ImportReview() {
  const { status, preview, imgW, imgH, read, reading, patchRoom, removeRoom, addRoom, cancel } = useImport()
  const setView = useView((s) => s.setView)
  const [unitName, setUnitName] = useState('Imported unit')
  const [selected, setSelected] = useState<number | null>(null)
  /** In-flight trace: [startX, startY, curX, curY] in viewBox units. */
  const [draw, setDraw] = useState<[number, number, number, number] | null>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const dragRef = useRef<Drag | null>(null)

  const scale = useMemo(() => solveScale(read.rooms, imgW, imgH), [read, imgW, imgH])
  const hasDims = read.rooms.some((r) => r.stated_width_m && r.stated_depth_m)
  const roomM2 = (r: PlanRoom) => {
    const w = ((r.box_2d[3] - r.box_2d[1]) / 1000) * imgW * scale
    const d = ((r.box_2d[2] - r.box_2d[0]) / 1000) * imgH * scale
    return w * d
  }
  const totalM2 = useMemo(() => read.rooms.reduce((s, r) => s + roomM2(r), 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [read, imgW, imgH, scale])

  if (status !== 'review' || !preview) return null

  const build = () => {
    const scene = buildScene(read, imgW, imgH, unitName.trim() || 'Imported unit')
    useScene.getState().setScene(scene)
    useEditMemory.getState().clear()
    useUndoStack.getState().clear()
    useRenders.getState().clear()
    try { localStorage.removeItem('wright.chat.v1') } catch { /* ignore */ }
    cancel()
    setView('workspace')
    // ChatPanel rehydrates its history from the (now empty) key on remount.
    location.reload()
  }

  /** Pointer px → viewBox units (the SVG is stretched over the image, per-axis). */
  const toVb = (e: React.PointerEvent) => {
    const rect = svgRef.current!.getBoundingClientRect()
    return {
      x: Math.max(0, Math.min(1000, ((e.clientX - rect.left) / rect.width) * 1000)),
      y: Math.max(0, Math.min(1000, ((e.clientY - rect.top) / rect.height) * 1000)),
    }
  }

  const startDrag = (e: React.PointerEvent, index: number, mode: DragMode) => {
    e.stopPropagation()
    e.preventDefault()
    setSelected(index)
    const p = toVb(e)
    dragRef.current = { index, mode, startX: p.x, startY: p.y, box: [...read.rooms[index].box_2d] as Drag['box'] }
    ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
  }

  const onDragMove = (e: React.PointerEvent) => {
    const d = dragRef.current
    if (!d) return
    const p = toVb(e)
    const dx = p.x - d.startX
    const dy = p.y - d.startY
    let [y0, x0, y1, x1] = d.box
    if (d.mode === 'move') {
      const w = x1 - x0
      const h = y1 - y0
      x0 = Math.max(0, Math.min(1000 - w, x0 + dx))
      y0 = Math.max(0, Math.min(1000 - h, y0 + dy))
      x1 = x0 + w
      y1 = y0 + h
    } else {
      if (d.mode === 'nw' || d.mode === 'sw') x0 = Math.max(0, Math.min(x1 - MIN_BOX, x0 + dx))
      if (d.mode === 'ne' || d.mode === 'se') x1 = Math.min(1000, Math.max(x0 + MIN_BOX, x1 + dx))
      if (d.mode === 'nw' || d.mode === 'ne') y0 = Math.max(0, Math.min(y1 - MIN_BOX, y0 + dy))
      if (d.mode === 'sw' || d.mode === 'se') y1 = Math.min(1000, Math.max(y0 + MIN_BOX, y1 + dy))
    }
    patchRoom(d.index, { box_2d: [y0, x0, y1, x1] })
  }

  const endDrag = () => { dragRef.current = null }

  // Tracing a NEW room: drag on empty plan.
  const onCanvasDown = (e: React.PointerEvent) => {
    const p = toVb(e)
    setDraw([p.x, p.y, p.x, p.y])
    ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
  }
  const onCanvasMove = (e: React.PointerEvent) => {
    if (dragRef.current) { onDragMove(e); return }
    if (!draw) return
    const p = toVb(e)
    setDraw([draw[0], draw[1], p.x, p.y])
  }
  const onCanvasUp = () => {
    if (dragRef.current) { endDrag(); return }
    if (!draw) return
    const [sx, sy, cx, cy] = draw
    setDraw(null)
    const w = Math.abs(cx - sx)
    const h = Math.abs(cy - sy)
    if (w < DRAW_MIN || h < DRAW_MIN) { setSelected(null); return } // click = deselect
    addRoom([Math.min(sy, cy), Math.min(sx, cx), Math.max(sy, cy), Math.max(sx, cx)])
    setSelected(read.rooms.length) // the row just appended
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-ground">
      <header className="flex items-center justify-between border-b border-hairline bg-panel px-6 py-3">
        <div className="flex items-baseline gap-3">
          <span className="text-[15px] font-semibold tracking-tight text-ink">Trace the floor plan</span>
          <span className="font-data text-[12px] text-mute">{read.rooms.length} rooms · {totalM2.toFixed(0)} m²</span>
          {reading && <span className="text-[12px] text-mute">reading the plan for you…</span>}
        </div>
        <button onClick={cancel} className="rounded-md px-2.5 py-1 text-[12.5px] text-ink-soft transition-colors hover:bg-inset hover:text-ink">
          Cancel
        </button>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* The plan — trace rooms directly on it */}
        <div className="flex min-w-0 flex-1 flex-col overflow-auto p-6">
          <p className="mb-3 text-center text-[12px] text-mute">
            Drag on the plan to trace a room · drag a box to move it, corners to resize · give two boxes the same name to make an L-shape
          </p>
          <div className="grid flex-1 place-items-center">
            <div className="relative">
              <img src={preview} alt="floor plan" className="max-h-[72vh] w-auto select-none rounded-xl border border-hairline bg-white" draggable={false} />
              <svg
                ref={svgRef}
                className="absolute inset-0 h-full w-full touch-none"
                viewBox="0 0 1000 1000"
                preserveAspectRatio="none"
                style={{ cursor: 'crosshair' }}
                onPointerDown={onCanvasDown}
                onPointerMove={onCanvasMove}
                onPointerUp={onCanvasUp}
              >
                {read.rooms.map((r, i) => {
                  const [y0, x0, y1, x1] = r.box_2d
                  const active = selected === i
                  return (
                    <g key={i}>
                      <rect
                        x={x0} y={y0} width={x1 - x0} height={y1 - y0}
                        fill={active ? 'rgba(140,111,74,0.16)' : 'rgba(140,111,74,0.07)'}
                        stroke={active ? '#74593A' : '#8C6F4A'}
                        strokeWidth={active ? 3.5 : 2}
                        vectorEffect="non-scaling-stroke"
                        style={{ cursor: 'move' }}
                        onPointerDown={(e) => startDrag(e, i, 'move')}
                        onPointerMove={onDragMove}
                        onPointerUp={endDrag}
                      />
                      <text
                        x={(x0 + x1) / 2} y={(y0 + y1) / 2}
                        textAnchor="middle" fill="#74593A" fontSize="26" fontWeight="600"
                        style={{ pointerEvents: 'none', userSelect: 'none' }}
                      >
                        {i + 1}
                      </text>
                      {active && (
                        [['nw', x0, y0], ['ne', x1, y0], ['sw', x0, y1], ['se', x1, y1]] as const
                      ).map(([mode, hx, hy]) => (
                        <circle
                          key={mode}
                          cx={hx} cy={hy} r={9}
                          fill="#FFFFFF" stroke="#74593A" strokeWidth={2.5}
                          vectorEffect="non-scaling-stroke"
                          style={{ cursor: `${mode}-resize` }}
                          onPointerDown={(e) => startDrag(e, i, mode)}
                          onPointerMove={onDragMove}
                          onPointerUp={endDrag}
                        />
                      ))}
                    </g>
                  )
                })}
                {draw && Math.abs(draw[2] - draw[0]) >= DRAW_MIN && Math.abs(draw[3] - draw[1]) >= DRAW_MIN && (
                  <rect
                    x={Math.min(draw[0], draw[2])} y={Math.min(draw[1], draw[3])}
                    width={Math.abs(draw[2] - draw[0])} height={Math.abs(draw[3] - draw[1])}
                    fill="rgba(140,111,74,0.10)" stroke="#74593A" strokeWidth={2.5} strokeDasharray="6 4"
                    vectorEffect="non-scaling-stroke"
                  />
                )}
              </svg>
            </div>
          </div>
        </div>

        {/* The room ledger */}
        <aside className="flex w-[420px] shrink-0 flex-col border-l border-hairline bg-panel">
          <div className="border-b border-hairline px-5 py-4">
            <label className="text-[11.5px] text-mute">Unit name</label>
            <input
              value={unitName}
              onChange={(e) => setUnitName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-hairline bg-panel px-3 py-1.5 text-[13.5px] text-ink outline-none transition-colors focus:border-line"
            />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
            {read.rooms.length === 0 && (
              <p className="px-2 py-8 text-center text-[12.5px] leading-relaxed text-mute">
                Trace your first room: drag a box over it on the plan, then name it here.
              </p>
            )}
            {read.rooms.map((r, i) => (
              <div
                key={i}
                onClick={() => setSelected(i)}
                className={`group mb-1.5 cursor-pointer rounded-lg border px-3 py-2.5 transition-colors ${
                  selected === i ? 'border-brass bg-gold-wash' : 'border-hairline hover:border-line'
                }`}
              >
                <div className="flex items-center gap-2">
                  <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-gold-wash font-data text-[10.5px] text-brass-deep">{i + 1}</span>
                  <input
                    value={r.name}
                    onChange={(e) => patchRoom(i, { name: e.target.value })}
                    onClick={(e) => e.stopPropagation()}
                    className="min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none"
                  />
                  <button
                    onClick={(e) => { e.stopPropagation(); removeRoom(i); setSelected(null) }}
                    aria-label={`Remove ${r.name}`}
                    title="Remove"
                    className="text-mute opacity-0 transition-opacity hover:text-ink group-hover:opacity-100"
                  >✕</button>
                </div>
                <div className="mt-1.5 flex items-center justify-between gap-2 pl-7">
                  <select
                    value={r.category}
                    onChange={(e) => patchRoom(i, { category: e.target.value })}
                    onClick={(e) => e.stopPropagation()}
                    className="cursor-pointer bg-transparent text-[11.5px] capitalize text-ink-soft outline-none"
                  >
                    {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                  <span className="flex items-center gap-1 font-data text-[11.5px] text-mute">
                    <input
                      type="number" step="0.05" min="0.4"
                      value={r.stated_width_m ?? ''}
                      placeholder="w"
                      onChange={(e) => patchRoom(i, { stated_width_m: e.target.value ? Number(e.target.value) : null })}
                      onClick={(e) => e.stopPropagation()}
                      className="w-[52px] rounded border border-hairline bg-panel px-1 py-0.5 text-right text-ink outline-none focus:border-line"
                    />
                    ×
                    <input
                      type="number" step="0.05" min="0.4"
                      value={r.stated_depth_m ?? ''}
                      placeholder="d"
                      onChange={(e) => patchRoom(i, { stated_depth_m: e.target.value ? Number(e.target.value) : null })}
                      onClick={(e) => e.stopPropagation()}
                      className="w-[52px] rounded border border-hairline bg-panel px-1 py-0.5 text-right text-ink outline-none focus:border-line"
                    />
                    m
                  </span>
                </div>
              </div>
            ))}
          </div>
          <footer className="border-t border-hairline px-5 py-4">
            <div className="mb-3 flex items-baseline justify-between">
              <span className="text-[12.5px] text-ink-soft">Measured total</span>
              <span className="font-data text-[15px] font-medium text-ink">{hasDims ? `${totalM2.toFixed(1)} m²` : '—'}</span>
            </div>
            {!hasDims && read.rooms.length > 0 && (
              <p className="mb-3 rounded-lg bg-gold-wash px-3 py-2 text-[11.5px] leading-relaxed text-brass-deep">
                Type the printed W × D for at least one room so the unit is measured to scale.
              </p>
            )}
            <button
              onClick={build}
              disabled={read.rooms.length === 0 || !hasDims}
              className="w-full rounded-lg bg-brass py-2.5 text-[13.5px] font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-40"
            >
              Build the unit
            </button>
            <p className="mt-2 text-[11px] leading-relaxed text-mute">
              Box edges become walls — line them up with the plan's walls. Same-name boxes merge into one room.
            </p>
          </footer>
        </aside>
      </div>
    </div>
  )
}
