/**
 * Catalog tab — browse the scraped price book: every real product Wright has prices for,
 * across the Egyptian retailers. Thumbnails hotlink the retailers' own CDNs (verified to
 * allow it); a broken link just hides the image and leaves the card intact. Search + filter
 * client-side over the whole set (a few thousand rows), rendered incrementally so the DOM
 * stays light. Click a card to open the product on the retailer's site.
 *
 * This is a browse-and-reference surface, not a mutator — nothing here touches the scene.
 */
import { useEffect, useMemo, useState } from 'react'
import { fetchCatalog, type Catalog, type CatalogRow } from './catalog'

const PAGE = 60 // cards revealed per "Show more"

type Sort = 'price_desc' | 'price_asc' | 'title_asc'

function fmtPrice(row: CatalogRow): string {
  if (row.price == null) return '—'
  const n = Math.round(row.price).toLocaleString('en-US')
  return row.unit === 'm2' ? `EGP ${n}/m²` : `EGP ${n}`
}

export default function CatalogTab() {
  const [data, setData] = useState<Catalog | null>(null)
  const [error, setError] = useState(false)

  const [q, setQ] = useState('')
  const [retailer, setRetailer] = useState('')
  const [category, setCategory] = useState('')
  const [stock, setStock] = useState('')
  const [sort, setSort] = useState<Sort>('price_desc')
  const [visible, setVisible] = useState(PAGE)

  useEffect(() => {
    let live = true
    fetchCatalog()
      .then((d) => { if (live) setData(d) })
      .catch(() => { if (live) setError(true) })
    return () => { live = false }
  }, [])

  const categories = useMemo(() => {
    if (!data) return []
    return [...new Set(data.rows.map((r) => r.category).filter(Boolean))].sort((a, b) => a.localeCompare(b))
  }, [data])

  const filtered = useMemo(() => {
    if (!data) return []
    const needle = q.trim().toLowerCase()
    const rows = data.rows.filter((r) => {
      if (retailer && r.retailer !== retailer) return false
      if (category && r.category !== category) return false
      if (stock === 'in_stock' && r.availability !== 'in_stock') return false
      if (stock === 'out_of_stock' && r.availability !== 'out_of_stock') return false
      if (stock === 'unknown' && r.availability) return false
      if (needle) {
        const hay = `${r.title} ${r.brand ?? ''} ${r.category}`.toLowerCase()
        if (!hay.includes(needle)) return false
      }
      return true
    })
    rows.sort((a, b) => {
      if (sort === 'title_asc') return a.title.localeCompare(b.title)
      const x = a.price ?? -Infinity
      const y = b.price ?? -Infinity
      return sort === 'price_desc' ? y - x : x - y
    })
    return rows
  }, [data, q, retailer, category, stock, sort])

  // Any filter change resets the reveal window back to the first page.
  useEffect(() => { setVisible(PAGE) }, [q, retailer, category, stock, sort])

  if (error) {
    return (
      <div className="flex h-full items-center justify-center bg-ground">
        <div className="text-center">
          <p className="text-[14px] text-ink-soft">Couldn't load the catalog.</p>
          <p className="mt-1 text-[12.5px] text-mute">Is the backend running? Prices come from the offline scrape.</p>
        </div>
      </div>
    )
  }

  if (!data) {
    return (
      <div className="flex h-full items-center justify-center bg-ground">
        <p className="text-[13px] text-mute">Loading catalog…</p>
      </div>
    )
  }

  const total = data.rows.length
  const priced = data.retailers.reduce((n, r) => n + r.priced, 0)
  const scrapedAt = data.retailers.map((r) => r.scraped_at).filter(Boolean).sort().pop()
  const shown = filtered.slice(0, visible)

  return (
    <div className="h-full overflow-y-auto bg-ground">
      <div className="mx-auto max-w-[1180px] px-8 py-9">
        <header className="border-b border-hairline pb-6">
          <h1 className="text-[22px] font-medium tracking-tight text-ink">Catalog</h1>
          <p className="mt-1 text-[13px] text-mute">
            {total.toLocaleString()} real products from {data.retailers.length} Egyptian retailers ·{' '}
            {priced.toLocaleString()} priced
            {scrapedAt ? <> · <span className="font-data">scraped {scrapedAt.slice(0, 10)}</span></> : null}
          </p>
        </header>

        {/* Controls */}
        <div className="sticky top-0 z-10 -mx-8 mb-6 flex flex-wrap items-center gap-2 bg-ground/95 px-8 py-4 backdrop-blur">
          <div className="relative min-w-[200px] flex-1">
            <svg className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-mute" width="14" height="14" viewBox="0 0 15 15" fill="none">
              <circle cx="6.5" cy="6.5" r="4.5" stroke="currentColor" strokeWidth="1.3" />
              <path d="M10 10l3 3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
            </svg>
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              type="search"
              placeholder="Search products, brands…"
              className="w-full rounded-lg border border-line bg-panel py-2 pl-9 pr-3 text-[13px] text-ink outline-none placeholder:text-mute focus:border-brass"
            />
          </div>
          <Select value={retailer} onChange={setRetailer}>
            <option value="">All retailers</option>
            {data.retailers.map((r) => (
              <option key={r.id} value={r.id}>{r.name}</option>
            ))}
          </Select>
          <Select value={category} onChange={setCategory}>
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </Select>
          <Select value={stock} onChange={setStock}>
            <option value="">All stock</option>
            <option value="in_stock">In stock</option>
            <option value="out_of_stock">Out of stock</option>
            <option value="unknown">Unknown</option>
          </Select>
          <Select value={sort} onChange={(v) => setSort(v as Sort)}>
            <option value="price_desc">Price high → low</option>
            <option value="price_asc">Price low → high</option>
            <option value="title_asc">Name A → Z</option>
          </Select>
          <span className="ml-auto whitespace-nowrap font-data text-[12px] text-mute">
            {filtered.length.toLocaleString()} / {total.toLocaleString()}
          </span>
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line bg-panel/50 px-6 py-16 text-center">
            <p className="text-[14px] text-ink-soft">No products match these filters.</p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              {shown.map((r, i) => (
                <ProductCard key={`${r.url}-${i}`} row={r} />
              ))}
            </div>
            {visible < filtered.length && (
              <div className="mt-8 flex justify-center">
                <button
                  onClick={() => setVisible((v) => v + PAGE * 2)}
                  className="rounded-lg border border-line bg-panel px-4 py-2 text-[12.5px] text-ink-soft transition-colors hover:border-brass hover:text-ink"
                >
                  Show more · {(filtered.length - visible).toLocaleString()} left
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}

function ProductCard({ row }: { row: CatalogRow }) {
  return (
    <a
      href={row.url}
      target="_blank"
      rel="noopener noreferrer"
      title={row.title}
      className="group flex flex-col overflow-hidden rounded-xl border border-hairline bg-panel transition-colors hover:border-line"
    >
      <div className="relative aspect-square w-full overflow-hidden bg-inset">
        {row.image ? (
          <img
            src={row.image}
            alt={row.title}
            loading="lazy"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
            onError={(e) => { e.currentTarget.style.visibility = 'hidden' }}
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-[11px] text-mute">no image</div>
        )}
        {row.availability === 'out_of_stock' && (
          <span className="absolute right-2 top-2 rounded bg-ink/75 px-1.5 py-0.5 text-[9.5px] font-medium uppercase tracking-wide text-white">
            Out
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-1 px-2.5 py-2.5">
        <div className="line-clamp-2 text-[12px] leading-snug text-ink">{row.title}</div>
        <div className="mt-auto flex items-center justify-between pt-1">
          <span className="font-data text-[12px] text-ink">{fmtPrice(row)}</span>
          <span className="truncate pl-2 text-[10.5px] text-mute">{row.retailerName}</span>
        </div>
      </div>
    </a>
  )
}

function Select({
  value,
  onChange,
  children,
}: {
  value: string
  onChange: (v: string) => void
  children: React.ReactNode
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="rounded-lg border border-line bg-panel py-2 pl-2.5 pr-7 text-[12.5px] text-ink outline-none focus:border-brass"
    >
      {children}
    </select>
  )
}
