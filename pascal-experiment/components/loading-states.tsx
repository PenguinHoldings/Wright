'use client'

import { Box } from 'lucide-react'

export function EditorBootScreen({ message = 'Opening your project' }: { message?: string }) {
  return (
    <main className="fixed inset-0 z-[120] grid place-items-center bg-ground text-ink" aria-busy="true" aria-live="polite">
      <div className="w-[min(360px,calc(100vw-48px))]">
        <div className="flex items-center gap-2.5">
          <span className="grid h-7 w-7 place-items-center rounded-md border border-line bg-panel text-brass shadow-hairline">
            <Box className="h-3.5 w-3.5" strokeWidth={1.7} />
          </span>
          <span className="text-[13px] font-semibold tracking-[-0.01em]">Wright</span>
          <span className="text-[11px] text-mute">Pascal workspace</span>
        </div>

        <div className="plan-trace relative mt-7 h-32 overflow-hidden rounded-xl border border-hairline bg-panel shadow-hairline" aria-hidden="true">
          <svg viewBox="0 0 320 128" className="absolute inset-0 h-full w-full text-line">
            <path d="M38 24h108v33h58V24h77v79h-92V83h-45v20H38z" fill="none" stroke="currentColor" strokeWidth="1.5" />
            <path d="M146 24v79M204 24v59M38 57h108M191 83h92" fill="none" stroke="currentColor" strokeWidth="1" />
            <path d="M76 57v-13m0 0a13 13 0 0 1 13 13M234 83V68m0 0a15 15 0 0 1 15 15" fill="none" stroke="currentColor" strokeWidth="1" />
          </svg>
          <div className="plan-scan absolute inset-y-0 w-px bg-brass/70 shadow-[0_0_18px_3px_rgba(140,111,74,0.22)]" />
        </div>

        <div className="mt-4 flex items-center justify-between gap-4">
          <p className="text-[12px] text-ink-soft">{message}</p>
          <span className="font-data text-[10px] uppercase tracking-[0.08em] text-mute">Preparing 3D</span>
        </div>
        <div className="mt-2 h-px overflow-hidden bg-hairline">
          <div className="load-line h-full bg-brass" />
        </div>
      </div>
    </main>
  )
}

export function PanelSkeleton({ label = 'Loading view' }: { label?: string }) {
  return (
    <div className="absolute inset-0 z-20 bg-ground px-6 py-6" aria-busy="true" aria-label={label}>
      <div className="mx-auto max-w-6xl">
        <div className="h-5 w-36 animate-pulse rounded bg-inset" />
        <div className="mt-2 h-3 w-64 animate-pulse rounded bg-inset" />
        <div className="mt-7 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <div key={index} className="h-28 animate-pulse rounded-xl border border-hairline bg-panel" style={{ animationDelay: `${index * 55}ms` }} />
          ))}
        </div>
      </div>
    </div>
  )
}

