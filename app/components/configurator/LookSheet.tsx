'use client'

import { GRADES, GRADE_LABEL, LOOKS, setGrade, setLook, totalOf, type Design } from '@wright/engine'
import { Check } from 'lucide-react'
import { useMemo } from 'react'
import { Sheet, Swatches } from '@/components/ui'
import { egp, useDesign } from '@/lib/design-store'

export default function LookSheet({ design, onClose }: { design: Design; onClose: () => void }) {
  const chooseLook = useDesign((s) => s.setLook)
  const chooseGrade = useDesign((s) => s.setGrade)
  const lookTotals = useMemo(() => new Map(LOOKS.map((l) => [l.id, totalOf(setLook(design, l.id))])), [design])
  const gradeTotals = useMemo(() => new Map(GRADES.map((g) => [g, totalOf(setGrade(design, g))])), [design])

  return (
    <Sheet open onClose={onClose} title="Look and grade" subtitle="Everything updates in 3D" testId="look-sheet">
      <p className="mb-2 text-[12px] font-medium uppercase tracking-[0.06em] text-mute">Look</p>
      <ul className="space-y-2">
        {LOOKS.map((l) => {
          const active = l.id === design.look
          return (
            <li key={l.id}>
              <button
                data-testid="look-option"
                data-look-id={l.id}
                onClick={() => chooseLook(l.id)}
                className={`flex w-full items-center gap-3 rounded-2xl p-3 text-left ${active ? 'shadow-[inset_0_0_0_1.5px_var(--color-ink)]' : 'shadow-[inset_0_0_0_1px_var(--color-hairline)]'}`}
              >
                <Swatches colors={l.palette.slice(0, 5).map((p) => p.hex)} className="h-10 w-10 flex-none" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] font-medium text-ink">{l.name}</span>
                  <span className="block truncate text-[12px] text-mute">{l.subtitle}</span>
                </span>
                <span className="tabular text-[12px] text-ink-soft">{egp(lookTotals.get(l.id) ?? 0)}</span>
                {active && <Check className="h-4 w-4 text-ink" />}
              </button>
            </li>
          )
        })}
      </ul>
      <p className="mb-2 mt-5 text-[12px] font-medium uppercase tracking-[0.06em] text-mute">Grade</p>
      <div className="grid grid-cols-3 gap-2 pb-2">
        {GRADES.map((g) => {
          const active = g === design.grade && Object.values(design.rooms).every((r) => !r.grade)
          return (
            <button
              key={g}
              data-testid="grade-option"
              data-grade={g}
              onClick={() => chooseGrade(g)}
              className={`rounded-2xl px-2 py-3 text-center ${active ? 'bg-ink text-panel' : 'shadow-[inset_0_0_0_1px_var(--color-hairline)] text-ink'}`}
            >
              <span className="block text-[13px] font-medium">{GRADE_LABEL[g]}</span>
              <span className={`tabular mt-0.5 block text-[11.5px] ${active ? 'text-panel/70' : 'text-mute'}`}>{egp(gradeTotals.get(g) ?? 0)}</span>
            </button>
          )
        })}
      </div>
    </Sheet>
  )
}
