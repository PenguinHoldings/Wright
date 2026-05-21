/**
 * TraceBlock — renders the Resolver's reasoning trace (which waypoint it resolved, which
 * asset it chose, which mutation it applied). Makes the compiler legible to the designer.
 */
import type { TraceItem } from '../resolver/client'

const KIND_STYLE: Record<string, { dot: string; label: string }> = {
  resolved: { dot: 'bg-wright-accent', label: 'text-wright-accent' },
  asset: { dot: 'bg-sky-400/70', label: 'text-sky-300/80' },
  apply: { dot: 'bg-wright-white/60', label: 'text-wright-white/70' },
  info: { dot: 'bg-wright-gray', label: 'text-wright-gray' },
  error: { dot: 'bg-red-400', label: 'text-red-300' },
}

export default function TraceBlock({ items }: { items: TraceItem[] }) {
  if (!items.length) return null
  return (
    <div className="w-full rounded-xl border border-wright-border bg-wright-surface/40 px-3.5 py-3 font-mono text-[11px] leading-relaxed">
      {items.map((it, i) => {
        const style = KIND_STYLE[it.kind] ?? KIND_STYLE.info
        return (
          <div key={i} className="flex items-start gap-2.5">
            <span className={`mt-1.5 h-1 w-1 shrink-0 rounded-full ${style.dot}`} />
            <span className={`shrink-0 uppercase tracking-wider ${style.label}`}>{it.label}</span>
            <span className="text-wright-white/80 break-all">{it.value}</span>
          </div>
        )
      })}
    </div>
  )
}
