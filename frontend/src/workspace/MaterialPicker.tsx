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
import { useDecisions } from '../refs/decisions'
import OpeningsEditor from './OpeningsEditor'
import KitchenActions from './KitchenActions'

interface Preset { label: string; name: string; color: string }
interface Group { title: string; swatches: Preset[] }

// Wall finishes. Paint colours are curated from real designer decks (Farrow & Ball, Benjamin
// Moore, Sherwin-Williams) — every `name` ends in "paint" so it routes to the recolorable
// plaster set (colour is what changes, not the material). Natural materials route to their own
// photo sets. NB: routing is a first-match `includes` on `name` (see textures.ts), so a colour
// name must not contain an earlier set keyword (oak/tile/stone/brick…) — hence "Pale Greige"
// not "Pale Oak".
const WALL_GROUPS: Group[] = [
  { title: 'Whites & Neutrals', swatches: [
    { label: 'Chantilly Lace', name: 'chantilly lace paint', color: '#F7F6F2' },
    { label: 'Wimborne White', name: 'wimborne white paint', color: '#F3EDDD' },
    { label: 'Pointing', name: 'pointing paint', color: '#F6EFDF' },
    { label: 'White Dove', name: 'white dove paint', color: '#F0EEE4' },
    { label: 'Cornforth White', name: 'cornforth paint', color: '#D8D3C9' },
    { label: "Elephant's Breath", name: 'elephant breath paint', color: '#CFC5B6' },
    { label: 'Setting Plaster', name: 'setting plaster paint', color: '#E6CDBF' },
    { label: 'Schoolhouse White', name: 'schoolhouse white paint', color: '#ECE4D0' },
  ] },
  { title: 'Greige & Grey', swatches: [
    { label: 'Revere Pewter', name: 'revere pewter paint', color: '#CDC5B5' },
    { label: 'Edgecomb Gray', name: 'edgecomb paint', color: '#D8CFBE' },
    { label: 'Agreeable Gray', name: 'agreeable gray paint', color: '#D4CCBF' },
    { label: 'Pale Greige', name: 'pale greige paint', color: '#E0D7C8' },
    { label: 'Gray Owl', name: 'gray owl paint', color: '#D3D4CD' },
    { label: 'Repose Gray', name: 'repose gray paint', color: '#D0CAC0' },
    { label: 'Chelsea Gray', name: 'chelsea gray paint', color: '#98938A' },
    { label: 'Pigeon', name: 'pigeon paint', color: '#8E9285' },
    { label: 'Kendall Charcoal', name: 'kendall charcoal paint', color: '#5B5951' },
    { label: 'Railings', name: 'railings paint', color: '#45484D' },
  ] },
  { title: 'Greens', swatches: [
    { label: 'Sage', name: 'sage paint', color: '#9FA98E' },
    { label: 'Mizzle', name: 'mizzle paint', color: '#B4B4A4' },
    { label: 'Green Smoke', name: 'green smoke paint', color: '#7C877E' },
    { label: 'Card Room Green', name: 'card room green paint', color: '#6C7061' },
    { label: 'Calke Green', name: 'calke green paint', color: '#59634C' },
    { label: 'Bancha', name: 'bancha paint', color: '#4E4B36' },
    { label: 'Studio Green', name: 'studio green paint', color: '#37413A' },
  ] },
  { title: 'Blues', swatches: [
    { label: 'Borrowed Light', name: 'borrowed light paint', color: '#D4E0E1' },
    { label: 'Parma Gray', name: 'parma gray paint', color: '#AEBBBD' },
    { label: 'French Blue', name: 'french blue paint', color: '#6C7E88' },
    { label: 'Oval Room Blue', name: 'oval room blue paint', color: '#5C665F' },
    { label: 'Inchyra Blue', name: 'inchyra blue paint', color: '#3E464A' },
    { label: 'Stiffkey Blue', name: 'stiffkey blue paint', color: '#3C4552' },
    { label: 'Hague Blue', name: 'hague blue paint', color: '#2E3742' },
    { label: 'Hale Navy', name: 'hale navy paint', color: '#3A404A' },
  ] },
  { title: 'Warm & Earth', swatches: [
    { label: 'Dead Salmon', name: 'dead salmon paint', color: '#C6A995' },
    { label: 'Sulking Room Pink', name: 'sulking room pink paint', color: '#C7A597' },
    { label: 'Red Earth', name: 'red earth paint', color: '#B36B53' },
    { label: 'Terracotta', name: 'terracotta paint', color: '#C57B54' },
    { label: 'India Yellow', name: 'india yellow paint', color: '#C99A4F' },
    { label: 'Mustard', name: 'mustard paint', color: '#C08A3E' },
  ] },
  { title: 'Deep & Moody', swatches: [
    { label: 'Charcoal', name: 'charcoal paint', color: '#3B3B3D' },
    { label: 'Off-Black', name: 'off-black paint', color: '#34332E' },
    { label: "Tanner's Brown", name: 'tanner brown paint', color: '#493A30' },
    { label: 'Mahogany', name: 'mahogany paint', color: '#4E3227' },
  ] },
  { title: 'Natural Materials', swatches: [
    { label: 'Red Brick', name: 'red brick', color: '#9B5B4A' },
    { label: 'Carrara Marble', name: 'carrara marble', color: '#ECEAE4' },
    { label: 'Oak Panel', name: 'oak wood panel', color: '#C8A882' },
    { label: 'Polished Concrete', name: 'polished concrete', color: '#9C9A95' },
    { label: 'Clay Plaster', name: 'clay plaster', color: '#B98C6E' },
    { label: 'Venetian Plaster', name: 'venetian plaster', color: '#E7D8C3' },
    { label: 'Limewash', name: 'limewash plaster', color: '#E9E2D2' },
    { label: 'Clear Glass', name: 'clear glass', color: '#BCD2DA' },
  ] },
]

