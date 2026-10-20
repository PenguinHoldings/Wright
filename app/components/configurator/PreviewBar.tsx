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
    <div data-testid="preview-bar" className="sheet-in absolute inset-x-3 top-16 z-30 mx-auto md:right-[432px] flex max-w-md items-center gap-2 rounded-2xl bg-panel p-2 shadow-[0_8px_32px_rgba(28,27,25,0.14)]">
      <div className="flex rounded-full bg-inset p-1 text-[12.5px]">
        <button data-testid="preview-before" onClick={() => setShowBefore(true)} className={`h-8 rounded-full px-3 ${showBefore ? 'bg-panel shadow-sm' : 'text-mute'}`}>Before</button>
        <button data-testid="preview-after" onClick={() => setShowBefore(false)} className={`h-8 rounded-full px-3 ${!showBefore ? 'bg-panel shadow-sm' : 'text-mute'}`}>After</button>
      </div>
      <p title={summary ?? undefined} className="min-w-0 flex-1 truncate text-[12.5px] text-ink-soft">{summary ?? 'Proposed change'}</p>
      <button data-testid="preview-undo" onClick={discard} className="h-9 rounded-full px-3 text-[13px] text-mute hover:text-ink">Undo</button>
      <button data-testid="preview-keep" onClick={keep} className="h-9 rounded-full bg-ink px-4 text-[13px] font-medium text-panel">Keep</button>
    </div>
  )
}
