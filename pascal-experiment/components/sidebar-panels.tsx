'use client'

import { useEffect, useMemo, useState } from 'react'
import { emitter, nodeRegistry, useRegistryVersion } from '@pascal-app/core'
import { useViewer } from '@pascal-app/viewer'
import { useEditor } from '@pascal-app/editor'
import { Armchair, Box, Check, ChevronRight, DoorOpen, Layers3, LockKeyhole, MousePointer2, Paintbrush, Plus, Ruler, Search, Trash2, UnlockKeyhole } from 'lucide-react'
import { useExperiment } from './experiment-context'
import { RoomLayoutBuilder } from './room-layout-builder'
import { dispatchTools, dispatchToolsAsTurn } from '@/lib/wright-tools'
import { roomReadiness } from '@/lib/wright-scene'
import type { Material, Vec2, WallNode, ZoneNode } from '@/lib/wright-types'

const FLOOR_PRESETS: Material[] = [
  { name: 'pale natural oak', color: '#bea17c' },
  { name: 'warm smoked oak', color: '#805f43' },
  { name: 'Galala limestone', color: '#c9bea8' },
  { name: 'quiet terrazzo', color: '#b8b3aa' },
  { name: 'terracotta tile', color: '#a9674f' },
  { name: 'soft concrete', color: '#aaa7a0' },
]

const WALL_PRESETS: Material[] = [
  { name: 'soft mineral white', color: '#ece8df' },
  { name: 'warm chalk plaster', color: '#e3d8c5' },
  { name: 'sand lime plaster', color: '#d8c4a5' },
  { name: 'muted sage paint', color: '#aeb3a0' },
  { name: 'mineral blue paint', color: '#9ba9ad' },
  { name: 'clay accent plaster', color: '#ad735b' },
]

const friendly = (value: string) => value.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
const pascalItemId = (source: string): `item_${string}` => (source.startsWith('item_') ? source : `item_${source.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'node'}`) as `item_${string}`

function distanceToSegment(point: Vec2, start: Vec2, end: Vec2): number {
  const dx = end[0] - start[0]
  const dy = end[1] - start[1]
  const length2 = dx * dx + dy * dy
  const t = length2 ? Math.max(0, Math.min(1, ((point[0] - start[0]) * dx + (point[1] - start[1]) * dy) / length2)) : 0
  return Math.hypot(point[0] - (start[0] + t * dx), point[1] - (start[1] + t * dy))
}

function wallsForZone(walls: WallNode[], zone: ZoneNode): WallNode[] {
  const pointsFor = (wall: WallNode): Vec2[] => [wall.start, wall.end, [(wall.start[0] + wall.end[0]) / 2, (wall.start[1] + wall.end[1]) / 2]]
  return walls.filter((wall) => pointsFor(wall).some((point) => zone.polygon.some((start, index) => distanceToSegment(point, start, zone.polygon[(index + 1) % zone.polygon.length]!) < 0.02)))
}

function containsPoint(zone: ZoneNode, point: Vec2): boolean {
  let inside = false
  for (let index = 0, previous = zone.polygon.length - 1; index < zone.polygon.length; previous = index++) {
    const [x, y] = zone.polygon[index]!, [lastX, lastY] = zone.polygon[previous]!
    if (y > point[1] !== lastY > point[1] && point[0] < ((lastX - x) * (point[1] - y)) / (lastY - y) + x) inside = !inside
  }
  return inside
}

function MaterialChoice({ material, active, onClick }: { material: Material; active: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} aria-pressed={active} className={`group flex min-h-14 items-center gap-3 rounded-lg border px-2.5 py-2 text-left transition-colors ${active ? 'border-brass bg-gold-wash' : 'border-hairline bg-panel hover:border-line'}`}>
      <span className="relative h-9 w-9 flex-none rounded-md border border-black/10 shadow-inner" style={{ backgroundColor: material.color }}>{active && <span className="absolute inset-0 grid place-items-center text-white drop-shadow"><Check className="h-3.5 w-3.5" strokeWidth={2.5} /></span>}</span>
      <span className="min-w-0 text-[11px] leading-4 text-ink-soft">{material.name}</span>
    </button>
  )
}

