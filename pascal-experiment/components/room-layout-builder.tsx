'use client'

import { useMemo, useRef, useState } from 'react'
import { useScene } from '@pascal-app/core'
import { AlertCircle, Check, Grip, Plus, Ruler, Trash2, X } from 'lucide-react'
import { buildMeasuredRoomScene, reconcileMeasuredRoomScene, roomsFromScene, validateRoomLayout, type ReconcileIssue, type RoomRect } from '@/lib/room-layout'
import { wrightToPascal } from '@/lib/wright-pascal'
import { registerWrightGraphMaterials } from '@/lib/wright-material-library'
import type { WrightAsset, WrightScene } from '@/lib/wright-types'

const PLAN_WIDTH = 14
const PLAN_DEPTH = 10
const MINIMUM_ROOM = 1.5
const CATEGORIES = ['living', 'bedroom', 'kitchen', 'bathroom', 'hallway', 'office', 'dining', 'garden']
const ROOM_SLOTS: RoomRect[] = [
  { name: 'Living room', category: 'living', x: 1, y: 1, width: 5, depth: 4 },
  { name: 'Bedroom', category: 'bedroom', x: 6, y: 1, width: 3, depth: 4 },
  { name: 'Bedroom 2', category: 'bedroom', x: 9, y: 1, width: 3, depth: 4 },
  { name: 'Kitchen', category: 'kitchen', x: 1, y: 5, width: 4, depth: 3 },
  { name: 'Bathroom', category: 'bathroom', x: 5, y: 5, width: 2.5, depth: 3 },
  { name: 'Hallway', category: 'hallway', x: 7.5, y: 5, width: 4.5, depth: 2 },
  { name: 'Office', category: 'office', x: 7.5, y: 7, width: 3, depth: 3 },
  { name: 'Bedroom 3', category: 'bedroom', x: 10.5, y: 7, width: 1.5, depth: 3 },
]

type Drag = { mode: 'move'; index: number; dx: number; dy: number } | { mode: 'resize'; index: number } | null
const snap = (value: number) => Math.round(value * 2) / 2
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value))
const title = (value: string) => value.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())

