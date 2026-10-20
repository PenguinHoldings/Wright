'use client'

import { useDesign } from '@/lib/design-store'

/** Shown while a proposed change is previewed in 3D: compare, then keep or undo. */
export default function PreviewBar() {
  const preview = useDesign((s) => s.preview)
  const summary = useDesign((s) => s.previewSummary)
  const showBefore = useDesign((s) => s.showBefore)
  const setShowBefore = useDesign((s) => s.setShowBefore)
  const keep = useDesign((s) => s.keepPreview)
  const discard = useDesign((s) => s.discardPreview)
  if (!preview) return null
  return (
    <div data-testid="preview-bar" className="sheet-in absolute inset-x-4 top-16 z-30 mx-auto flex max-w-md items-center gap-2 rounded-xl bg-ground p-2 shadow-[0_8px_32px_rgba(28,27,25,0.14)]">
      <div className="plan-label flex rounded-lg border border-ink/20 p-1">
        <button data-testid="preview-before" onClick={() => setShowBefore(true)} className={`h-8 rounded-md px-2.5 ${showBefore ? 'bg-ink text-ground' : 'text-ink-soft'}`}>Before</button>
        <button data-testid="preview-after" onClick={() => setShowBefore(false)} className={`h-8 rounded-md px-2.5 ${!showBefore ? 'bg-ink text-ground' : 'text-ink-soft'}`}>After</button>
      </div>
      <p title={summary ?? undefined} className="min-w-0 flex-1 truncate text-[12.5px] text-ink-soft">{summary ?? 'Proposed change'}</p>
      <button data-testid="preview-undo" onClick={discard} className="plan-label h-9 px-2 text-ink-soft">Undo</button>
      <button data-testid="preview-keep" onClick={keep} className="h-9 rounded-lg bg-ink px-4 text-[14px] font-medium text-ground">Keep</button>
    </div>
  )
}
