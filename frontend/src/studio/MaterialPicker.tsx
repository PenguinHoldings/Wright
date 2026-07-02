/**
 * MaterialPicker — direct manipulation of finishes. Click a wall or floor in the 3D view to
 * select it; this floating panel lets the designer apply a finish (preset or custom colour)
 * instantly, through the same deterministic Scene mutation the Resolver uses — no LLM round
 * trip. The preset `name` carries the keyword that routes the texture class (see textures.ts).
 */
import { useState } from 'react'
import { useScene } from '../scene/store'
import { useSelection } from '../scene/selection'
import type { Material } from '../scene/types'
import { useSources } from '../sourcing/useSources'
import ProductRow from '../sourcing/ProductRow'

interface Preset { label: string; name: string; color: string }

const WALL_PRESETS: Preset[] = [
  { label: 'White Plaster', name: 'white plaster', color: '#F2EDE8' },
  { label: 'Warm Plaster', name: 'warm plaster', color: '#E7D8C3' },
  { label: 'Sage', name: 'sage plaster', color: '#9FA98E' },
  { label: 'Terracotta', name: 'terracotta plaster', color: '#C8795B' },
  { label: 'Clay', name: 'clay plaster', color: '#B98C6E' },
  { label: 'Charcoal', name: 'charcoal paint', color: '#3B3B3D' },
  { label: 'Marble', name: 'carrara marble', color: '#ECEAE4' },
  { label: 'Oak Panel', name: 'oak wood panel', color: '#C8A882' },
]

const FLOOR_PRESETS: Preset[] = [
  { label: 'Light Oak', name: 'light oak planks', color: '#C8A882' },
  { label: 'Walnut', name: 'walnut planks', color: '#6E4B2E' },
  { label: 'Pale Ash', name: 'pale ash wood', color: '#D8C3A0' },
  { label: 'Concrete', name: 'polished concrete', color: '#9C9A95' },
  { label: 'Carrara', name: 'carrara marble', color: '#ECEAE4' },
  { label: 'Slate', name: 'slate stone tile', color: '#4A4F54' },
  { label: 'Terrazzo', name: 'terrazzo stone', color: '#D7D2C6' },
  { label: 'Linen Rug', name: 'linen fabric', color: '#CFC3AE' },
]

export default function MaterialPicker() {
  const selection = useSelection((s) => s.selection)
  const clear = useSelection((s) => s.clear)
  const scene = useScene((s) => s.scene)
  const setWallMaterial = useScene((s) => s.setWallMaterial)
  const setZoneFloor = useScene((s) => s.setZoneFloor)

  if (!selection) return null

  const isWall = selection.kind === 'wall'
  const current: Material | undefined = isWall
    ? scene.walls.find((w) => w.id === selection.id)?.material
    : scene.zones.find((z) => z.id === selection.id)?.floorMaterial
  if (!current) return null

  const targetName = isWall
    ? scene.walls.find((w) => w.id === selection.id)?.semantic?.replace(/_/g, ' ') ?? 'wall'
    : scene.zones.find((z) => z.id === selection.id)?.name ?? 'floor'

  const apply = (m: Material) => {
    if (isWall) setWallMaterial(selection.id, m)
    else setZoneFloor(selection.id, m)
  }
  const presets = isWall ? WALL_PRESETS : FLOOR_PRESETS

  return (
    <div className="absolute left-5 top-5 w-[280px] rounded-2xl border border-wright-border bg-wright-surface/95 p-4 shadow-2xl backdrop-blur">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <div className="text-[10px] uppercase tracking-widest text-wright-gray">{isWall ? 'Surface' : 'Floor'}</div>
          <div className="text-sm font-medium capitalize text-wright-white">{targetName}</div>
        </div>
        <button onClick={clear} className="rounded-full px-2 py-0.5 text-xs text-wright-gray hover:text-wright-white" aria-label="Close">✕</button>
      </div>

      <div className="mb-3 grid grid-cols-4 gap-2">
        {presets.map((p) => {
          const active = current.name === p.name
          return (
            <button
              key={p.label}
              onClick={() => apply({ name: p.name, color: p.color, texture: p.name })}
              title={p.label}
              className={`group flex flex-col items-center gap-1 rounded-lg p-1 transition-colors ${active ? 'bg-wright-accent/15 ring-1 ring-wright-accent' : 'hover:bg-wright-black/40'}`}
            >
              <span className="h-9 w-9 rounded-md ring-1 ring-wright-border" style={{ backgroundColor: p.color }} />
              <span className="text-[9px] leading-tight text-wright-gray group-hover:text-wright-white">{p.label}</span>
            </button>
          )
        })}
      </div>

      <label className="flex items-center justify-between rounded-lg bg-wright-black/40 px-3 py-2">
        <span className="text-xs text-wright-gray">Custom colour</span>
        <input
          type="color"
          value={toHex(current.color)}
          onChange={(e) => apply({ ...current, color: e.target.value })}
          className="h-6 w-10 cursor-pointer rounded border-0 bg-transparent p-0"
        />
      </label>

      <p className="mt-3 text-[10px] leading-relaxed text-wright-gray/70">
        Custom colour keeps the current finish ({textureClass(current.name)}). Pick a preset to change the material.
      </p>

      <ShopFinish materialName={current.name} />
    </div>
  )
}

/** Collapsible "buy this finish" section. Surfaces are free-form material strings (no curated
 *  catalog), so this is search-only — collapsed by default to keep the picker uncluttered, and
 *  it only fetches once expanded. */
function ShopFinish({ materialName }: { materialName: string }) {
  const [open, setOpen] = useState(false)
  const { result, loading, error } = useSources(open ? { kind: 'material', query: materialName } : null)
  const matches = result?.similar ?? []

  return (
    <div className="mt-3 border-t border-wright-border pt-3">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between text-[11px] font-medium text-wright-gray transition-colors hover:text-wright-white"
      >
        <span>Shop this finish</span>
        <span className={`transition-transform ${open ? 'rotate-90' : ''} text-wright-accent`}>›</span>
      </button>

      {open && (
        <div className="mt-2.5">
          {loading && (
            <div className="flex gap-2">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-[108px] w-[108px] shrink-0 animate-pulse rounded-lg bg-wright-black/40" />
              ))}
            </div>
          )}
          {!loading && matches.length > 0 && <ProductRow items={matches} />}
          {!loading && error && (
            <p className="text-[10px] leading-relaxed text-wright-gray">No matches right now — search can rate-limit. Try again shortly.</p>
          )}
        </div>
      )}
    </div>
  )
}

/** <input type=color> needs a 6-digit hex; coerce anything odd to a safe default. */
function toHex(c: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(c) ? c : '#cccccc'
}
function textureClass(name: string): string {
  const n = name.toLowerCase()
  if (/oak|wood|plank|walnut|teak|ash/.test(n)) return 'wood'
  if (/marble|stone|tile|terrazzo|concrete|granite|slate/.test(n)) return 'stone'
  if (/linen|fabric|wool|velvet|boucl/.test(n)) return 'fabric'
  return 'plaster'
}
