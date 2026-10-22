'use client'

/**
 * Draw your plan (docs/archive/REWORK.md §4): rooms as rectangles — drag to move, drag the corner to resize,
 * snapping to 10 cm and to neighbouring walls; type exact dimensions; tap a wall to add a door or
 * window (or let Wright suggest them). Phone first: one-handed, big targets, plain issues.
 */
import { ROOM_TYPES, buildWalls, planArea, suggestOpenings, validateDraft, wallLength, type Opening, type PlanDraft, type Room, type RoomType } from '@wright/engine'
import { DoorOpen, Plus, Sparkles, Trash2 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import { Chip } from '@/components/ui'
import { track } from '@/lib/analytics'
import { draftFrom, useDraft } from '@/lib/draft-store'

export const ROOM_LABEL: Record<RoomType, string> = {
  reception: 'Reception', living: 'Family living', kitchen: 'Kitchen', master: 'Master bedroom', bedroom: 'Bedroom',
  bath: 'Bathroom', guest_wc: 'Guest WC', entrance: 'Entrance', corridor: 'Corridor', utility: 'Utility',
}
const DEFAULT_SIZE: Record<RoomType, [number, number]> = {
  reception: [7, 5], living: [4.5, 3.5], kitchen: [3.5, 3], master: [4.4, 3.8], bedroom: [3.4, 3.6],
  bath: [2, 2.6], guest_wc: [1.5, 2], entrance: [2, 3], corridor: [6, 1.2], utility: [2, 2],
}
const FILL: Partial<Record<RoomType, string>> = { corridor: '#f1efeb', entrance: '#f1efeb', bath: '#eef1f2', guest_wc: '#eef1f2', kitchen: '#f5f1ea' }

const SNAP = 0.1
const snap = (n: number) => Math.round(n / SNAP) * SNAP
const r2 = (n: number) => Math.round(n * 100) / 100

type Drag = { id: string; mode: 'move' | 'resize'; x0: number; y0: number; room: Room } | null

export default function PlanEditor() {
  const router = useRouter()
  const draft = useDraft((s) => s.draft)
  const setDraft = useDraft((s) => s.set)
  const register = useDraft((s) => s.register)
  const [selected, setSelected] = useState<string | null>(null)
  const [mode, setMode] = useState<'rooms' | 'openings'>('rooms')
  const [drag, setDrag] = useState<Drag>(null)
  const svg = useRef<SVGSVGElement>(null)

  const d = draft ?? draftFrom('compound-3br-165')
  const issues = useMemo(() => validateDraft(d), [d])
  const walls = useMemo(() => buildWalls({ rooms: d.rooms }), [d.rooms])
  const bounds = useMemo(() => {
    const xs = d.rooms.flatMap((r) => [r.x, r.x + r.w])
    const ys = d.rooms.flatMap((r) => [r.y, r.y + r.h])
    const pad = 0.8
    return { x0: Math.min(...xs) - pad, y0: Math.min(...ys) - pad, x1: Math.max(...xs) + pad, y1: Math.max(...ys) + pad }
  }, [d.rooms])
  const W = bounds.x1 - bounds.x0
  const H = bounds.y1 - bounds.y0
  const sel = d.rooms.find((r) => r.id === selected)

  const save = (next: PlanDraft) => setDraft(next)
  const setRooms = (rooms: Room[]) => save({ ...d, rooms })

  // SVG y grows down; plan y grows north. Flip so north is up.
  const toPlan = (e: { clientX: number; clientY: number }) => {
    const rect = svg.current!.getBoundingClientRect()
    const sx = W / rect.width
    return { x: bounds.x0 + (e.clientX - rect.left) * sx, y: bounds.y1 - (e.clientY - rect.top) * sx }
  }

  /** Snap a moving/resizing room's edges to other rooms' edges within 25 cm. */
  const snapEdges = (r: Room): Room => {
    const others = d.rooms.filter((o) => o.id !== r.id)
    const xs = others.flatMap((o) => [o.x, o.x + o.w])
    const ys = others.flatMap((o) => [o.y, o.y + o.h])
    const near = (v: number, list: number[]) => list.reduce((best, c) => (Math.abs(c - v) < Math.abs(best - v) ? c : best), Infinity)
    const out = { ...r }
    if (drag?.mode === 'move') {
      const nx = near(r.x, xs); const nx2 = near(r.x + r.w, xs)
      if (Math.abs(nx - r.x) < 0.25) out.x = nx
      else if (Math.abs(nx2 - (r.x + r.w)) < 0.25) out.x = nx2 - r.w
      const ny = near(r.y, ys); const ny2 = near(r.y + r.h, ys)
      if (Math.abs(ny - r.y) < 0.25) out.y = ny
      else if (Math.abs(ny2 - (r.y + r.h)) < 0.25) out.y = ny2 - r.h
    } else {
      const nx2 = near(r.x + r.w, xs); if (Math.abs(nx2 - (r.x + r.w)) < 0.25) out.w = nx2 - r.x
      const ny = near(r.y, ys); if (Math.abs(ny - r.y) < 0.25) { out.h = r.y + r.h - ny; out.y = ny }
    }
    return { ...out, x: r2(out.x), y: r2(out.y), w: r2(out.w), h: r2(out.h) }
  }

  const onDown = (e: RPointerEvent, id: string, m: 'move' | 'resize') => {
    if (mode !== 'rooms') return
    e.stopPropagation()
    ;(e.target as Element).setPointerCapture(e.pointerId)
    const p = toPlan(e)
    setSelected(id)
    setDrag({ id, mode: m, x0: p.x, y0: p.y, room: d.rooms.find((r) => r.id === id)! })
  }
  const onMove = (e: RPointerEvent) => {
    if (!drag) return
    const p = toPlan(e)
    const dx = snap(p.x - drag.x0)
    const dy = snap(p.y - drag.y0)
    const r = drag.room
    // Resize from the south-east corner handle: width grows east, depth grows south.
    const next = drag.mode === 'move' ? { ...r, x: r.x + dx, y: r.y + dy } : { ...r, w: Math.max(0.9, r.w + dx), y: r.y + Math.min(dy, r.h - 0.9), h: Math.max(0.9, r.h - dy) }
    setRooms(d.rooms.map((x) => (x.id === r.id ? snapEdges(next) : x)))
  }
  const onUp = () => setDrag(null)

  const addRoom = (type: RoomType) => {
    const [w, h] = DEFAULT_SIZE[type]
    const id = freeId(d.rooms.map((r) => r.id), type)
    const room: Room = { id, name: freeName(d.rooms.map((r) => r.name), ROOM_LABEL[type]), type, x: r2(bounds.x1 - 0.8), y: r2(bounds.y0 + 0.8), w, h }
    setRooms([...d.rooms, room])
    setSelected(id)
    track('draw_room_added', { type })
  }

  /** Tap a wall: interior walls toggle a door; outside walls cycle window → front door → none. */
  const tapWall = (wall: (typeof walls)[number]) => {
    const on = (o: Opening) => wall.start[1] === wall.end[1]
      ? Math.abs(o.at[1] - wall.start[1]) < 0.01 && o.at[0] > wall.start[0] && o.at[0] < wall.end[0]
      : Math.abs(o.at[0] - wall.start[0]) < 0.01 && o.at[1] > wall.start[1] && o.at[1] < wall.end[1]
    const existing = d.openings.find(on)
    const rest = d.openings.filter((o) => o !== existing)
    const len = wallLength(wall)
    const mid: [number, number] = [r2((wall.start[0] + wall.end[0]) / 2), r2((wall.start[1] + wall.end[1]) / 2)]
    const make = (type: 'door' | 'window', width: number): Opening => ({ id: freeId(d.openings.map((x) => x.id), type), type, at: mid, width: Math.min(width, r2(len - 0.2)), height: type === 'door' ? 2.2 : 1.6, sill: type === 'door' ? 0 : 0.7 })
    let next: Opening[]
    if (!wall.exterior) next = existing ? rest : [...rest, make('door', 0.9)]
    else if (!existing) next = [...rest, make('window', Math.min(2.4, len * 0.45))]
    else if (existing.type === 'window') next = [...rest, make('door', 1.0)]
    else next = rest
    if (len >= 1.0) save({ ...d, openings: next })
  }

  const design = () => {
    // The template on screen may never have been edited (so never saved): save what is shown.
    if (!draft) setDraft(d)
    const id = register()
    if (!id) return
    track('plan_drawn', { rooms: d.rooms.length, area: Math.round(planArea(d)) })
    router.push(`/start/taste?plan=${id}`)
  }

  const px = (x: number) => x - bounds.x0
  const py = (y: number) => bounds.y1 - y
  return (
    <section className="mx-auto max-w-5xl px-4 pb-40 pt-6 md:px-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 data-testid="draw-title" className="text-[24px] font-semibold tracking-[-0.02em] md:text-[32px]">Draw your apartment</h1>
          <p className="mt-1 text-[14px] text-ink-soft">Drag rooms into place, then add doors and windows. Close is fine — you can refine later.</p>
        </div>
        <p data-testid="draw-area" className="tabular text-[13px] text-mute">{Math.round(planArea(d))} m² · {d.rooms.length} rooms</p>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <div className="flex rounded-full bg-inset p-1 text-[13px]">
          {(['rooms', 'openings'] as const).map((m) => (
            <button key={m} data-testid={`draw-mode-${m}`} onClick={() => setMode(m)} className={`h-8 rounded-full px-3.5 ${mode === m ? 'bg-panel text-ink shadow-sm' : 'text-mute'}`}>
              {m === 'rooms' ? 'Rooms' : 'Doors & windows'}
            </button>
          ))}
        </div>
        {mode === 'openings' && (
          <button data-testid="draw-suggest" onClick={() => save({ ...d, openings: suggestOpenings({ rooms: d.rooms }) })} className="flex h-9 items-center gap-1.5 rounded-full bg-panel px-3.5 text-[13px] shadow-[inset_0_0_0_1px_var(--color-hairline)]">
            <Sparkles className="h-4 w-4" />Suggest for me
          </button>
        )}
        <div className="flex-1" />
        <select data-testid="draw-template" defaultValue="" onChange={(e) => { if (e.target.value) { save(e.target.value === 'blank' ? blank() : draftFrom(e.target.value)); setSelected(null) } }} className="h-9 rounded-full bg-panel px-3 text-[13px] shadow-[inset_0_0_0_1px_var(--color-hairline)]">
          <option value="">Start from…</option>
          <option value="compound-3br-165">3-bedroom layout</option>
          <option value="compound-2br-126">2-bedroom layout</option>
          <option value="blank">A blank page</option>
        </select>
      </div>

      <div className="mt-3 overflow-hidden rounded-3xl bg-panel shadow-[inset_0_0_0_1px_var(--color-hairline)]">
        <svg
          ref={svg}
          data-testid="draw-canvas"
          viewBox={`0 0 ${W} ${H}`}
          className="block w-full touch-none select-none"
          style={{ aspectRatio: `${W} / ${H}`, maxHeight: '62dvh' }}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          onPointerDown={() => setSelected(null)}
        >
          <defs>
            <pattern id="grid" width="1" height="1" patternUnits="userSpaceOnUse"><path d="M 1 0 L 0 0 0 1" fill="none" stroke="var(--color-hairline)" strokeWidth="0.02" /></pattern>
          </defs>
          <rect x={0} y={0} width={W} height={H} fill="url(#grid)" />
          {d.rooms.map((r) => {
            const on = r.id === selected
            const bad = issues.some((i) => i.room === r.id)
            return (
              <g key={r.id} data-testid={`draw-room-${r.id}`} onPointerDown={(e) => onDown(e, r.id, 'move')} className={mode === 'rooms' ? 'cursor-move' : ''}>
                <rect x={px(r.x)} y={py(r.y + r.h)} width={r.w} height={r.h} fill={FILL[r.type] ?? '#fbfaf8'} stroke={bad ? '#b8653f' : on ? 'var(--color-ink)' : 'var(--color-line)'} strokeWidth={on ? 0.07 : 0.04} />
                <text x={px(r.x + r.w / 2)} y={py(r.y + r.h / 2) - 0.1} textAnchor="middle" fontSize={Math.min(0.42, r.w / 7)} fill="var(--color-ink)" className="pointer-events-none">{r.name}</text>
                <text x={px(r.x + r.w / 2)} y={py(r.y + r.h / 2) + 0.4} textAnchor="middle" fontSize={Math.min(0.32, r.w / 9)} fill="var(--color-mute)" className="tabular pointer-events-none">{r.w.toFixed(1)} × {r.h.toFixed(1)}</text>
                {on && mode === 'rooms' && (
                  <circle data-testid={`draw-resize-${r.id}`} cx={px(r.x + r.w)} cy={py(r.y)} r={0.32} fill="var(--color-ink)" onPointerDown={(e) => onDown(e, r.id, 'resize')} className="cursor-nwse-resize" />
                )}
              </g>
            )
          })}
          {walls.map((w) => (
            <line key={w.id} data-testid={`draw-wall-${w.id}`} x1={px(w.start[0])} y1={py(w.start[1])} x2={px(w.end[0])} y2={py(w.end[1])}
              stroke="var(--color-ink)" strokeWidth={w.exterior ? 0.2 : 0.1} strokeLinecap="square"
              onPointerDown={(e) => { if (mode === 'openings') { e.stopPropagation(); tapWall(w) } }}
              className={mode === 'openings' ? 'cursor-pointer' : 'pointer-events-none'} />
          ))}
          {d.openings.map((o) => {
            const horizontal = walls.some((w) => w.start[1] === w.end[1] && Math.abs(o.at[1] - w.start[1]) < 0.01 && o.at[0] > w.start[0] - 0.01 && o.at[0] < w.end[0] + 0.01)
            const [x, y] = [px(o.at[0]), py(o.at[1])]
            const h = o.width / 2
            return (
              <line key={o.id} x1={horizontal ? x - h : x} y1={horizontal ? y : y - h} x2={horizontal ? x + h : x} y2={horizontal ? y : y + h}
                stroke={o.type === 'door' ? '#fbfaf8' : '#9fc3d6'} strokeWidth={0.24} className="pointer-events-none" />
            )
          })}
        </svg>
      </div>

      {mode === 'rooms' && (
        <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto pb-1">
          <span className="flex h-9 flex-none items-center gap-1 pl-1 text-[12.5px] text-mute"><Plus className="h-4 w-4" />Add</span>
          {ROOM_TYPES.map((t) => <Chip key={t} testId={`draw-add-${t}`} onClick={() => addRoom(t)}>{ROOM_LABEL[t]}</Chip>)}
        </div>
      )}
      {mode === 'openings' && <p className="mt-3 flex items-center gap-2 text-[12.5px] text-mute"><DoorOpen className="h-4 w-4" />Tap a wall: inside walls get a door; outside walls cycle window → front door → none.</p>}

      {sel && mode === 'rooms' && (
        <div data-testid="draw-room-sheet" className="mt-4 rounded-3xl bg-panel p-4 shadow-[inset_0_0_0_1px_var(--color-hairline)]">
          <div className="flex items-center gap-2">
            <input data-testid="draw-room-name" value={sel.name} onChange={(e) => setRooms(d.rooms.map((r) => (r.id === sel.id ? { ...r, name: e.target.value.slice(0, 40) } : r)))} className="h-10 min-w-0 flex-1 rounded-xl bg-inset px-3 text-[15px] font-medium" />
            <button data-testid="draw-room-delete" aria-label="Delete room" onClick={() => { setRooms(d.rooms.filter((r) => r.id !== sel.id)); setSelected(null) }} className="grid h-10 w-10 place-items-center rounded-xl bg-inset text-mute hover:text-ink"><Trash2 className="h-4 w-4" /></button>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {([['w', 'Width (m)'], ['h', 'Depth (m)']] as const).map(([k, label]) => (
              <label key={k} className="block">
                <span className="text-[12px] text-mute">{label}</span>
                <input data-testid={`draw-room-${k}`} type="number" inputMode="decimal" step={0.05} min={0.9} max={20} value={sel[k]}
                  onChange={(e) => { const v = Number(e.target.value); if (v >= 0.9 && v <= 20) setRooms(d.rooms.map((r) => (r.id === sel.id ? { ...r, [k]: r2(v) } : r))) }}
                  className="tabular mt-1 h-10 w-full rounded-xl bg-inset px-3 text-[15px]" />
              </label>
            ))}
          </div>
          <div className="no-scrollbar mt-3 flex gap-1.5 overflow-x-auto">
            {ROOM_TYPES.map((t) => <Chip key={t} active={sel.type === t} onClick={() => setRooms(d.rooms.map((r) => (r.id === sel.id ? { ...r, type: t } : r)))}>{ROOM_LABEL[t]}</Chip>)}
          </div>
        </div>
      )}

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-hairline bg-ground/95 px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 backdrop-blur">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-3">
          <div data-testid="draw-issues" className="min-w-0 flex-1 text-[12.5px] leading-5">
            {issues.length ? <span className="text-[#b8653f]">{issues[0]!.message}{issues.length > 1 ? ` (+${issues.length - 1} more)` : ''}</span> : <span className="text-ink-soft">Looks good — every room has a door.</span>}
          </div>
          <button data-testid="draw-design" disabled={issues.length > 0} onClick={design} className="h-11 flex-none rounded-full bg-ink px-6 text-[14px] font-medium text-panel disabled:opacity-40">Design this plan</button>
        </div>
      </div>
    </section>
  )
}

/** The first unused name (Bedroom, Bedroom 2, …) so no two rooms read the same. */
function freeName(taken: string[], label: string): string {
  if (!taken.includes(label)) return label
  for (let i = 2; ; i++) if (!taken.includes(`${label} ${i}`)) return `${label} ${i}`
}

/** The first unused id with this stem (reception, reception-2, …): stable and readable. */
function freeId(taken: string[], stem: string): string {
  if (!taken.includes(stem)) return stem
  for (let i = 2; ; i++) if (!taken.includes(`${stem}-${i}`)) return `${stem}-${i}`
}

function blank(): PlanDraft {
  const rooms: Room[] = [
    { id: 'reception', name: 'Reception', type: 'reception', x: 0, y: 0, w: 7, h: 5 },
    { id: 'entrance', name: 'Entrance', type: 'entrance', x: 7, y: 0, w: 2, h: 5 },
  ]
  return { name: 'My apartment', wallHeight: 2.9, rooms, openings: suggestOpenings({ rooms }) }
}
