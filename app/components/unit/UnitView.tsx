'use client'

import { BadgeCheck, ChevronRight, HardHat, ListChecks, Ruler, Store } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import Track from '@/components/Track'
import { track } from '@/lib/analytics'
import { money, roomName, t, type Lang, type UIKey } from '@/lib/i18n'
import type { Spend } from '@wright/engine/unit-types'
import type { RoomCard, TierSummary } from '@/lib/units'
import LeadSheet from './LeadSheet'
import ShareButton from './ShareButton'
import { photo, photoFit, PlanSvg, TopBar, type OutlineRoom } from './ui'

type Tier = TierSummary['tier']
const CODE: Record<Tier, string> = { essential: 'e', comfort: 'c', premium: 'p' }
const SPLIT: { k: Spend; color: string }[] = [
  { k: 'shell', color: 'var(--color-text)' }, { k: 'furniture', color: 'var(--color-brand)' }, { k: 'lighting', color: '#8fa9f0' },
  { k: 'climate', color: '#7cc8d3' }, { k: 'labour', color: '#c9d1e0' },
]

export interface UnitViewProps {
  lang: Lang
  compound: { id: string; name: string }
  unit: { id: string; name: string; meta: string }
  outline: OutlineRoom[]
  excluded: string[]
  summaries: TierSummary[]
  tier: Tier
  s: string
  shared: boolean
  checked: [string, string][]
  source: { url: string; publisher: string; retrieved: string }
  area: number
  /** Open the quotes sheet at once (the receipt's "Get 3 quotes on this list" links here). */
  openLead?: boolean
}

