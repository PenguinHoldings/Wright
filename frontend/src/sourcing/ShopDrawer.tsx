/**
 * ShopDrawer — the scene's bill. Two registers:
 *   FINISHES — computed quantities off the live scene IR (wall areas net of openings,
 *   floor polygons) priced against the graded finish catalog. This is the fit-out
 *   differentiator: every line is a measured quantity, not a vibe.
 *   FURNITURE — every placed item with its best buyable match (curated SKU or top
 *   free-search result).
 * A grade switch (economy/standard/premium) re-prices finishes live; the footer carries
 * the running total. Estimated prices read with a ~ until real quotes replace them.
 */
import { useScene } from '../scene/store'
import { useSelection } from '../scene/selection'
import { getAsset } from '../scene/asset-catalog'
import type { ItemNode } from '../scene/types'
import { useSources } from './useSources'
import { useShopDrawer } from './shop-drawer-store'
import { useBill } from './bill'
import { GRADES, finishesReady, fmtMoney, type Grade, type PricedLine } from './finishes'

export default function ShopDrawer() {
  const open = useShopDrawer((s) => s.open)
  const close = useShopDrawer((s) => s.close)
  const grade = useShopDrawer((s) => s.grade)
  const setGrade = useShopDrawer((s) => s.setGrade)
  const openSpec = useShopDrawer((s) => s.openSpec)
  const scene = useScene((s) => s.scene)
  const bill = useBill()

  if (!open) return null

  const priced = bill.finishes
  const unpriced = priced.filter((l) => l.cost == null).length

  return (
    <div className="absolute right-0 top-0 z-30 flex h-full w-[380px] flex-col border-l border-wright-border bg-wright-surface/97 shadow-2xl backdrop-blur">
      <header className="border-b border-wright-border px-4 py-3.5">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[10px] uppercase tracking-widest text-wright-gray">Bill of materials</div>
            <div className="text-sm font-medium text-wright-white">Shop this scene</div>
          </div>
          <button onClick={close} className="rounded-full px-2 py-0.5 text-sm text-wright-gray hover:text-wright-white" aria-label="Close">✕</button>
        </div>
        {/* Grade switch — re-prices every finish line live. */}
        <div className="mt-3 flex gap-1 rounded-full border border-wright-border bg-wright-black/40 p-0.5">
          {GRADES.map((g) => (
            <button
              key={g}
              onClick={() => setGrade(g as Grade)}
              className={`flex-1 rounded-full px-2 py-1 text-[10px] uppercase tracking-wider transition-colors ${
                grade === g ? 'bg-wright-accent text-wright-black' : 'text-wright-gray hover:text-wright-white'
              }`}
            >
              {g}
            </button>
          ))}
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
        <SectionLabel>Finishes</SectionLabel>
        {priced.length === 0 ? (
          <p className="px-1 py-4 text-center text-[11px] text-wright-gray">No surfaces yet.</p>
        ) : (
          <div className="mb-4 flex flex-col gap-1">
            {priced.map((l) => <FinishRow key={`${l.surfaces}:${l.material}`} line={l} />)}
            {!finishesReady() && <p className="px-1 py-1 text-[10px] text-wright-gray/70">Loading prices…</p>}
          </div>
        )}

        <SectionLabel>Furniture</SectionLabel>
        {scene.items.length === 0 ? (
          <p className="px-1 py-4 text-center text-[11px] text-wright-gray">Nothing placed yet. Add furniture to build a shopping list.</p>
        ) : (
          <div className="flex flex-col gap-1.5">
            {scene.items.map((it) => <ShopRow key={it.id} item={it} />)}
          </div>
        )}
      </div>

      <footer className="border-t border-wright-border px-4 py-3">
        <div className="flex flex-col gap-0.5">
          <div className="flex items-baseline justify-between text-[11px] text-wright-gray">
            <span>Finishes · {grade}</span>
            <span>{fmtMoney(bill.finishesTotal)}</span>
          </div>
          <div className="flex items-baseline justify-between text-[11px] text-wright-gray">
            <span>Furniture</span>
            <span>{fmtMoney(bill.furnitureTotal)}</span>
          </div>
          <div className="mt-1 flex items-baseline justify-between border-t border-wright-border/60 pt-1.5">
            <span className="text-[10px] uppercase tracking-widest text-wright-gray">Project total</span>
            <span className="text-sm font-medium text-wright-white">
              {bill.approx ? '~' : ''}{fmtMoney(bill.total)}
            </span>
          </div>
        </div>
        <button
          onClick={openSpec}
          className="mt-2.5 w-full rounded-lg border border-wright-border py-1.5 text-[11px] uppercase tracking-wider text-wright-gray transition-colors hover:border-wright-accent hover:text-wright-white"
        >
          Spec sheet →
        </button>
        <p className="mt-2 text-[10px] leading-relaxed text-wright-gray/70">
          {unpriced > 0 && `${unpriced} finish${unpriced === 1 ? '' : 'es'} not yet priced. `}
          Quantities are measured from the scene (paint by wall area net of openings, flooring
          by room area +10% waste). ~ marks estimated market prices pending real quotes.
          Furniture prices are per retailer listing.
        </p>
      </footer>
    </div>
  )
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <div className="mb-1.5 px-1 text-[10px] uppercase tracking-widest text-wright-gray">{children}</div>
}

function FinishRow({ line }: { line: PricedLine }) {
  return (
    <div className="rounded-lg border border-transparent px-2 py-1.5 transition-colors hover:border-wright-border hover:bg-wright-black/30">
      <div className="flex items-baseline justify-between gap-2">
        <span className="truncate text-[12px] capitalize text-wright-white/90">{line.material}</span>
        <span className="shrink-0 text-[11px] text-wright-white/80">
          {line.cost != null ? `${line.estimate ? '~' : ''}${fmtMoney(line.cost, line.currency)}` : '—'}
        </span>
      </div>
      <div className="flex items-baseline justify-between gap-2 text-[10px] text-wright-gray">
        <span className="truncate">{line.where} · {line.areaM2} m²{line.tier ? ` · ${line.tier.product}` : ''}</span>
        <span className="shrink-0">{line.qty} {line.unit}</span>
      </div>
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
