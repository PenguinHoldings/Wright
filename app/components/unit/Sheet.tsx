'use client'

import { X } from 'lucide-react'
import { useEffect } from 'react'

/** A bottom sheet: the page dims, the sheet rises, Escape or the backdrop closes it. */
export default function Sheet({ open, onClose, title, closeLabel, children, testid }: {
  open: boolean; onClose: () => void; title: string; closeLabel: string; children: React.ReactNode; testid?: string
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = overflow }
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={title} data-testid={testid}>
      <button aria-label={closeLabel} onClick={onClose} className="fade-in absolute inset-0 bg-black/40" />
      <div className="sheet-in relative flex max-h-[92dvh] w-full max-w-xl flex-col rounded-t-3xl bg-page shadow-xl sm:rounded-3xl">
        <div className="flex items-center gap-3 border-b border-rule px-5 py-3.5">
          <button onClick={onClose} aria-label={closeLabel} data-testid="sheet-close" className="grid h-11 w-11 place-items-center rounded-full hover:bg-wash"><X className="h-[18px] w-[18px]" /></button>
          <h2 className="min-w-0 flex-1 truncate text-center text-[16px] font-semibold">{title}</h2>
          <span className="w-9" />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-4">{children}</div>
      </div>
    </div>
  )
}
