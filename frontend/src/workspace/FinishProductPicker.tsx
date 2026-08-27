/**
 * FinishProductPicker (pillar B.3) — bind a real, buyable tile/covering to a wall or floor
 * finish so the Bill prices that surface EXACTLY (measured area × the product's per-m² price)
 * instead of a graded market estimate. Mirrors ProductPicker (furniture), but filtered to
 * coverings and priced per m². Binding applies to the whole material group (the Bill groups
 * finishes by material name), via useScene.bindFinishProduct.
 */
import { useEffect, useMemo, useState } from 'react'
import { useScene } from '../scene/store'
import { useUndoStack } from '../scene/undo-stack'
import { fetchCatalog, type Catalog, type CatalogRow } from '../sourcing/catalog'

export default function FinishProductPicker({
  surfaces, material, hasBinding, onClose,
}: {
  surfaces: 'walls' | 'floors'
  material: string
  hasBinding: boolean
  onClose: () => void
}) {
  const [data, setData] = useState<Catalog | null>(null)
  const [error, setError] = useState(false)
  const [q, setQ] = useState(material)

  useEffect(() => {
    let live = true
    fetchCatalog().then((d) => { if (live) setData(d) }).catch(() => { if (live) setError(true) })
    return () => { live = false }
  }, [])

  const results = useMemo(() => {
    if (!data) return []
    const tokens = q.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length > 1)
    return data.rows
      // Coverings only, sold by m², with a real price — the honest bindable set for a surface.
      .filter((r) => r.category === 'tile' && r.price != null && r.image)
      .map((r) => {
        const hay = `${r.title} ${r.brand ?? ''}`.toLowerCase()
        let s = 0
        for (const t of tokens) if (hay.includes(t)) s += 1
        s += r.availability === 'in_stock' ? 0.3 : 0
        return { r, s }
      })
      .filter((x) => tokens.length === 0 || x.s > 0)
      .sort((a, b) => b.s - a.s)
      .slice(0, 60)
      .map((x) => x.r)
  }, [data, q])

  const bind = (row: CatalogRow) => {
    useUndoStack.getState().begin()
    useScene.getState().bindFinishProduct(surfaces, material, {
      title: row.title, price_egp: row.price, url: row.url,
      retailer: row.retailerName, image: row.image, unit: 'm²',
    })
    useUndoStack.getState().commit()
    onClose()
  }

  const clear = () => {
    useUndoStack.getState().begin()
    useScene.getState().bindFinishProduct(surfaces, material, undefined)
    useUndoStack.getState().commit()
    onClose()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/30 p-6" onClick={onClose}>
      <div
        className="flex max-h-[80vh] w-full max-w-[760px] flex-col rounded-2xl border border-hairline bg-panel shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-hairline px-5 py-4">
          <div>
            <div className="text-[11px] text-mute">Bind a real {surfaces === 'floors' ? 'floor' : 'wall'} finish · priced per m²</div>
            <div className="text-[14px] font-medium text-ink">{material}</div>
          </div>
          <button onClick={onClose} className="rounded-md px-2 py-0.5 text-[15px] text-mute hover:text-ink" aria-label="Close">✕</button>
        </div>

        <div className="border-b border-hairline px-5 py-3">
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            type="search"
            placeholder="Search real tiles…"
            className="w-full rounded-lg border border-line bg-ground px-3 py-2 text-[13px] text-ink outline-none placeholder:text-mute focus:border-brass"
          />
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {error ? (
            <p className="py-10 text-center text-[13px] text-mute">Couldn't load the catalog — is the backend running?</p>
          ) : !data ? (
            <p className="py-10 text-center text-[13px] text-mute">Loading tiles…</p>
          ) : results.length === 0 ? (
            <p className="py-10 text-center text-[13px] text-mute">No priced tiles match — try different words.</p>
          ) : (
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
              {results.map((r, i) => (
                <button
                  key={`${r.url}-${i}`}
                  onClick={() => bind(r)}
                  title={r.title}
                  className="group flex flex-col overflow-hidden rounded-xl border border-hairline bg-ground text-left transition-colors hover:border-brass"
                >
                  <div className="aspect-square w-full overflow-hidden bg-inset">
                    {r.image && (
                      <img
                        src={r.image}
                        alt={r.title}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                        onError={(e) => { e.currentTarget.style.visibility = 'hidden' }}
                      />
                    )}
                  </div>
                  <div className="flex flex-1 flex-col gap-1 px-2 py-2">
                    <div className="line-clamp-2 text-[11.5px] leading-snug text-ink">{r.title}</div>
                    <div className="mt-auto flex items-center justify-between pt-1">
                      <span className="font-data text-[11.5px] text-ink">
                        {r.price != null ? `EGP ${Math.round(r.price).toLocaleString('en-US')}/m²` : '—'}
                      </span>
                      <span className="truncate pl-1 text-[10px] text-mute">{r.retailerName}</span>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {hasBinding && (
          <div className="border-t border-hairline px-5 py-3 text-right">
            <button onClick={clear} className="text-[12px] text-mute transition-colors hover:text-ink">
              Remove bound tile
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
