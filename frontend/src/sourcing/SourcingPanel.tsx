/**
 * SourcingPanel — the "buy this" dialog. Click a piece of furniture in the 3D view and this
 * floating card shows real, purchasable products: a curated "This piece" row (the intended
 * SKU, hidden while the catalog is empty) and a free-search "Shop similar" row. Mirrors the
 * MaterialPicker's visual language and corner; the two never co-exist (one panel per
 * selection kind).
 */
import { useScene } from '../scene/store'
import { useSelection } from '../scene/selection'
import { getAsset } from '../scene/asset-catalog'
import { useSources } from './useSources'
import ProductRow from './ProductRow'

export default function SourcingPanel() {
  const selection = useSelection((s) => s.selection)
  const clear = useSelection((s) => s.clear)
  const scene = useScene((s) => s.scene)

  const item = selection?.kind === 'item' ? scene.items.find((i) => i.id === selection.id) : undefined
  const { result, loading, error } = useSources(item ? { kind: 'item', assetKey: item.assetKey } : null)

  if (!item) return null
  const asset = getAsset(item.assetKey)
  const title = asset?.name ?? item.assetKey

  return (
    <div className="absolute left-5 top-5 w-[320px] rounded-2xl border border-wright-border bg-wright-surface/95 p-4 shadow-2xl backdrop-blur">
      <div className="mb-3 flex items-start justify-between">
        <div>
          <div className="text-[10px] uppercase tracking-widest text-wright-gray">Source</div>
          <div className="text-sm font-medium capitalize text-wright-white">{title}</div>
        </div>
        <button onClick={clear} className="rounded-full px-2 py-0.5 text-xs text-wright-gray hover:text-wright-white" aria-label="Close">✕</button>
      </div>

      {loading && <SkeletonRow />}

      {!loading && result && result.exact.length > 0 && (
        <Section label="This piece">
          <ProductRow items={result.exact} />
        </Section>
      )}

      {!loading && result && result.similar.length > 0 && (
        <Section label="Shop similar">
          <ProductRow items={result.similar} />
        </Section>
      )}

      {!loading && error && (
        <p className="py-3 text-[11px] leading-relaxed text-wright-gray">
          No matches right now. Search can rate-limit — close and reopen to retry.
        </p>
      )}
    </div>
  )
}

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="mb-3 last:mb-0">
      <div className="mb-1.5 text-[10px] uppercase tracking-widest text-wright-gray/80">{label}</div>
      {children}
    </div>
  )
}

function SkeletonRow() {
  return (
    <div className="flex gap-2 py-1">
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-[108px] w-[108px] shrink-0 animate-pulse rounded-lg bg-wright-black/40" />
      ))}
    </div>
  )
}
