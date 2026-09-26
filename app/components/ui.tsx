'use client'

import { X } from 'lucide-react'
import { useEffect, type ReactNode } from 'react'

/** Bottom sheet on phones, right-anchored panel on desktop. One at a time. */
export function Sheet({ open, onClose, title, subtitle, children, testId }: {
  open: boolean
  onClose: () => void
  title: ReactNode
  subtitle?: ReactNode
  children: ReactNode
  testId?: string
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="pointer-events-none fixed inset-0 z-40 flex items-end md:items-stretch md:justify-end">
      <button aria-label="Close" onClick={onClose} className="pointer-events-auto absolute inset-0 bg-ink/10 md:hidden" />
      <section
        data-testid={testId}
        role="dialog"
        aria-label={typeof title === 'string' ? title : undefined}
        className="sheet-in pointer-events-auto relative max-h-[78dvh] w-full overflow-hidden rounded-t-3xl bg-panel shadow-[0_-12px_40px_rgba(28,27,25,0.12)] md:m-3 md:max-h-none md:w-[400px] md:rounded-3xl md:shadow-[0_12px_48px_rgba(28,27,25,0.14)]"
      >
        <div className="mx-auto mt-2.5 h-1 w-9 rounded-full bg-hairline md:hidden" />
        <header className="flex items-start gap-3 px-5 pb-3 pt-3 md:pt-5">
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-[15px] font-semibold tracking-[-0.01em] text-ink">{title}</h2>
            {subtitle && <p className="mt-0.5 truncate text-[12.5px] text-mute">{subtitle}</p>}
          </div>
          <button onClick={onClose} aria-label="Close" className="-mr-1 grid h-8 w-8 place-items-center rounded-full text-mute hover:bg-inset hover:text-ink">
            <X className="h-4 w-4" />
          </button>
        </header>
        <div className="max-h-[calc(78dvh-64px)] overflow-y-auto px-5 pb-[max(20px,env(safe-area-inset-bottom))] md:max-h-[calc(100dvh-100px)]">
          {children}
        </div>
      </section>
    </div>
  )
}

export function Chip({ active, onClick, children, testId }: { active?: boolean; onClick?: () => void; children: ReactNode; testId?: string }) {
  return (
    <button
      data-testid={testId}
      onClick={onClick}
      aria-pressed={active}
      className={`h-9 flex-none whitespace-nowrap rounded-full px-3.5 text-[13px] transition-colors ${
        active ? 'bg-ink text-panel' : 'bg-panel text-ink-soft shadow-[inset_0_0_0_1px_var(--color-hairline)] hover:text-ink'
      }`}
    >
      {children}
    </button>
  )
}

export function Swatches({ colors, className = '' }: { colors: string[]; className?: string }) {
  return (
    <span className={`flex overflow-hidden rounded-full shadow-[inset_0_0_0_1px_rgba(0,0,0,0.06)] ${className}`}>
      {colors.map((c, i) => <span key={i} className="h-full flex-1" style={{ background: c }} />)}
    </span>
  )
}