function OpeningField({ label, value, step, onCommit }: { label: string; value: number; step: number; onCommit: (value: number) => void }) {
  return <label className="min-w-0 flex-1 text-[9px] font-medium uppercase tracking-[0.08em] text-mute">{label}<input key={value} type="number" defaultValue={value.toFixed(2)} min="0" step={step} onBlur={(event) => onCommit(Number(event.target.value))} onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur() }} className="mt-1 h-8 w-full rounded-md border border-line bg-panel px-2 font-data text-[10.5px] text-ink outline-none focus:border-brass" /></label>
}

export function DesignPanel() {
  const { assets, scene } = useExperiment()
  const [layoutOpen, setLayoutOpen] = useState(false)
  const [section, setSection] = useState<'products' | 'surfaces' | 'rooms'>(() => {
    const saved = typeof window !== 'undefined' ? localStorage.getItem('wright.pascal.design-section') : null
    return saved === 'surfaces' || saved === 'rooms' ? saved : 'products'
  })
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('all')
  const [zoneId, setZoneId] = useState(scene.zones[0]?.id ?? '')
  const selectedZone = scene.zones.find((zone) => zone.id === zoneId) ?? scene.zones[0]
  const roomWalls = useMemo(() => selectedZone ? wallsForZone(scene.walls, selectedZone) : [], [scene.walls, selectedZone])
  const [wallId, setWallId] = useState('all')
  const [openingError, setOpeningError] = useState<string | null>(null)
  const [itemError, setItemError] = useState<string | null>(null)
  const categories = useMemo(() => ['all', ...new Set(assets.map((asset) => asset.category))], [assets])
  const rows = useMemo(() => assets
    .filter((asset) => (category === 'all' || asset.category === category) && `${asset.name} ${asset.category}`.toLowerCase().includes(query.toLowerCase()))
    .slice(0, 80), [assets, category, query])
  const applyFloor = (next: Material) => selectedZone && dispatchToolsAsTurn([{ name: 'set_floor_material', arguments: { zone_waypoint: `region:${selectedZone.id}`, material_spec: next } }])
  const applyWall = (next: Material) => {
    const targets = wallId === 'all' ? roomWalls : roomWalls.filter((wall) => wall.id === wallId)
    if (targets.length) dispatchToolsAsTurn(targets.map((wall) => ({ name: 'set_wall_material', arguments: { wall_waypoint: `wall:${wall.id}`, material_spec: next } })))
  }
  const place = (assetKey: string) => selectedZone && dispatchToolsAsTurn([{ name: 'place_object', arguments: { asset_key: assetKey, at: `region:${selectedZone.id}` } }])
  const selectedWallMaterial = wallId === 'all' ? null : roomWalls.find((wall) => wall.id === wallId)?.material
  const activeWall = roomWalls.find((wall) => wall.id === wallId) ?? roomWalls[0]
  const activeOpenings = activeWall ? scene.openings.filter((opening) => opening.wallId === activeWall.id).sort((first, second) => first.position - second.position) : []
  const readiness = selectedZone ? roomReadiness(scene).find((room) => room.zoneId === selectedZone.id) : null
  const roomItems = selectedZone ? scene.items.filter((item) => containsPoint(selectedZone, item.position)) : []
  const editOpening = (name: 'add_opening' | 'move_opening' | 'resize_opening' | 'remove_opening', args: Record<string, unknown>) => {
    const result = dispatchToolsAsTurn([{ name, arguments: args }])[0]
    setOpeningError(result?.ok ? null : result?.error ?? 'That opening could not be changed.')
  }
  const editItem = (name: 'set_item_retained' | 'delete_object', args: Record<string, unknown>) => {
    const result = dispatchToolsAsTurn(
      [{ name, arguments: args }],
      name === 'set_item_retained' ? { protectedDecisionApproval: true } : undefined,
    )[0]
    setItemError(result?.ok ? null : result?.error ?? 'That item could not be changed.')
  }
  const frameItem = (itemId: string) => {
    const nodeId = pascalItemId(itemId)
    useViewer.getState().setSelection({ selectedIds: [nodeId] })
    emitter.emit('camera-controls:focus', { nodeId })
  }

  useEffect(() => {
    const open = (event: Event) => {
      const requested = (event as CustomEvent<{ section?: 'products' | 'surfaces' | 'rooms' }>).detail?.section
      if (requested) { localStorage.setItem('wright.pascal.design-section', requested); setSection(requested) }
    }
    window.addEventListener('wright:open-design', open)
    return () => window.removeEventListener('wright:open-design', open)
  }, [])

  if (!selectedZone) return (
    <section className="flex h-full min-h-0 flex-col bg-ground text-ink">
      <header className="border-b border-hairline bg-panel px-3 pb-3 pt-3">
        <p className="text-[13px] font-semibold">Design your home</p>
        <p className="mt-1 text-[10.5px] leading-4 text-mute">Start with the rooms you measured. Wright will turn them into the model used by your design, bill and drawings.</p>
      </header>
      <div className="flex min-h-0 flex-1 flex-col justify-between overflow-y-auto p-3">
        <div className="rounded-xl border border-line bg-panel p-4 shadow-hairline">
          <span className="grid h-9 w-9 place-items-center rounded-lg bg-gold-wash text-brass"><Ruler className="h-4 w-4" /></span>
          <p className="mt-4 text-[14px] font-semibold tracking-tight">Draw the rooms you have</p>
          <p className="mt-1.5 text-[10.5px] leading-4 text-mute">Enter real dimensions, then place rooms so their shared walls touch. No CAD knowledge needed.</p>
          <button onClick={() => setLayoutOpen(true)} className="mt-4 w-full rounded-lg bg-ink px-3 py-2.5 text-[11.5px] font-medium text-white hover:opacity-85">Draw measured rooms</button>
        </div>
        <ol className="mt-4 space-y-2 border-t border-hairline pt-4 text-[10.5px] text-ink-soft">
          <li className="flex gap-2"><span className="font-data text-mute">1</span><span>Add and size each room in metres.</span></li>
          <li className="flex gap-2"><span className="font-data text-mute">2</span><span>Choose finishes and real furniture.</span></li>
          <li className="flex gap-2"><span className="font-data text-mute">3</span><span>Wright keeps the bill and drawings in sync.</span></li>
        </ol>
      </div>
      {layoutOpen && <RoomLayoutBuilder scene={scene} assets={assets} onClose={() => setLayoutOpen(false)} />}
    </section>
  )

  return (
    <section className="flex h-full min-h-0 flex-col bg-ground text-ink">
      <header className="border-b border-hairline bg-panel px-3 pb-3 pt-3">
        <p className="text-[13px] font-semibold">Design your home</p>
        <p className="mt-1 text-[10.5px] leading-4 text-mute">Choose a room, then add real products or change its surfaces.</p>
        <label className="mt-3 block text-[9.5px] font-medium uppercase tracking-[0.1em] text-mute" htmlFor="design-room">Room</label>
        <select id="design-room" value={selectedZone?.id ?? ''} onChange={(event) => { setZoneId(event.target.value); setWallId('all') }} className="mt-1 h-9 w-full rounded-lg border border-line bg-ground px-2.5 text-[12px] outline-none focus:border-brass">
          {scene.zones.map((zone) => <option key={zone.id} value={zone.id}>{zone.name}</option>)}
        </select>
        <div className="mt-3 grid grid-cols-3 rounded-lg bg-inset p-0.5">
          <button onClick={() => { localStorage.setItem('wright.pascal.design-section', 'products'); setSection('products') }} aria-pressed={section === 'products'} className={`flex h-8 items-center justify-center gap-1.5 rounded-md text-[11px] font-medium ${section === 'products' ? 'bg-panel text-ink shadow-hairline' : 'text-mute hover:text-ink'}`}><Armchair className="h-3.5 w-3.5" /> Furniture</button>
          <button onClick={() => { localStorage.setItem('wright.pascal.design-section', 'surfaces'); setSection('surfaces') }} aria-pressed={section === 'surfaces'} className={`flex h-8 items-center justify-center gap-1.5 rounded-md text-[11px] font-medium ${section === 'surfaces' ? 'bg-panel text-ink shadow-hairline' : 'text-mute hover:text-ink'}`}><Paintbrush className="h-3.5 w-3.5" /> Surfaces</button>
          <button onClick={() => { localStorage.setItem('wright.pascal.design-section', 'rooms'); setSection('rooms'); if (wallId === 'all') setWallId(roomWalls[0]?.id ?? 'all') }} aria-pressed={section === 'rooms'} className={`flex h-8 items-center justify-center gap-1.5 rounded-md text-[11px] font-medium ${section === 'rooms' ? 'bg-panel text-ink shadow-hairline' : 'text-mute hover:text-ink'}`}><DoorOpen className="h-3.5 w-3.5" /> Room</button>
        </div>
      </header>

      {readiness && (
        <div className="flex items-center gap-2 border-b border-hairline bg-gold-wash/60 px-3 py-2">
          <span className="flex-none rounded-md bg-panel px-1.5 py-0.5 font-data text-[8.5px] tracking-[0.04em] text-brass-deep">NEXT</span>
          {readiness.missing.length > 0
            ? <p className="text-[10.5px] leading-4 text-ink-soft">Decide the <span className="font-medium text-ink">{readiness.missing[0]}</span> for {selectedZone.name}{readiness.missing.length > 1 ? ` · ${readiness.missing.length - 1} more after` : ''}.</p>
            : <p className="text-[10.5px] leading-4 text-ink-soft">{selectedZone.name} has its essential roles. Refine, or move to another room.</p>}
        </div>
      )}

      {section === 'products' ? <>
        <div className="border-b border-hairline px-3 py-3">
          <div className="flex items-center gap-2 rounded-lg border border-hairline bg-panel px-2 focus-within:border-line"><Search className="h-3.5 w-3.5 text-mute" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search 180 placeable products" aria-label="Search furniture" className="h-9 min-w-0 flex-1 bg-transparent text-[12px] outline-none" /></div>
          <div className="mt-2 flex gap-1 overflow-x-auto pb-1">{categories.map((value) => <button key={value} onClick={() => setCategory(value)} aria-pressed={category === value} className={`whitespace-nowrap rounded-md border px-2 py-1 text-[9.5px] ${category === value ? 'border-ink bg-ink text-white' : 'border-hairline bg-panel text-mute hover:text-ink'}`}>{value === 'all' ? 'All' : friendly(value)}</button>)}</div>
        </div>
        <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-3">
          {rows.map((asset) => <article key={asset.key} className="group flex items-center gap-2.5 rounded-lg border border-hairline bg-panel p-2.5 hover:border-line"><span className="grid h-10 w-10 flex-none place-items-center rounded-md bg-inset text-brass"><Armchair className="h-4 w-4" strokeWidth={1.6} /></span><div className="min-w-0 flex-1"><p className="line-clamp-2 text-[11.5px] font-medium leading-4">{asset.name}</p><p className="mt-0.5 font-data text-[9px] text-mute">{friendly(asset.category)} · {asset.dimensions.width.toFixed(2)} × {asset.dimensions.depth.toFixed(2)} m</p><p className="mt-1 font-data text-[10px] text-ink-soft">{asset.price_egp != null ? `EGP ${asset.price_egp.toLocaleString()}` : 'Price on site'}</p></div><button onClick={() => place(asset.key)} aria-label={`Place ${asset.name} in ${selectedZone?.name ?? 'room'}`} className="grid h-8 w-8 flex-none place-items-center rounded-md bg-ink text-white hover:opacity-85"><ChevronRight className="h-3.5 w-3.5" /></button></article>)}
          {!rows.length && <div className="rounded-lg border border-dashed border-line px-3 py-8 text-center text-[11px] text-mute">No placeable products match that search.</div>}
        </div>
      </> : section === 'surfaces' ? <div className="min-h-0 flex-1 overflow-y-auto p-3">
        <div className="rounded-xl border border-hairline bg-panel p-3 shadow-hairline">
          <div className="flex items-center gap-2"><Layers3 className="h-3.5 w-3.5 text-brass" /><p className="text-[11.5px] font-medium">{selectedZone?.name ?? 'Room'} material board</p></div>
          <div className="mt-3 grid grid-cols-2 gap-2 text-[10px]"><div className="rounded-lg bg-inset p-2"><p className="text-mute">Floor</p><div className="mt-1 flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm border border-black/10" style={{ backgroundColor: selectedZone?.floorMaterial.color }} /><span className="truncate text-ink-soft">{selectedZone?.floorMaterial.name}</span></div></div><div className="rounded-lg bg-inset p-2"><p className="text-mute">Walls in room</p><p className="mt-1 font-data text-ink-soft">{roomWalls.length}</p></div></div>
        </div>
        <div className="mt-5"><p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-mute">Floor finish</p><div className="mt-2 grid grid-cols-2 gap-2">{FLOOR_PRESETS.map((material) => <MaterialChoice key={material.name} material={material} active={selectedZone?.floorMaterial.name === material.name} onClick={() => applyFloor(material)} />)}</div></div>
        <div className="mt-6"><div className="flex items-end justify-between gap-2"><p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-mute">Wall finish</p><select aria-label="Walls to change" value={wallId} onChange={(event) => setWallId(event.target.value)} className="max-w-40 rounded-md border border-hairline bg-panel px-2 py-1 text-[10px] text-ink-soft outline-none"><option value="all">All room walls</option>{roomWalls.map((wall) => <option key={wall.id} value={wall.id}>{friendly(wall.semantic ?? wall.id)}</option>)}</select></div><p className="mt-1 text-[9.5px] leading-4 text-mute">Long walls shared by two rooms change as one physical wall.</p><div className="mt-2 grid grid-cols-2 gap-2">{WALL_PRESETS.map((material) => <MaterialChoice key={material.name} material={material} active={selectedWallMaterial?.name === material.name} onClick={() => applyWall(material)} />)}</div></div>
      </div> : <div className="min-h-0 flex-1 overflow-y-auto p-3">
        <div className="rounded-xl border border-hairline bg-panel p-3 shadow-hairline">
          <div className="flex items-center justify-between gap-2"><div><p className="text-[11.5px] font-medium">{selectedZone?.name}</p><p className="mt-0.5 text-[9.5px] text-mute">{roomWalls.length} walls · {activeOpenings.length} on selected wall</p></div><span className={`rounded-full px-2 py-1 text-[9px] font-medium ${readiness?.complete ? 'bg-[#e7efe5] text-[#466143]' : 'bg-inset text-mute'}`}>{readiness?.complete ? 'Furnished' : `${readiness?.missing.length ?? 0} roles left`}</span></div>
          {!!readiness?.missing.length && <p className="mt-2 text-[9.5px] leading-4 text-mute">Still needed: {readiness.missing.slice(0, 3).join(', ')}{readiness.missing.length > 3 ? ` +${readiness.missing.length - 3}` : ''}.</p>}
          <button onClick={() => setLayoutOpen(true)} className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg border border-hairline bg-ground px-3 py-2 text-[10.5px] font-medium text-ink-soft hover:border-line hover:text-ink"><Ruler className="h-3.5 w-3.5 text-brass" />Adjust measured rooms</button>
        </div>
        <div className="mt-5">
          <div className="flex items-end justify-between gap-2"><div><p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-mute">In this room</p><p className="mt-1 text-[9.5px] text-mute">Keep protects an exact piece from Wright edits.</p></div><span className="font-data text-[9px] text-mute">{roomItems.length}</span></div>
          <div className="mt-2 space-y-1.5">
            {roomItems.map((item) => {
              const product = assets.find((asset) => asset.key === item.assetKey)
              const label = item.product?.title ?? product?.name ?? friendly(item.assetKey)
              return <article key={item.id} className="flex items-center gap-2 rounded-lg border border-hairline bg-panel p-2.5">
                <span className="grid h-8 w-8 flex-none place-items-center rounded-md bg-inset text-brass"><Armchair className="h-3.5 w-3.5" /></span>
                <button onClick={() => frameItem(item.id)} title="Select and show in the room" className="min-w-0 flex-1 text-left"><p className="truncate text-[10.5px] font-medium hover:text-brass">{label}</p><p className="mt-0.5 font-data text-[8.5px] text-mute">{item.product?.price_egp != null ? `EGP ${item.product.price_egp.toLocaleString()}` : friendly(product?.category ?? item.assetKey.split('.')[0] ?? 'item')}</p></button>
                <button onClick={() => editItem('set_item_retained', { item_ref: item.id, retained: !item.retained })} aria-pressed={item.retained === true} aria-label={`${item.retained ? 'Release' : 'Keep'} ${label}`} title={item.retained ? 'Allow Wright to change this again' : 'Keep this exact piece'} className={`flex h-7 items-center gap-1 rounded-md px-2 text-[9px] font-medium ${item.retained ? 'bg-gold-wash text-brass-deep' : 'bg-inset text-mute hover:text-ink'}`}>{item.retained ? <LockKeyhole className="h-3 w-3" /> : <UnlockKeyhole className="h-3 w-3" />}{item.retained ? 'Kept' : 'Keep'}</button>
                <button disabled={item.retained === true} onClick={() => editItem('delete_object', { item_ref: item.id })} aria-label={`Remove ${label}`} title={item.retained ? 'Release Keep before removing' : 'Remove from room'} className="rounded-md p-1.5 text-mute hover:bg-inset hover:text-ink disabled:cursor-not-allowed disabled:opacity-30"><Trash2 className="h-3.5 w-3.5" /></button>
              </article>
            })}
            {!roomItems.length && <div className="rounded-lg border border-dashed border-line px-3 py-4 text-center text-[9.5px] text-mute">Furniture placed in this room will appear here.</div>}
          </div>
          {itemError && <div role="alert" className="mt-2 rounded-lg border border-[#d9b3aa] bg-[#f7ece9] px-2.5 py-2 text-[9.5px] leading-4 text-[#7d4033]">{itemError}</div>}
        </div>
        <div className="mt-5">
          <label htmlFor="opening-wall" className="text-[10px] font-semibold uppercase tracking-[0.1em] text-mute">Wall to edit</label>
          <select id="opening-wall" value={activeWall?.id ?? ''} onChange={(event) => { setWallId(event.target.value); setOpeningError(null) }} className="mt-2 h-9 w-full rounded-lg border border-line bg-panel px-2.5 text-[11.5px] text-ink outline-none focus:border-brass">{roomWalls.map((wall) => <option key={wall.id} value={wall.id}>{friendly(wall.semantic ?? wall.id)} · {Math.hypot(wall.end[0] - wall.start[0], wall.end[1] - wall.start[1]).toFixed(1)} m</option>)}</select>
          {activeWall && <div className="mt-2 flex items-center justify-between"><p className="text-[9.5px] text-mute">{activeWall.exterior ? 'Exterior wall' : 'Shared interior wall'}</p><div className="flex gap-1"><button onClick={() => editOpening('add_opening', { wall_waypoint: `wall:${activeWall.id}`, type: 'window' })} className="flex items-center gap-1 rounded-md border border-hairline bg-panel px-2 py-1.5 text-[9.5px] text-ink-soft hover:border-line"><Plus className="h-3 w-3" /> Window</button><button onClick={() => editOpening('add_opening', { wall_waypoint: `wall:${activeWall.id}`, type: 'door' })} className="flex items-center gap-1 rounded-md border border-hairline bg-panel px-2 py-1.5 text-[9.5px] text-ink-soft hover:border-line"><Plus className="h-3 w-3" /> Door</button></div></div>}
        </div>
        {openingError && <div role="alert" className="mt-3 rounded-lg border border-[#d9b3aa] bg-[#f7ece9] px-2.5 py-2 text-[9.5px] leading-4 text-[#7d4033]">{openingError}</div>}
        <div className="mt-4 space-y-2">
          {activeOpenings.map((opening) => {
            const sameType = activeOpenings.filter((candidate) => candidate.type === opening.type)
            const index = sameType.findIndex((candidate) => candidate.id === opening.id)
            const wallRef = `wall:${activeWall!.id}`
            return <article key={opening.id} className="rounded-xl border border-hairline bg-panel p-3">
              <div className="flex items-center justify-between"><div className="flex items-center gap-2"><span className="grid h-7 w-7 place-items-center rounded-md bg-inset text-brass"><DoorOpen className="h-3.5 w-3.5" /></span><div><p className="text-[11px] font-medium capitalize">{opening.type}</p><p className="font-data text-[8.5px] text-mute">{(opening.position * Math.hypot(activeWall!.end[0] - activeWall!.start[0], activeWall!.end[1] - activeWall!.start[1])).toFixed(2)} m along wall</p></div></div><button aria-label={`Remove ${opening.type}`} onClick={() => editOpening('remove_opening', { wall_waypoint: wallRef, opening_type: opening.type, index })} className="rounded-md p-1.5 text-mute hover:bg-inset hover:text-ink"><Trash2 className="h-3.5 w-3.5" /></button></div>
              <label className="mt-3 block text-[9px] font-medium uppercase tracking-[0.08em] text-mute">Position<input aria-label={`${friendly(opening.type)} position`} type="range" min="0" max="1" step="0.01" defaultValue={opening.position} key={`${opening.id}:${opening.position}`} onPointerUp={(event) => editOpening('move_opening', { wall_waypoint: wallRef, opening_type: opening.type, index, position: Number(event.currentTarget.value) })} className="mt-1 h-1 w-full cursor-pointer accent-brass" /></label>
              <div className="mt-3 flex gap-2"><OpeningField label="Width" value={opening.width} step={0.1} onCommit={(width) => editOpening('resize_opening', { wall_waypoint: wallRef, opening_type: opening.type, index, width })} /><OpeningField label="Height" value={opening.height} step={0.1} onCommit={(height) => editOpening('resize_opening', { wall_waypoint: wallRef, opening_type: opening.type, index, height })} />{opening.type === 'window' && <OpeningField label="Sill" value={opening.sill ?? 0.9} step={0.05} onCommit={(sill) => editOpening('resize_opening', { wall_waypoint: wallRef, opening_type: opening.type, index, sill })} />}</div>
            </article>
          })}
          {!activeOpenings.length && <div className="rounded-lg border border-dashed border-line px-3 py-6 text-center"><p className="text-[11px] text-ink-soft">No doors or windows here</p><p className="mt-1 text-[9.5px] text-mute">Add one above to match the measured wall.</p></div>}
        </div>
      </div>}
      {layoutOpen && <RoomLayoutBuilder scene={scene} assets={assets} onClose={() => setLayoutOpen(false)} />}
    </section>
  )
}

