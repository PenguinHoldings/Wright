/**
 * ShopDrawer — the scene's bill of materials. A slide-over listing every placed item with its
 * best buyable match (curated SKU if mapped, else the top free-search result), so a designer
 * can hand a client "here's the room, here's where to buy it." This is also the "furnish this
 * unit" cart the Nawy GTM wants.
 *
 * Free search carries no structured price, so a running total only appears once enough rows
 * have a known price (curated SKUs); otherwise rows read "Price on site". Each row resolves
 * through the same localStorage-memoized fetch, so opening the drawer after browsing is cheap.
 */
import { useScene } from '../scene/store'
import { useSelection } from '../scene/selection'
import { getAsset } from '../scene/asset-catalog'
import type { ItemNode } from '../scene/types'
import { useSources } from './useSources'
import { useShopDrawer } from './shop-drawer-store'

export default function ShopDrawer() {
  const open = useShopDrawer((s) => s.open)
  const close = useShopDrawer((s) => s.close)
  const items = useScene((s) => s.scene.items)

  if (!open) return null

  return (
    <div className="absolute right-0 top-0 z-30 flex h-full w-[360px] flex-col border-l border-wright-border bg-wright-surface/97 shadow-2xl backdrop-blur">
      <header className="flex items-center justify-between border-b border-wright-border px-4 py-3.5">
        <div>
          <div className="text-[10px] uppercase tracking-widest text-wright-gray">Bill of materials</div>
          <div className="text-sm font-medium text-wright-white">Shop this scene</div>
        </div>
        <button onClick={close} className="rounded-full px-2 py-0.5 text-sm text-wright-gray hover:text-wright-white" aria-label="Close">✕</button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
        {items.length === 0 ? (
          <p className="px-1 py-6 text-center text-[11px] text-wright-gray">Nothing placed yet. Add furniture to build a shopping list.</p>
        ) : (
          <div className="flex flex-col gap-1.5">
            {items.map((it) => <ShopRow key={it.id} item={it} />)}
          </div>
        )}
      </div>

      <footer className="border-t border-wright-border px-4 py-3 text-[10px] leading-relaxed text-wright-gray/70">
        Matches are sourced live and may vary. Curated picks open the intended product; others
        open the closest match found.
      </footer>
    </div>
  )
}

function ShopRow({ item }: { item: ItemNode }) {
  const select = useSelection((s) => s.select)
  const { result, loading } = useSources({ kind: 'item', assetKey: item.assetKey })
  const asset = getAsset(item.assetKey)
  const name = asset?.name ?? item.assetKey
  const best = result?.exact[0] ?? result?.similar[0]

  return (
    <button
      onClick={() => select({ kind: 'item', id: item.id })}
      className="group flex items-center gap-3 rounded-lg border border-transparent px-2 py-2 text-left transition-colors hover:border-wright-border hover:bg-wright-black/30"
    >
      <div className="h-12 w-12 shrink-0 overflow-hidden rounded-md bg-wright-black/50 ring-1 ring-wright-border">
        {best?.image && (
          <img
            src={best.image}
            alt={name}
            loading="lazy"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
            onError={(e) => { (e.currentTarget.style.visibility = 'hidden') }}
          />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[12px] text-wright-white/90">{name}</div>
        <div className="truncate text-[10px] uppercase tracking-wider text-wright-gray">
          {loading ? 'Finding…' : best ? best.retailer : 'No match'}
        </div>
      </div>
      <div className="shrink-0 text-right">
        <div className="text-[11px] text-wright-white/80">{best?.price ?? (best ? 'Price on site' : '—')}</div>
        {best && (
          <a
            href={best.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="text-[10px] text-wright-accent opacity-0 transition-opacity group-hover:opacity-100"
          >
            View →
          </a>
        )}
      </div>
    </button>
  )
}
