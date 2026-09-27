'use client'

import { GRADES, GRADE_LABEL, LOOKS, describeHousehold, plan as getPlan, setGrade, totalOf, type Design } from '@wright/engine'
import Link from 'next/link'
import { useMemo } from 'react'
import { StyleCard } from '@/components/taste/TasteFlow'
import { Sheet, Swatches } from '@/components/ui'
import { egp, useDesign } from '@/lib/design-store'

/**
 * For a taste design: the style card with the three sliders (the whole home follows), the grade,
 * and a way back to a ready-made look.
 */
export default function TasteSheet({ design, onClose }: { design: Design; onClose: () => void }) {
  const setTaste = useDesign((s) => s.setTaste)
  const chooseGrade = useDesign((s) => s.setGrade)
  const chooseLook = useDesign((s) => s.setLook)
  const gradeTotals = useMemo(() => new Map(GRADES.map((g) => [g, totalOf(setGrade(design, g))])), [design])
  if (!design.taste) return null
  return (
    <Sheet open onClose={onClose} title="Your style" subtitle="Adjust it — the whole home follows" testId="taste-sheet">
      {design.household && <p data-testid="household-summary" className="mb-3 rounded-2xl bg-inset px-4 py-3 text-[13px] text-ink-soft">{describeHousehold(design.household, getPlan(design.plan))}</p>}
      <StyleCard planId={design.plan} profile={design.taste} onChange={setTaste} />
      <p className="mb-2 mt-5 text-[12px] font-medium uppercase tracking-[0.06em] text-mute">Grade</p>
      <div className="grid grid-cols-3 gap-2">
        {GRADES.map((g) => {
          const active = g === design.grade && Object.values(design.rooms).every((r) => !r.grade)
          return (
            <button key={g} data-testid="grade-option" data-grade={g} onClick={() => chooseGrade(g)} className={`rounded-2xl px-2 py-3 text-center ${active ? 'bg-ink text-panel' : 'shadow-[inset_0_0_0_1px_var(--color-hairline)] text-ink'}`}>
              <span className="block text-[13px] font-medium">{GRADE_LABEL[g]}</span>
              <span className={`tabular mt-0.5 block text-[11.5px] ${active ? 'text-panel/70' : 'text-mute'}`}>{egp(gradeTotals.get(g) ?? 0)}</span>
            </button>
          )
        })}
      </div>
      <p className="mb-2 mt-5 text-[12px] font-medium uppercase tracking-[0.06em] text-mute">Or a ready-made look</p>
      <div className="flex flex-wrap gap-2 pb-2">
        {LOOKS.map((l) => (
          <button key={l.id} data-testid="look-option" data-look-id={l.id} onClick={() => chooseLook(l.id)} className="flex items-center gap-2 rounded-full py-1.5 pl-1.5 pr-3 text-[12.5px] shadow-[inset_0_0_0_1px_var(--color-hairline)]">
            <Swatches colors={l.palette.slice(0, 4).map((p) => p.hex)} className="h-6 w-6" />{l.name}
          </button>
        ))}
      </div>
      <Link href={`/start/taste?plan=${design.plan}`} className="block pb-2 pt-3 text-[12.5px] text-mute underline underline-offset-2">Redo my taste</Link>
    </Sheet>
  )
}
