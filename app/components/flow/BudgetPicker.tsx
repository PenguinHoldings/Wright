'use client'

import {
  GRADES, GRADE_LABEL, compile, defaultDesign, entry, fitBudget, look as getLook, plan as getPlan, householdDesign, setTaste, styleSummary, tasteDesign,
  type Design, type FitResult, type Grade, type Household, type Member, type Profile,
} from '@wright/engine'
import { Loader2 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useState } from 'react'
import { egp, useDesign } from '@/lib/design-store'
import { track } from '@/lib/analytics'
import Warm3D from '@/components/Warm3D'
import { forgetCurrentProject } from '@/lib/projects'
import { withDraft } from '@/lib/draft-store'

/** Grade or budget for a design — from a ready-made look, or from a taste profile. */
export interface HouseholdChoice { members: [Member, Member]; mode: Household['mode']; rooms?: Record<string, 0 | 1>; shared?: Profile | null }

export default function BudgetPicker({ planId, lookId, taste, household }: { planId: string; lookId?: string; taste?: Profile; household?: HouseholdChoice }) {
  const router = useRouter()
  const plan = getPlan(planId)
  const make = useMemo(() => (g: Grade): Design => {
    if (household) {
      const d = householdDesign(planId, household.members, household.mode, g, household.rooms)
      // A tie-break round refined the blend together: that refined profile leads.
      return household.shared ? setTaste(d, household.shared) : d
    }
    return taste ? tasteDesign(planId, taste, g) : defaultDesign(planId, lookId, g)
  }, [planId, lookId, taste, household])
  // A drawn plan travels inside the design, so it saves, shares and reopens whole.
  const build0 = (g: Grade) => withDraft(make(g))
  const styleName = useMemo(() => (taste ? styleSummary(make('super_lux')).name : getLook(lookId ?? make('super_lux').look).name), [taste, lookId, make])
  const byGrade = useMemo(() => new Map(GRADES.map((g) => {
    const c = compile(make(g))
    const floor = c.resolved.rooms.find((r) => r.room.type === 'reception')?.finishes.floor
    const sofa = c.resolved.rooms.find((r) => r.room.type === 'reception')?.furniture.sofa
    return [g, { total: c.bom.total, floor: floor?.name, sofa: sofa ? entry(sofa.id).name : undefined }]
  })), [make])
  const min = Math.round(byGrade.get('lux')!.total / 50_000) * 50_000
  const max = Math.round((byGrade.get('ultra_super_lux')!.total * 1.05) / 50_000) * 50_000

  const [mode, setMode] = useState<'grade' | 'budget'>('grade')
  const [grade, setGrade] = useState<Grade>('super_lux')
  const [budget, setBudget] = useState(() => Math.round(byGrade.get('super_lux')!.total / 50_000) * 50_000)
  const [fit, setFit] = useState<FitResult | null>(null)

  useEffect(() => {
    if (mode !== 'budget') return
    const t = setTimeout(() => setFit(fitBudget(make('lux'), budget)), 250)
    return () => clearTimeout(t)
  }, [mode, budget, make])

  // The design this choice builds, fetched ahead: its models and textures are in the browser by the
  // time Build is pressed (skipped for anyone saving data; restarted when the grade changes).
  useEffect(() => {
    if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return
    const t = setTimeout(() => {
      const d = mode === 'budget' && fit ? fit.design : withDraft(make(grade))
      void import('@/viewer/warm').then((m) => m.warmScene(compile(d).scene)).catch(() => {})
    }, 1500)
    return () => clearTimeout(t)
  }, [grade, mode, fit, make])
  const [going, setGoing] = useState(false)
  const build = () => {
    setGoing(true)
    const s = useDesign.getState()
    let d: Design = build0(grade)
    if (mode === 'budget' && fit) d = withDraft(fit.design)
    // From a taste intake, the designer designs the home room by room: it opens on the empty reception.
    if (taste || household) d = { ...d, designer: true }
    forgetCurrentProject()
    s.open(d)
    const first = d.designer ? getPlan(d.plan).rooms.find((r) => r.type === 'reception') : undefined
    if (first) s.setView({ kind: 'room', roomId: first.id })
    track('design_built', { plan: planId, look: d.look, taste: !!taste, household: household?.mode ?? null, grade: d.grade, mode, total: Math.round(compile(d).bom.total) })
    router.push('/design')
  }

  const mix = fit ? summarizeMix(fit, plan.rooms) : null

  return (
    <section className="mx-auto max-w-4xl px-5 py-10">
      <h1 className="text-[26px] font-semibold tracking-[-0.02em] md:text-[34px]">How far do you want to go?</h1>
      <p className="mt-2 text-[15px] text-ink-soft">{styleName} in {household ? `${household.members[0].name} and ${household.members[1].name}'s` : 'your'} {plan.name.toLowerCase()}. {taste || household ? 'Totals include finishes, labour, services and an allowance for the furniture your designer will choose.' : 'Totals include finishes, furniture, labour and services.'}</p>

      <div className="mt-6 inline-flex rounded-full bg-inset p-1 text-[13px]">
        {(['grade', 'budget'] as const).map((m) => (
          <button key={m} data-testid={`mode-${m}`} onClick={() => setMode(m)} className={`h-9 rounded-full px-4 ${mode === m ? 'bg-panel shadow-sm' : 'text-mute'}`}>
            {m === 'grade' ? 'Pick a grade' : 'Set a budget'}
          </button>
        ))}
      </div>

      {mode === 'grade' ? (
        <ul className="mt-6 grid gap-3 md:grid-cols-3">
          {GRADES.map((g) => {
            const info = byGrade.get(g)!
            const active = g === grade
            return (
              <li key={g}>
                <button data-testid={`grade-${g}`} onClick={() => setGrade(g)} className={`h-full w-full rounded-3xl p-5 text-left ${active ? 'bg-ink text-panel' : 'bg-panel shadow-[inset_0_0_0_1px_var(--color-hairline)]'}`}>
                  <p className="text-[15px] font-semibold">{GRADE_LABEL[g]}</p>
                  <p className="tabular mt-1 text-[22px] font-semibold tracking-[-0.02em]">{egp(info.total)}</p>
                  <p className={`mt-3 text-[12.5px] leading-5 ${active ? 'text-panel/70' : 'text-mute'}`}>Floor: {info.floor}{!(taste || household) && <><br />Sofa: {info.sofa}</>}</p>
                </button>
              </li>
            )
          })}
        </ul>
      ) : (
        <div className="mt-6 rounded-3xl bg-panel p-6 shadow-[inset_0_0_0_1px_var(--color-hairline)]">
          <div className="flex items-baseline justify-between">
            <p className="text-[13px] text-mute">Budget</p>
            <p data-testid="budget-value" className="tabular text-[26px] font-semibold tracking-[-0.02em]">{egp(budget)}</p>
          </div>
          <input data-testid="budget-slider" type="range" min={min} max={max} step={50_000} value={budget} onChange={(e) => setBudget(+e.target.value)} className="mt-4 w-full accent-[var(--color-ink)]" />
          <div className="tabular mt-1 flex justify-between text-[12px] text-mute"><span>{egp(min)}</span><span>{egp(max)}</span></div>
          <p data-testid="budget-mix" className="mt-5 min-h-10 text-[13.5px] leading-5 text-ink-soft">{fit ? (fit.fits ? mix : fit.message) : 'Working it out…'}</p>
          {fit?.fits && <p className="tabular mt-1 text-[12.5px] text-mute">Lands at {egp(fit.total)}</p>}
        </div>
      )}

      <button data-testid="build" onClick={build} disabled={going || (mode === 'budget' && !fit?.fits)} className="mt-8 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-ink text-[15px] font-medium text-panel disabled:opacity-40 md:w-auto md:px-8">
        {going ? <><Loader2 className="h-4 w-4 animate-spin" />Opening your design…</> : 'Build my design'}
      </button>
      <Warm3D />
    </section>
  )
}

function summarizeMix(fit: FitResult, rooms: { id: string; name: string }[]): string {
  const groups = new Map<Grade, string[]>()
  for (const r of rooms) {
    if (r.id === 'corridor' || r.id === 'utility') continue
    const g = fit.grades[r.id] ?? 'lux'
    groups.set(g, [...(groups.get(g) ?? []), r.name])
  }
  const order: Grade[] = ['ultra_super_lux', 'super_lux', 'lux']
  const parts = order.filter((g) => groups.get(g)?.length).map((g) => {
    const names = groups.get(g)!
    return `${GRADE_LABEL[g]}: ${names.length > 4 ? `${names.slice(0, 3).join(', ')} and ${names.length - 3} more` : names.join(', ')}`
  })
  return parts.join(' · ')
}