export function BuildPanel() {
  useRegistryVersion()
  const active = useEditor((state) => state.tool)
  const mode = useEditor((state) => state.mode)
  const selectionTool = useEditor((state) => state.floorplanSelectionTool)
  const kinds = useMemo(() => {
    const preferred = ['wall', 'door', 'window', 'slab', 'ceiling', 'zone', 'column', 'stair', 'roof', 'fence', 'shelf', 'construction-dimension', 'duct-segment', 'pipe-segment', 'hvac-equipment']
    return preferred.filter((kind) => kind !== 'zone' && nodeRegistry.has(kind))
  }, [])
  const activate = (kind: string) => {
    const editor = useEditor.getState()
    editor.setPhase('structure')
    editor.setStructureLayer('elements')
    editor.setCatalogCategory(null)
    editor.setMode('build')
    editor.setTool(kind as never)
  }
  const activateMode = (kind: 'select' | 'zone' | 'measurement' | 'delete') => {
    const editor = useEditor.getState()
    if (kind === 'select') {
      editor.setMode('select')
      editor.setTool(null)
      editor.setFloorplanSelectionTool('click')
      return
    }
    if (kind === 'delete') {
      editor.setMode('delete')
      editor.setTool(null)
      return
    }
    editor.setPhase('structure')
    editor.setStructureLayer(kind === 'zone' ? 'zones' : 'elements')
    editor.setCatalogCategory(null)
    if (kind === 'measurement') {
      editor.setLastMeasurementKind('distance')
      editor.setToolDefaults('measurement', { kind: 'distance' })
    }
    editor.setMode('build')
    editor.setTool(kind)
  }
  const modes = [
    { id: 'select', label: 'Select', hint: 'Select an object', icon: MousePointer2 },
    { id: 'zone', label: 'Zone', hint: 'Draw a room zone', icon: Layers3 },
    { id: 'measurement', label: 'Measure', hint: 'Measure a distance', icon: Ruler },
    { id: 'delete', label: 'Delete', hint: 'Remove a selected object', icon: Trash2 },
  ] as const
  return (
    <section className="h-full overflow-y-auto bg-ground p-3 text-ink">
      <header className="border-b border-hairline pb-3">
        <h2 className="text-[13px] font-semibold">Advanced build tools</h2>
        <p className="mt-1 text-[10.5px] text-mute">For measured edits and construction details.</p>
      </header>
      <div className="mt-3 grid grid-cols-4 gap-1.5" aria-label="Advanced editing modes">
        {modes.map(({ id, label, hint, icon: Icon }) => {
          const selected = id === 'select'
            ? mode === 'select' && selectionTool === 'click'
            : id === 'delete'
              ? mode === 'delete'
              : mode === 'build' && active === id
          return <button key={id} onClick={() => activateMode(id)} aria-label={hint} aria-pressed={selected} title={hint} className={`flex min-h-14 flex-col items-center justify-center gap-1 rounded-lg border px-1 py-2 text-center transition-colors ${selected ? 'border-ink bg-ink text-white' : 'border-hairline bg-panel text-ink-soft hover:border-line hover:text-ink'}`}><Icon className="h-4 w-4" strokeWidth={1.7} /><span className="text-[10px] font-medium">{label}</span></button>
        })}
      </div>
      <div className="mt-5 border-t border-hairline pt-4">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-[10px] font-semibold uppercase tracking-[0.1em] text-mute">Place elements</h3>
          <span className="text-[9px] text-mute">Technical</span>
        </div>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {kinds.map((kind) => {
          const definition = nodeRegistry.get(kind)
          const selected = mode === 'build' && active === kind
          const label = definition?.presentation?.label ?? kind
          return <button key={kind} onClick={() => activate(kind)} aria-pressed={selected} aria-label={label} title={label} className={`rounded-lg border p-3 text-left transition-colors ${selected ? 'border-ink bg-ink text-white' : 'border-hairline bg-panel text-ink-soft hover:border-line hover:text-ink'}`}><Box className="mb-2 h-3.5 w-3.5" strokeWidth={1.7} /><span className="block text-[11.5px] font-medium">{label}</span></button>
        })}
      </div>
      <button onClick={() => activateMode('select')} className="mt-3 w-full rounded-lg border border-hairline bg-panel px-3 py-2 text-[11.5px] text-ink-soft hover:border-line hover:text-ink">Return to Select</button>
    </section>
  )
}

