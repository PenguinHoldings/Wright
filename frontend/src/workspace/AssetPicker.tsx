/**
 * Asset picker — browse the whole catalog, arm a piece, click the floor to place it.
 *
 * The curation surface. The scheme compiler composes rooms to a rule, which is right for
 * "design my apartment" and wrong for composing a specific shot; this is the override. What
 * gets placed here is an ordinary scene item, so it persists, undoes, drags on the gizmo,
 * prices into the bill and draws on the furniture sheet exactly like agent-placed furniture.
 *
 * Dev-gated on purpose: it is a tool for the half hour before filming, and it must never
 * appear in the film.
 */
import { useEffect, useMemo, useState } from 'react'
import { allAssets, getAsset } from '../scene/asset-catalog'
import { usePlacePicker, exportItemsAsCode, preloadAsset, deleteItem } from '../scene/place-picker'
import { useScene } from '../scene/store'
import { useSelection } from '../scene/selection'
import { useStage } from './stage'
import { fmtMoney } from '../sourcing/finishes'

/** Rows mounted at once. Narrow the list with search or a category chip to reach the rest. */
const PAGE = 30

export default function AssetPicker() {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [cat, setCat] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [tab, setTab] = useState<'catalog' | 'placed'>('catalog')
  const armed = usePlacePicker((s) => s.armed)
  const arm = usePlacePicker((s) => s.arm)
  const rotation = usePlacePicker((s) => s.rotation)
  const setRotation = usePlacePicker((s) => s.setRotation)
  const items = useScene((s) => s.scene.items)
  const itemCount = items.length
  const selection = useSelection((s) => s.selection)
  const select = useSelection((s) => s.select)
  const stageTab = useStage((s) => s.tab)

  const assets = allAssets()
  const categories = useMemo(
    () => [...new Set(assets.map((a) => a.category))].sort(),
    [assets],
  )
  const matched = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return assets
      .filter((a) => (cat ? a.category === cat : true))
      .filter((a) => !needle || a.name.toLowerCase().includes(needle) || a.key.toLowerCase().includes(needle))
      // Priced first: a piece that carries a real SKU is the one worth putting on camera.
      .sort((a, b) => Number(b.price_egp != null) - Number(a.price_egp != null) || a.name.localeCompare(b.name))
  }, [assets, q, cat])

  // Only ever mount a page of rows. Rendering the whole catalog in one synchronous commit
  // competes with the live WebGL canvas for the main thread, and on a full-size viewport that
  // reads as the tab locking up rather than as a slow list. Search and the category chips are
  // the real navigation anyway — scrolling 100 rows never was.
  const shown = useMemo(() => matched.slice(0, PAGE), [matched])

  // Escape always gets you out. Arming mounts an invisible plane across the whole floorplate
  // to catch the placement click, and while it is up it swallows every other click in the
  // viewport — so without a reliable way to disarm, a mis-click reads as the app freezing.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Never steal keys from a text field — Escape should blur a search box, and Delete
      // must delete characters, not furniture.
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return

      if (e.key === 'Escape') {
        if (armed) arm(null)
        else setOpen(false)
        return
      }
      // Delete the selected piece. Only while the viewport is the visible stage — the same
      // key means something else entirely over the Bill or the Drawings.
      if ((e.key === 'Delete' || e.key === 'Backspace') && stageTab === 'viewport') {
        const sel = useSelection.getState().selection
        if (sel?.kind === 'item') {
          e.preventDefault()
          deleteItem(sel.id)
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [armed, arm, stageTab])

  const copyLayout = async () => {
    try {
      await navigator.clipboard.writeText(exportItemsAsCode())
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    } catch { /* clipboard denied — the download path below is the fallback */ }
  }

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="absolute left-4 top-4 rounded-lg border border-hairline bg-panel px-3 py-1.5 text-[12px] text-ink-soft shadow-sm transition-colors hover:text-ink"
      >
        Assets
      </button>
    )
  }

  return (
    <div className="absolute left-4 top-4 flex max-h-[calc(100%-2rem)] w-[310px] flex-col rounded-xl border border-hairline bg-panel shadow-lg">
      <div className="flex items-center justify-between border-b border-hairline px-3 py-2">
        <span className="text-[12.5px] font-medium text-ink">Assets</span>
        <div className="flex items-center gap-2">
          <span className="font-data text-[11px] text-mute">{itemCount} placed</span>
          <button onClick={() => { arm(null); setOpen(false) }} className="text-[13px] text-mute hover:text-ink">×</button>
        </div>
      </div>

      {armed && (
        <div className="border-b border-hairline bg-gold-wash px-3 py-2">
          <p className="text-[11.5px] text-ink">Click the floor to place</p>
          <p className="mt-0.5 truncate font-data text-[11px] text-brass">{armed}</p>
          <div className="mt-2 flex items-center gap-2">
            <span className="text-[11px] text-mute">rotation</span>
            <input
              type="range" min={0} max={345} step={15} value={rotation}
              onChange={(e) => setRotation(Number(e.target.value))}
              className="h-1 flex-1 accent-brass"
            />
            <span className="font-data w-9 text-[11px] text-ink">{rotation}°</span>
          </div>
          <button onClick={() => arm(null)} className="mt-1.5 text-[11px] text-mute hover:text-ink">cancel</button>
        </div>
      )}

      <div className="flex border-b border-hairline">
        {(['catalog', 'placed'] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`flex-1 px-3 py-1.5 text-[11.5px] capitalize transition-colors ${
              tab === t ? 'bg-inset text-ink' : 'text-mute hover:text-ink'
            }`}
          >
            {t}{t === 'placed' ? ` (${itemCount})` : ''}
          </button>
        ))}
      </div>

      {tab === 'placed' ? (
        <div className="min-h-0 flex-1 overflow-y-auto">
          {items.length === 0 ? (
            <p className="px-3 py-6 text-center text-[12px] text-mute">Nothing placed yet.</p>
          ) : items.map((it) => {
            const asset = getAsset(it.assetKey)
            const isSelected = selection?.kind === 'item' && selection.id === it.id
            return (
              <div
                key={it.id}
                className={`group flex items-center gap-2 border-b border-hairline px-3 py-2 last:border-b-0 ${
                  isSelected ? 'bg-gold-wash' : 'hover:bg-inset/60'
                }`}
              >
                <button
                  onClick={() => select({ kind: 'item', id: it.id })}
                  title="Select in the room"
                  className="min-w-0 flex-1 text-left"
                >
                  <span className="block truncate text-[12.5px] text-ink">{asset?.name ?? it.assetKey}</span>
                  <span className="block truncate font-data text-[10.5px] text-mute">
                    {it.position[0].toFixed(1)}, {it.position[1].toFixed(1)} m · {Math.round(it.rotation)}°
                  </span>
                </button>
                <button
                  onClick={() => deleteItem(it.id)}
                  title="Delete from the room"
                  className="shrink-0 rounded px-1.5 py-0.5 text-[12px] text-mute transition-colors hover:bg-inset hover:text-[#D64545]"
                >
                  ×
                </button>
              </div>
            )
          })}
        </div>
      ) : (
      <>
      <div className="border-b border-hairline px-3 py-2">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search assets…"
          className="w-full rounded-md border border-hairline bg-inset px-2 py-1 text-[12px] text-ink outline-none placeholder:text-mute focus:border-line"
        />
        <div className="mt-2 flex flex-wrap gap-1">
          <Chip active={cat === null} onClick={() => setCat(null)}>all</Chip>
          {categories.map((c) => (
            <Chip key={c} active={cat === c} onClick={() => setCat(cat === c ? null : c)}>{c}</Chip>
          ))}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {matched.length === 0 ? (
          <p className="px-3 py-6 text-center text-[12px] text-mute">Nothing matches.</p>
        ) : shown.map((a) => (
          <button
            key={a.key}
            onClick={() => arm(armed === a.key ? null : a.key)}
            // Start the GLB fetch on hover, before the piece is even armed. By the time the
            // pointer reaches the floor the mesh is usually decoded, which is the difference
            // between a placement that appears instantly and one that stalls.
            onPointerEnter={() => preloadAsset(a.key)}
            className={`flex w-full items-center gap-2 border-b border-hairline px-3 py-2 text-left transition-colors last:border-b-0 ${
              armed === a.key ? 'bg-gold-wash' : 'hover:bg-inset/60'
            }`}
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[12.5px] text-ink">{a.name}</span>
              <span className="block truncate font-data text-[10.5px] text-mute">
                {a.dimensions.width.toFixed(2)}×{a.dimensions.depth.toFixed(2)}×{a.dimensions.height.toFixed(2)} m
              </span>
            </span>
            <span className="shrink-0 text-right">
              {a.price_egp != null
                ? <span className="font-data text-[11px] text-ink">{fmtMoney(a.price_egp)}</span>
                : <span className="font-data text-[11px] text-mute">—</span>}
            </span>
          </button>
        ))}
      </div>
      </>
      )}

      <div className="flex items-center justify-between border-t border-hairline px-3 py-2">
        <span className="font-data text-[10.5px] text-mute">
          {tab === 'placed'
            ? `${itemCount} in the room · Del to remove`
            : matched.length > shown.length
              ? `${shown.length} of ${matched.length} — search to narrow`
              : `${matched.length} of ${assets.length}`}
        </span>
        <button onClick={copyLayout} className="text-[11.5px] text-brass hover:text-brass-deep">
          {copied ? 'copied ✓' : 'copy layout'}
        </button>
      </div>
    </div>
  )
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`rounded px-1.5 py-0.5 text-[10.5px] transition-colors ${
        active ? 'bg-ink text-white' : 'bg-inset text-ink-soft hover:text-ink'
      }`}
    >
      {children}
    </button>
  )
}
