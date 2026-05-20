export interface TraceItem {
  kind: 'resolved' | 'asset' | 'apply' | 'info' | 'error'
  label: string
  value: string
}

const kindColor: Record<string, string> = {
  resolved: 'text-wright-gray',
  asset:    'text-wright-accent',
  apply:    'text-emerald-400',
  info:     'text-wright-gray',
  error:    'text-red-400',
}

export default function TraceBlock({ items }: { items: TraceItem[] }) {
  if (!items.length) return null
  return (
    <div className="rounded-lg border border-wright-border bg-black/40 px-4 py-3 font-mono text-xs">
      {items.map((item, i) => (
        <div key={i} className="flex gap-2 leading-relaxed">
          <span className="shrink-0 text-wright-gray select-none">↳</span>
          <span className={`shrink-0 w-16 ${kindColor[item.kind] ?? 'text-wright-gray'}`}>
            {item.label}
          </span>
          <span className="text-wright-white/80 break-all">{item.value}</span>
        </div>
      ))}
    </div>
  )
}