export function CatalogPanel() {
  const { assets, scene } = useExperiment()
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('all')
  const categories = useMemo(() => ['all', ...new Set(assets.map((asset) => asset.category))].slice(0, 22), [assets])
  const rows = useMemo(() => assets.filter((asset) => (category === 'all' || asset.category === category) && `${asset.name} ${asset.key}`.toLowerCase().includes(query.toLowerCase())).slice(0, 100), [assets, category, query])
  const place = (assetKey: string) => {
    const region = scene.zones[0]
    if (!region) return
    dispatchTools([{ name: 'place_object', arguments: { asset_key: assetKey, at: `region:${region.id}` } }])
  }
  return (
    <section className="flex h-full min-h-0 flex-col bg-ground text-ink">
      <header className="border-b border-hairline p-3">
        <h2 className="text-[13px] font-semibold">Catalog</h2>
        <p className="mt-1 text-[11px] leading-4 text-mute">{assets.length} placement-ready products with reviewed 3D assets. Browse-only price rows are not silently placed.</p>
        <div className="mt-3 flex items-center gap-2 rounded-lg border border-hairline bg-panel px-2 focus-within:border-line"><Search className="h-3.5 w-3.5 text-mute" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search products" aria-label="Search catalog" className="h-9 min-w-0 flex-1 bg-transparent text-[12px] outline-none" /></div>
        <div className="mt-2 flex gap-1 overflow-x-auto pb-1">{categories.map((value) => <button key={value} onClick={() => setCategory(value)} aria-pressed={category === value} className={`whitespace-nowrap rounded-md border px-2 py-1 text-[10px] transition-colors ${category === value ? 'border-ink bg-ink text-white' : 'border-hairline bg-panel text-mute hover:text-ink'}`}>{value.replaceAll('_', ' ')}</button>)}</div>
      </header>
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
        {rows.map((asset) => <article key={asset.key} className="rounded-lg border border-hairline bg-panel p-3"><p className="line-clamp-2 text-[12px] font-medium">{asset.name}</p><p className="mt-1 font-data text-[9.5px] text-mute">{asset.dimensions.width.toFixed(2)} × {asset.dimensions.depth.toFixed(2)} m{asset.retailer ? ` · ${asset.retailer}` : ''}</p><div className="mt-2 flex items-center justify-between gap-2"><span className="font-data text-[10.5px] text-ink-soft">{asset.price_egp != null ? `EGP ${asset.price_egp.toLocaleString()}` : 'Price on site'}</span><button onClick={() => place(asset.key)} className="rounded-md bg-ink px-2.5 py-1.5 text-[10px] font-medium text-white hover:opacity-85">Place</button></div></article>)}
        {!rows.length && <div className="rounded-lg border border-dashed border-line px-3 py-8 text-center"><p className="text-[12px] text-ink-soft">No products found</p><p className="mt-1 text-[10.5px] text-mute">Try a broader name or another category.</p></div>}
      </div>
    </section>
  )
}