export default function UnitView(p: UnitViewProps) {
  const { lang } = p
  const [tier, setTier] = useState<Tier>(p.tier)
  const [s, setS] = useState(p.s)
  const [lead, setLead] = useState(!!p.openLead)
  const sum = p.summaries.find((x) => x.tier === tier)!
  const totals = sum.totals
  const base = `/c/${p.compound.id}/${p.unit.id}`
  const query = new URLSearchParams({ t: CODE[tier], ...(s ? { s } : {}) }).toString()
  const props = { compound: p.compound.id, unit: p.unit.id }

  useEffect(() => {
    const q = new URLSearchParams(window.location.search)
    q.set('t', CODE[tier])
    if (s) q.set('s', s); else q.delete('s')
    q.delete('lang')
    window.history.replaceState(null, '', `${window.location.pathname}?${q}`)
  }, [tier, s])

  const pickTier = (x: Tier) => {
    if (x === tier) return
    setTier(x)
    setS('') // swaps belong to the tier they were made in
    track('tier_change', { ...props, tier: x, lang })
  }
  const booked = new Set(sum.rooms.map((r) => r.id))
  const roomHref = (id: string) => `${base}/${id}?${query}${p.shared ? '&shared=1' : ''}`

  return (
    <main className="min-h-dvh bg-page pb-28 text-text">
      <Track name="unit_view" props={{ ...props, lang }} />
      {p.shared && <Track name="share_open" props={{ ...props, lang }} />}
      <TopBar lang={lang} back={`/c/${p.compound.id}`} right={<ShareButton lang={lang} path={base} query={{ t: CODE[tier], s }} props={props} />} />
      {p.shared && (
        <div className="border-b border-rule bg-wash">
          <p className="mx-auto max-w-3xl px-4 py-2.5 text-[13.5px] font-medium">{t(lang, 'sharedPlan')}</p>
        </div>
      )}
      <section className="mx-auto max-w-3xl px-4 pt-5">
        <p className="text-[13.5px] text-sub">{p.compound.name}</p>
        <h1 className="mt-0.5 text-[24px] font-semibold leading-tight tracking-[-0.02em]">{p.unit.name}</h1>
        <p className="mt-1 text-[14px] text-sub">{p.unit.meta}</p>

        {/* The trust strip (Airbnb's rating · Guest favourite · reviews): how many decisions, all real, from how many stores. */}
        <div data-testid="trust-strip" className="mt-4 grid grid-cols-3 items-center rounded-2xl border border-rule py-3 text-center">
          <div><p className="tabular text-[18px] font-semibold leading-tight">{totals.decisions}</p><p className="text-[12px] text-sub">{t(lang, 'tr_decisions')}</p></div>
          <div className="flex flex-col items-center border-x border-rule px-1">
            <BadgeCheck className="h-6 w-6 text-brand" strokeWidth={1.75} />
            <p className="text-[12.5px] font-semibold leading-tight">{t(lang, 'tr_real')}</p>
          </div>
          <div><p className="tabular text-[18px] font-semibold leading-tight">{p.checked.length}</p><p className="text-[12px] text-sub">{t(lang, 'tr_stores')}</p></div>
        </div>

        <div className="blueprint mt-5 rounded-2xl border border-rule p-4">
          <PlanSvg rooms={p.outline} booked={booked} href={roomHref} label={(r) => roomName(lang, r.name, r.type)} className="max-h-[300px] w-full" />
          <p className="mt-2 text-[12px] text-sub">{t(lang, 'approxPlan')} {t(lang, 'planFrom', { publisher: p.source.publisher })} · <a href={p.source.url} target="_blank" rel="noreferrer" className="underline">{t(lang, 'sourceLabel')}</a></p>
        </div>

        <div role="tablist" className="mt-6 grid grid-cols-3 gap-1 rounded-full bg-wash p-1">
          {p.summaries.map((x) => (
            <button key={x.tier} role="tab" aria-selected={x.tier === tier} data-testid={`tier-${x.tier}`} onClick={() => pickTier(x.tier)}
              className={`h-11 rounded-full text-[14.5px] font-semibold transition ${x.tier === tier ? 'bg-page text-brand shadow-[0_1px_4px_rgba(27,37,64,0.14)]' : 'text-sub'}`}>
              {t(lang, `tier_${x.tier}` as UIKey)}
            </button>
          ))}
        </div>
        <p className="mt-2 text-center text-[13px] text-sub">{t(lang, `tierLine_${tier}` as UIKey)}</p>

        <div className="mt-5">
          <div className="flex items-center justify-between gap-3">
            <p className="text-[13.5px] text-sub">{t(lang, 'total')}</p>
            {p.checked.length > 0 && <span className="stamp">{t(lang, 'stampChecked', { date: [...p.checked].map(([, d]) => d).sort()[0]! })}</span>}
          </div>
          <p data-testid="unit-total" className="text-[34px] font-semibold leading-tight tracking-[-0.02em]"><bdi className="tabular">{money(lang, totals.total)}</bdi></p>
          <p className="mt-0.5 text-[13.5px] text-sub">
            {t(lang, 'perM2', { n: money(lang, totals.total / p.area) })} · {t(lang, 'range', { low: money(lang, totals.low), high: money(lang, totals.high) })}
          </p>
          <div className="mt-4 flex h-2.5 overflow-hidden rounded-full" dir="ltr">
            {SPLIT.map(({ k, color }) => <span key={k} style={{ width: `${(totals.byTrade[k] / totals.total) * 100}%`, background: color }} />)}
          </div>
          <ul className="mt-3 grid grid-cols-1 gap-x-6 gap-y-1.5 text-[13.5px] sm:grid-cols-2">
            {SPLIT.map(({ k, color }) => (
              <li key={k} className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: color }} />
                <span className="min-w-0 flex-1 truncate text-sub">{t(lang, `split_${k}` as UIKey)}</span>
                <bdi className="tabular font-medium">{money(lang, totals.byTrade[k])}</bdi>
              </li>
            ))}
          </ul>
        </div>

        <ul className="mt-7 flex flex-col gap-5 border-y border-rule py-6">
          {[
            { icon: Store, title: t(lang, 'hl_real'), sub: t(lang, 'hl_realSub', { n: p.checked.length }) },
            { icon: HardHat, title: t(lang, 'hl_quotes'), sub: t(lang, 'hl_quotesSub') },
            { icon: Ruler, title: t(lang, 'hl_plan'), sub: t(lang, 'hl_planSub', { publisher: p.source.publisher }) },
          ].map(({ icon: Icon, title, sub }) => (
            <li key={title} className="flex gap-4">
              <Icon className="mt-0.5 h-6 w-6 shrink-0" strokeWidth={1.5} />
              <div><p className="text-[15px] font-semibold">{title}</p><p className="text-[13.5px] leading-snug text-sub">{sub}</p></div>
            </li>
          ))}
        </ul>

        <h2 className="mt-7 text-[19px] font-semibold">{t(lang, 'rooms')}</h2>
        <p className="text-[13.5px] text-sub">{t(lang, 'allPriced', { n: totals.decisions })}</p>
        <ul className="mt-4 flex flex-col gap-4">
          {/* A friend's view doesn't prefetch: "Make it yours" leaves the page, and WebKit reports aborted prefetches as errors. */}
          {sum.rooms.map((r) => <RoomRow key={r.id} lang={lang} r={r} href={roomHref(r.id)} prefetch={!p.shared} />)}
        </ul>
        {p.excluded.length > 0 && <p className="mt-5 rounded-2xl bg-wash p-4 text-[13.5px] leading-relaxed text-sub">{t(lang, 'notIncluded', { rooms: p.excluded.join(lang === 'ar' ? '، ' : ', ') })}</p>}

        <Link href={`${base}/list?${query}`} data-testid="open-list" className="mt-5 flex items-center gap-3 rounded-2xl border border-rule p-4 hover:bg-wash">
          <ListChecks className="h-5 w-5" />
          <span className="flex-1 text-[15px] font-medium">{t(lang, 'shoppingList')}</span>
          <ChevronRight className="h-5 w-5 text-sub rtl:rotate-180" />
        </Link>

        {p.shared && (
          <div className="btn-brand mt-6 rounded-2xl p-5">
            <p className="text-[19px] font-semibold">{t(lang, 'yoursToo')}</p>
            <p className="mt-1 text-[14px] opacity-90">{t(lang, 'yoursTooBody')}</p>
            {/* A plain link: it must work even if tapped before the page has hydrated. */}
            <a href={`${base}?${query}`} data-testid="make-yours" className="mt-4 inline-flex h-11 items-center rounded-xl bg-page px-5 text-[15px] font-semibold text-text">{t(lang, 'makeYours')}</a>
          </div>
        )}
        <p className="mt-6 text-[12px] leading-relaxed text-sub">{t(lang, 'pricesChecked', { list: p.checked.map(([store, d]) => `${store} ${d}`).join(' · ') })}</p>
      </section>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-rule bg-page pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="text-[12px] text-sub">{t(lang, `tier_${tier}` as UIKey)}</p>
            <p className="truncate text-[17px] font-semibold"><bdi className="tabular">{money(lang, totals.total)}</bdi></p>
          </div>
          <button data-testid="get-quotes" onClick={() => setLead(true)} className="btn-brand h-12 rounded-xl px-5 text-[15px] font-semibold">{t(lang, 'getQuotes')}</button>
        </div>
      </div>
      <LeadSheet lang={lang} open={lead} onClose={() => setLead(false)} ctx={{
        compound: p.compound, unit: { id: p.unit.id, name: p.unit.name }, tier, choices: s, total: totals.total,
        tiers: p.summaries.map((x) => ({ id: x.tier, label: t(lang, `tier_${x.tier}` as UIKey) })),
      }} />
    </main>
  )
}

