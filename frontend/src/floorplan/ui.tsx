/** The few controls the two floor plan screens share. Sized for a thumb first. */
import type { ReactNode } from 'react'
import { ROOM_CATEGORIES, categoryLabel } from './plan'
import { INPUT } from './view'

export function PlanScreen({ title, onClose, canvas, panel, footer }: {
  title: string; onClose: () => void; canvas: ReactNode; panel: ReactNode; footer: ReactNode
}) {
  return (
    <div className="fixed inset-0 z-50 flex h-dvh flex-col bg-ground text-ink" role="dialog" aria-modal="true" aria-label={title}>
      <header className="flex items-center justify-between border-b border-hairline bg-panel px-4 py-2">
        <h1 className="text-[16px] font-semibold tracking-tight">{title}</h1>
        <button onClick={onClose} className="h-10 rounded-lg px-3 text-[13px] text-ink-soft hover:bg-inset">Cancel</button>
      </header>
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <div className="min-h-0 flex-1 p-2 md:p-4">{canvas}</div>
        <aside className="max-h-[44dvh] shrink-0 overflow-y-auto border-t border-hairline bg-panel p-4 md:max-h-none md:w-[320px] md:border-l md:border-t-0">{panel}</aside>
      </div>
      <footer className="flex items-center justify-between gap-3 border-t border-hairline bg-panel px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3">{footer}</footer>
    </div>
  )
}

export function Chip({ active, onClick, children }: { active?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={`h-10 shrink-0 rounded-lg border px-3 text-[13px] transition-colors md:h-8 md:text-[12px] ${active ? 'border-brass bg-gold-wash text-ink' : 'border-hairline bg-panel text-ink-soft hover:border-line hover:text-ink'}`}
    >
      {children}
    </button>
  )
}

export function PrimaryButton({ onClick, disabled, children }: { onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button onClick={onClick} disabled={disabled} className="h-11 shrink-0 rounded-lg bg-brass px-5 text-[14px] font-semibold text-white transition-colors hover:bg-brass-deep disabled:opacity-50">
      {children}
    </button>
  )
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[12px] text-mute">{label}</span>
      {children}
    </label>
  )
}

/** A number typed in metres. Commits on blur or Enter, so half-typed values never move a wall. */
export function Metres({ label, value, min, max, onCommit }: { label: string; value: number; min: number; max: number; onCommit: (v: number) => void }) {
  return (
    <Field label={label}>
      <input
        key={value}
        type="text"
        inputMode="decimal"
        aria-label={label}
        defaultValue={value.toFixed(2)}
        onBlur={(e) => {
          const v = Number(e.target.value.replace(',', '.'))
          if (Number.isFinite(v) && v >= min && v <= max) { if (Math.abs(v - value) > 0.004) onCommit(v) } else e.target.value = value.toFixed(2)
        }}
        onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
        className={`${INPUT} font-data`}
      />
    </Field>
  )
}

export function RoomFields({ name, category, onChange }: { name: string; category: string; onChange: (p: { name?: string; category?: string }) => void }) {
  return (
    <>
      <Field label="Room name">
        <input value={name} maxLength={48} onChange={(e) => onChange({ name: e.target.value })} className={INPUT} />
      </Field>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {ROOM_CATEGORIES.map((c) => <Chip key={c} active={category === c} onClick={() => onChange({ category: c })}>{categoryLabel(c)}</Chip>)}
      </div>
    </>
  )
}
