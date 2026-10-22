'use client'

import { Search } from 'lucide-react'
import Link from 'next/link'
import { useMemo, useState } from 'react'
import { money, t, type Lang } from '@/lib/i18n'
import { PlanSvg, type OutlineRoom } from './ui'

export interface PickerItem {
  id: string; name: string; alt: string; developer: string; district: string; area: string; areaLabel: string
  handover: string; units: number | null; types: number; from: number; plan: OutlineRoom[]
}

/** Search or browse by area: compounds as cards with our drawing of their first unit. */
export default function Picker({ lang, items, areas }: { lang: Lang; items: PickerItem[]; areas: { id: string; label: string }[] }) {
  const [q, setQ] = useState('')
  const [area, setArea] = useState<string | null>(null)
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase()
    return items.filter((i) => (!area || i.area === area) && (!s || `${i.name} ${i.alt} ${i.developer} ${i.district}`.toLowerCase().includes(s)))
  }, [q, area, items])
  return (
    <>
      <label className="mt-5 flex h-14 items-center gap-3 rounded-full border border-rule px-5 shadow-[0_3px_12px_rgba(0,0,0,0.06)] focus-within:border-text">
        <Search className="h-[18px] w-[18px] shrink-0" />
        <input data-testid="compound-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t(lang, 'search')} className="h-full min-w-0 flex-1 bg-transparent text-[15.5px] outline-none placeholder:text-sub" />
      </label>
      <div className="no-scrollbar -mx-4 mt-4 flex gap-2 overflow-x-auto px-4">
        {[{ id: null as string | null, label: t(lang, 'allAreas') }, ...areas].map((a) => (
          <button key={a.id ?? 'all'} data-testid={`area-${a.id ?? 'all'}`} onClick={() => setArea(a.id)}
            className={`h-11 shrink-0 rounded-full border px-4 text-[14px] font-medium ${area === a.id ? 'border-brand bg-brand text-page' : 'border-rule hover:border-text'}`}>{a.label}</button>
        ))}
      </div>
      <ul className="mt-6 grid gap-6 sm:grid-cols-2">
        {shown.map((i) => (
          <li key={i.id}>
            <Link href={`/c/${i.id}`} data-testid={`compound-${i.id}`} className="block">
              <div className="blueprint grid aspect-[4/3] place-items-center rounded-2xl p-5"><PlanSvg rooms={i.plan} className="h-full w-full" /></div>
              <div className="mt-2.5 flex items-start justify-between gap-3">
                <p className="min-w-0 text-[15.5px] font-semibold leading-snug">{i.name}</p>
                <span className="shrink-0 rounded-full bg-wash px-2 py-0.5 text-[12px] font-medium">{t(lang, 'coreShell')}</span>
              </div>
              <p className="text-[14px] text-sub">{i.developer} · {i.areaLabel}</p>
              <p className="text-[14px] text-sub">{t(lang, 'handover')}: {i.handover}{i.units ? ` · ${t(lang, 'units', { n: i.units.toLocaleString('en-US') })}` : ''}</p>
              <p className="mt-1 text-[14px]">
                <span className="text-sub">{i.types === 1 ? t(lang, 'oneUnitType') : t(lang, 'unitTypes', { n: i.types })} · {t(lang, 'from')} </span>
                <bdi className="tabular font-semibold">{money(lang, i.from)}</bdi>
              </p>
            </Link>
          </li>
        ))}
      </ul>
      {!shown.length && <p className="mt-8 rounded-2xl bg-wash p-5 text-[14.5px] text-sub">{t(lang, 'noResults')}</p>}
    </>
  )
}