function RoomRow({ lang, r, href, prefetch }: { lang: Lang; r: RoomCard; href: string; prefetch: boolean }) {
  return (
    <li>
      <Link href={href} prefetch={prefetch} data-testid={`room-${r.id}`} className="block rounded-2xl border border-rule p-3 hover:shadow-[0_2px_10px_rgba(0,0,0,0.08)]">
        <div className="no-scrollbar flex gap-1.5 overflow-hidden rounded-xl">
          {r.photos.slice(0, 4).map((src, i) => (
            <span key={src} className={`relative aspect-square bg-wash ${i === 0 ? 'w-[40%]' : 'w-[20%]'} shrink-0 overflow-hidden rounded-lg`}>
              <img src={photo(src, 160)} alt="" loading="lazy" className={`absolute inset-0 h-full w-full ${photoFit(/cleopatra/.test(src) ? 'cleopatra' : null)}`} />
            </span>
          ))}
        </div>
        <div className="mt-2.5 flex items-baseline justify-between gap-3 px-1">
          <span className="min-w-0">
            <span className="block truncate text-[16px] font-semibold">{roomName(lang, r.name, r.type)}</span>
            <span className="text-[13px] text-sub">{t(lang, 'bua', { n: r.area })} · {t(lang, 'decisions', { n: r.decisions })}</span>
          </span>
          <bdi className="tabular shrink-0 text-[16px] font-semibold">{money(lang, r.total)}</bdi>
        </div>
      </Link>
    </li>
  )
}