export function RoomLayoutBuilder({ scene, assets, onClose }: { scene: WrightScene; assets: WrightAsset[]; onClose: () => void }) {
  const existing = useMemo(() => roomsFromScene(scene), [scene])
  const editing = scene.zones.length > 0
  const [rooms, setRooms] = useState<RoomRect[]>(() => editing && existing.rooms.length ? structuredClone(existing.rooms) : [{ ...ROOM_SLOTS[0]! }])
  const [selected, setSelected] = useState(0)
  const [building, setBuilding] = useState(false)
  const [reconcileIssues, setReconcileIssues] = useState<ReconcileIssue[]>(existing.issues)
  const svgRef = useRef<SVGSVGElement>(null)
  const drag = useRef<Drag>(null)
  const issues = useMemo(() => validateRoomLayout(rooms), [rooms])
  const current = rooms[selected]

  const patchRoom = (index: number, patch: Partial<RoomRect>) => setRooms((all) => all.map((room, roomIndex) => roomIndex === index ? { ...room, ...patch } : room))
  const addRoom = () => {
    const next = ROOM_SLOTS[rooms.length] ?? { name: `Room ${rooms.length + 1}`, category: 'bedroom', x: 1, y: 1, width: 3, depth: 3 }
    setRooms((all) => [...all, { ...next }])
    setSelected(rooms.length)
  }
  const removeRoom = (index: number) => {
    setRooms((all) => all.filter((_, roomIndex) => roomIndex !== index))
    setSelected((value) => Math.max(0, Math.min(value > index ? value - 1 : value, rooms.length - 2)))
  }
  const toPlan = (event: React.PointerEvent): { x: number; y: number } | null => {
    const matrix = svgRef.current?.getScreenCTM()
    if (!svgRef.current || !matrix) return null
    const point = svgRef.current.createSVGPoint()
    point.x = event.clientX
    point.y = event.clientY
    const transformed = point.matrixTransform(matrix.inverse())
    return { x: transformed.x, y: transformed.y }
  }
  const move = (event: React.PointerEvent) => {
    const active = drag.current
    const point = active ? toPlan(event) : null
    if (!active || !point) return
    setRooms((all) => all.map((room, index) => {
      if (index !== active.index) return room
      if (active.mode === 'move') return {
        ...room,
        x: clamp(snap(point.x - active.dx), 0, PLAN_WIDTH - room.width),
        y: clamp(snap(point.y - active.dy), 0, PLAN_DEPTH - room.depth),
      }
      return {
        ...room,
        width: clamp(snap(point.x - room.x), MINIMUM_ROOM, PLAN_WIDTH - room.x),
        depth: clamp(snap(point.y - room.y), MINIMUM_ROOM, PLAN_DEPTH - room.y),
      }
    }))
  }
  const startMove = (event: React.PointerEvent, index: number) => {
    event.stopPropagation()
    setSelected(index)
    const point = toPlan(event)
    drag.current = { mode: 'move', index, dx: point ? point.x - rooms[index]!.x : 0, dy: point ? point.y - rooms[index]!.y : 0 }
    ;(event.currentTarget as Element).setPointerCapture?.(event.pointerId)
  }
  const startResize = (event: React.PointerEvent, index: number) => {
    event.stopPropagation()
    setSelected(index)
    drag.current = { mode: 'resize', index }
    ;(event.currentTarget as Element).setPointerCapture?.(event.pointerId)
  }
  const build = () => {
    if (issues.length || building) return
    setBuilding(true)
    const reconciled = editing ? reconcileMeasuredRoomScene(rooms, scene) : null
    if (reconciled?.issues.length || (editing && !reconciled?.scene)) {
      setReconcileIssues(reconciled?.issues ?? [])
      setBuilding(false)
      return
    }
    const next = reconciled?.scene ?? buildMeasuredRoomScene(rooms, scene)
    const graph = wrightToPascal(next, assets)
    registerWrightGraphMaterials(graph)
    useScene.getState().setScene(graph.nodes, graph.rootNodeIds, {
      collections: graph.collections,
      materials: graph.materials,
      installedPlugins: graph.installedPlugins,
    })
    onClose()
  }

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-ink/35 p-5 backdrop-blur-[2px]" role="presentation" onPointerDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section role="dialog" aria-modal="true" aria-labelledby="room-builder-title" className="flex max-h-[calc(100vh-40px)] w-full max-w-[900px] flex-col overflow-hidden rounded-2xl border border-hairline bg-ground shadow-2xl">
        <header className="flex items-start justify-between border-b border-hairline bg-panel px-5 py-4">
          <div>
            <div className="flex items-center gap-2"><Ruler className="h-4 w-4 text-brass" /><p className="text-[10px] font-medium uppercase tracking-[0.12em] text-mute">Measured layout</p></div>
            <h2 id="room-builder-title" className="mt-1 text-[18px] font-semibold tracking-tight">{editing ? 'Adjust your measured rooms' : 'Draw the rooms you have'}</h2>
            <p className="mt-1 text-[11px] text-mute">{editing ? 'Furniture, finishes, openings and kept choices stay exactly as they are—or Wright stops the update.' : 'Move each room and pull its brass corner to resize. Touching edges become real shared walls.'}</p>
          </div>
          <button onClick={onClose} aria-label="Close room builder" className="rounded-lg p-2 text-mute hover:bg-inset hover:text-ink"><X className="h-4 w-4" /></button>
        </header>

        <div className="grid min-h-0 flex-1 md:grid-cols-[1fr_245px]">
          <div className="min-h-0 overflow-auto bg-[#eeede8] p-4">
            <div className="overflow-hidden rounded-xl border border-line bg-ground shadow-hairline">
              <svg ref={svgRef} viewBox={`-0.25 -0.25 ${PLAN_WIDTH + 0.5} ${PLAN_DEPTH + 0.5}`} className="block w-full touch-none select-none" style={{ aspectRatio: `${PLAN_WIDTH}/${PLAN_DEPTH}` }} onPointerMove={move} onPointerUp={() => { drag.current = null }} onPointerLeave={() => { drag.current = null }}>
                <defs><pattern id="wright-metric-grid" width="0.5" height="0.5" patternUnits="userSpaceOnUse"><path d="M .5 0 L 0 0 0 .5" fill="none" stroke="var(--color-line)" strokeWidth="0.018" /></pattern></defs>
                <rect width={PLAN_WIDTH} height={PLAN_DEPTH} fill="url(#wright-metric-grid)" />
                {rooms.map((room, index) => {
                  const active = index === selected
                  const invalid = issues.some((issue) => issue.rooms.includes(index))
                  return <g key={index}>
                    <rect x={room.x} y={room.y} width={room.width} height={room.depth} rx="0.08" fill={invalid ? '#f4e7e3' : active ? 'var(--color-gold-wash)' : 'var(--color-panel)'} stroke={invalid ? '#a85d4b' : active ? 'var(--color-brass)' : 'var(--color-line)'} strokeWidth={active || invalid ? 0.07 : 0.045} className="cursor-move" onPointerDown={(event) => startMove(event, index)} />
                    <text x={room.x + room.width / 2} y={room.y + room.depth / 2 - 0.15} textAnchor="middle" fontSize="0.38" fill="var(--color-ink)" style={{ pointerEvents: 'none', fontWeight: 600 }}>{room.name}</text>
                    <text x={room.x + room.width / 2} y={room.y + room.depth / 2 + 0.42} textAnchor="middle" fontSize="0.29" fill="var(--color-mute)" style={{ pointerEvents: 'none', fontFamily: 'var(--font-data, monospace)' }}>{room.width.toFixed(1)} × {room.depth.toFixed(1)} m</text>
                    <rect x={room.x + room.width - 0.25} y={room.y + room.depth - 0.25} width="0.5" height="0.5" rx="0.08" fill="var(--color-brass)" stroke="var(--color-panel)" strokeWidth="0.04" className="cursor-nwse-resize" onPointerDown={(event) => startResize(event, index)} />
                  </g>
                })}
              </svg>
            </div>
            <div className="mt-3 flex items-center justify-between font-data text-[9px] text-mute"><span>0.5 m grid</span><span>{rooms.reduce((sum, room) => sum + room.width * room.depth, 0).toFixed(1)} m² drawn</span></div>
          </div>

          <aside className="min-h-0 overflow-y-auto border-l border-hairline bg-panel p-4">
            <div className="flex items-center justify-between"><p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-mute">Rooms</p><button onClick={addRoom} className="flex items-center gap-1 rounded-md px-2 py-1 text-[10.5px] font-medium text-brass hover:bg-gold-wash"><Plus className="h-3 w-3" /> Add room</button></div>
            <div className="mt-2 space-y-1">
              {rooms.map((room, index) => <button key={index} onClick={() => setSelected(index)} className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left ${index === selected ? 'bg-inset text-ink' : 'text-ink-soft hover:bg-ground'}`}><Grip className="h-3 w-3 flex-none text-mute" /><span className="min-w-0 flex-1 truncate text-[11.5px] font-medium">{room.name}</span><span className="font-data text-[9px] text-mute">{room.width}×{room.depth}</span></button>)}
            </div>
            {current && <div className="mt-4 rounded-xl border border-hairline bg-ground p-3">
              <label className="block text-[9px] font-medium uppercase tracking-[0.1em] text-mute" htmlFor="room-name">Room name</label>
              <input id="room-name" value={current.name} onChange={(event) => patchRoom(selected, { name: event.target.value })} className="mt-1.5 h-8 w-full rounded-md border border-line bg-panel px-2 text-[11.5px] outline-none focus:border-brass" />
              <label className="mt-3 block text-[9px] font-medium uppercase tracking-[0.1em] text-mute" htmlFor="room-type">Room type</label>
              <select id="room-type" value={current.category} onChange={(event) => patchRoom(selected, { category: event.target.value })} className="mt-1.5 h-8 w-full rounded-md border border-line bg-panel px-2 text-[11.5px] outline-none focus:border-brass">{CATEGORIES.map((category) => <option key={category} value={category}>{title(category)}</option>)}</select>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <label className="text-[9px] font-medium uppercase tracking-[0.08em] text-mute">Width<input aria-label="Room width in metres" type="number" min={MINIMUM_ROOM} max={PLAN_WIDTH - current.x} step="0.5" value={current.width} onChange={(event) => patchRoom(selected, { width: clamp(Number(event.target.value), MINIMUM_ROOM, PLAN_WIDTH - current.x) })} className="mt-1.5 h-8 w-full rounded-md border border-line bg-panel px-2 font-data text-[11px] text-ink outline-none focus:border-brass" /></label>
                <label className="text-[9px] font-medium uppercase tracking-[0.08em] text-mute">Depth<input aria-label="Room depth in metres" type="number" min={MINIMUM_ROOM} max={PLAN_DEPTH - current.y} step="0.5" value={current.depth} onChange={(event) => patchRoom(selected, { depth: clamp(Number(event.target.value), MINIMUM_ROOM, PLAN_DEPTH - current.y) })} className="mt-1.5 h-8 w-full rounded-md border border-line bg-panel px-2 font-data text-[11px] text-ink outline-none focus:border-brass" /></label>
              </div>
              {rooms.length > 1 && <button onClick={() => removeRoom(selected)} className="mt-3 flex items-center gap-1.5 text-[10.5px] text-mute hover:text-ink"><Trash2 className="h-3 w-3" /> Remove room</button>}
            </div>}
            {issues[0] && <div role="alert" className="mt-3 flex gap-2 rounded-lg border border-[#d9b3aa] bg-[#f7ece9] p-2.5 text-[10px] leading-4 text-[#7d4033]"><AlertCircle className="mt-0.5 h-3.5 w-3.5 flex-none" />{issues[0].message}</div>}
            {!issues.length && !reconcileIssues.length && editing && <div className="mt-3 rounded-lg border border-[#cbd9c7] bg-[#edf3eb] p-2.5 text-[10px] leading-4 text-[#466143]"><span className="flex items-center gap-1.5 font-medium"><Check className="h-3.5 w-3.5" />Safe update</span><p className="mt-1">Wright will preserve {scene.items.length} {scene.items.length === 1 ? 'piece' : 'pieces'}, {scene.openings.length} doors/windows and every room finish.</p></div>}
            {reconcileIssues[0] && <div role="alert" className="mt-3 flex gap-2 rounded-lg border border-[#d9b3aa] bg-[#f7ece9] p-2.5 text-[10px] leading-4 text-[#7d4033]"><AlertCircle className="mt-0.5 h-3.5 w-3.5 flex-none" /><span><strong className="font-semibold">Nothing was changed.</strong><br />{reconcileIssues[0].message}</span></div>}
          </aside>
        </div>

        <footer className="flex items-center justify-between border-t border-hairline bg-panel px-5 py-3">
          <p className="hidden text-[10px] text-mute sm:block">{editing ? 'The update is all-or-nothing. Nothing is silently removed.' : 'You can refine walls, doors and windows later.'}</p>
          <div className="ml-auto flex gap-2"><button onClick={onClose} className="rounded-lg px-3 py-2 text-[11.5px] text-ink-soft hover:bg-inset">Cancel</button><button onClick={build} disabled={building || issues.length > 0 || reconcileIssues.some((issue) => issue.code === 'unsupported_zone')} className="rounded-lg bg-ink px-4 py-2 text-[11.5px] font-medium text-white hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-35">{building ? 'Checking your design…' : editing ? 'Update measured rooms' : `Build ${rooms.length} ${rooms.length === 1 ? 'room' : 'rooms'}`}</button></div>
        </footer>
      </section>
    </div>
  )
}