const FLOOR_GROUPS: Group[] = [
  { title: 'Wood', swatches: [
    { label: 'Light Oak', name: 'light oak planks', color: '#C8A882' },
    { label: 'Natural Oak', name: 'natural oak floor', color: '#BE9B6E' },
    { label: 'Walnut', name: 'walnut planks', color: '#6E4B2E' },
    { label: 'Pale Ash', name: 'pale ash wood', color: '#D8C3A0' },
    { label: 'Herringbone', name: 'herringbone parquet', color: '#B58A5E' },
    { label: 'Wide Plank', name: 'oak plank floor', color: '#B08A5A' },
  ] },
  { title: 'Stone & Tile', swatches: [
    { label: 'Carrara', name: 'carrara marble', color: '#ECEAE4' },
    { label: 'Granite', name: 'granite tile', color: '#7A7570' },
    { label: 'Slate', name: 'slate stone tile', color: '#4A4F54' },
    { label: 'Terrazzo', name: 'terrazzo stone', color: '#D7D2C6' },
    { label: 'Terracotta', name: 'terracotta tile', color: '#B5673F' },
    { label: 'Ceramic', name: 'ceramic tile', color: '#DEDAD2' },
    { label: 'Polished Concrete', name: 'polished concrete', color: '#9C9A95' },
    { label: 'Stone Tile', name: 'stone tile', color: '#B7B0A4' },
  ] },
  { title: 'Rugs (recolorable)', swatches: [
    { label: 'Linen', name: 'linen fabric', color: '#CFC3AE' },
    { label: 'Wool', name: 'wool rug', color: '#C9BBA4' },
    { label: 'Sage', name: 'sage wool rug', color: '#9BA48B' },
    { label: 'Charcoal', name: 'charcoal wool rug', color: '#55524B' },
  ] },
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
    // A picker pick is an explicit user choice — log it so the resolver can prefer it
    // whenever the user is unspecific later (W2.5; never overrides explicit words).
    useDecisions.getState().record(isWall ? 'wall_material' : 'floor_material', m.name)
  }
  const groups = isWall ? WALL_GROUPS : FLOOR_GROUPS

  return (
    <div className="absolute left-4 top-4 flex max-h-[86%] w-[300px] flex-col rounded-xl border border-hairline bg-panel p-4 shadow-lg">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <div className="text-[11px] text-mute">{isWall ? 'Surface' : 'Floor'}</div>
          <div className="text-[14px] font-medium capitalize text-ink">{targetName}</div>
        </div>
        <button onClick={clear} className="rounded-md px-2 py-0.5 text-[13px] text-mute hover:text-ink" aria-label="Close">✕</button>
      </div>

      <div className="-mr-2 mb-3 flex-1 space-y-3 overflow-y-auto pr-2">
        {groups.map((g) => (
          <div key={g.title}>
            <div className="mb-1.5 text-[11px] text-mute">{g.title}</div>
            <div className="grid grid-cols-6 gap-1.5">
              {g.swatches.map((p) => {
                const active = current.name === p.name
                return (
                  <button
                    key={p.name}
                    onClick={() => apply({ name: p.name, color: p.color, texture: p.name })}
                    title={p.label}
                    aria-label={p.label}
                    className={`aspect-square rounded-md ring-1 transition-transform hover:scale-110 ${active ? 'ring-2 ring-gold' : 'ring-hairline'}`}
                    style={{ backgroundColor: p.color }}
                  />
                )
              })}
            </div>
          </div>
        ))}
      </div>

      <label className="flex items-center justify-between rounded-lg bg-inset px-3 py-2">
        <span className="text-[12px] text-ink-soft">Custom colour</span>
        <input
          type="color"
          value={toHex(current.color)}
          onChange={(e) => apply({ ...current, color: e.target.value })}
          className="h-6 w-10 cursor-pointer rounded border-0 bg-transparent p-0"
        />
      </label>

      <p className="mt-3 text-[11px] leading-relaxed text-mute">
        Custom colour keeps the current finish ({textureClass(current.name)}). Pick a preset to change the material.
      </p>

      {isWall && <OpeningsEditor wallId={selection.id} />}
      {!isWall && <KitchenActions zoneId={selection.id} />}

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
    <div className="mt-3 border-t border-hairline pt-3">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between text-[12px] font-medium text-ink-soft transition-colors hover:text-ink"
      >
        <span>Shop this finish</span>
        <span className={`transition-transform ${open ? 'rotate-90' : ''} text-brass`}>›</span>
      </button>

      {open && (
        <div className="mt-2.5">
          {loading && (
            <div className="flex gap-2">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-[108px] w-[108px] shrink-0 animate-pulse rounded-lg bg-inset" />
              ))}
            </div>
          )}
          {!loading && matches.length > 0 && <ProductRow items={matches} />}
          {!loading && error && (
            <p className="text-[11px] leading-relaxed text-mute">No matches right now — search can rate-limit. Try again shortly.</p>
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
