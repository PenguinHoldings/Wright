import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import Track from '@/components/Track'
import { Money, PlanSvg, TopBar } from '@/components/unit/ui'
import { delivery, t } from '@/lib/i18n'
import { getLang } from '@/lib/lang-server'
import { AREAS, bookFor, compoundById, findUnit, fromPrice } from '@/lib/units'

export const dynamic = 'force-dynamic'
type Params = { params: Promise<{ compound: string }> }

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { compound } = await params
  const c = compoundById(compound)
  const lang = await getLang()
  if (!c) return {}
  const name = lang === 'ar' ? c.name.ar : c.name.en
  return {
    title: `${name} · ${t(lang, 'brand')}`,
    description: lang === 'ar' ? `خطة تشطيب متسعّرة لكل نوع وحدة في ${c.name.ar} من ${c.developer.ar}.` : `A priced finishing plan for every unit type at ${c.name.en} by ${c.developer.en}.`,
    alternates: { languages: { en: `/c/${c.id}?lang=en`, ar: `/c/${c.id}?lang=ar` } },
  }
}

export default async function CompoundPage({ params }: Params) {
  const { compound } = await params
  const c = compoundById(compound)
  if (!c) notFound()
  const lang = await getLang()
  const L = (x: { en: string; ar: string }) => (lang === 'ar' ? x.ar : x.en)
  return (
    <main className="min-h-dvh bg-page text-text">
      <Track name="compound_view" props={{ compound: c.id, lang }} />
      <TopBar lang={lang} back="/c" />
      <section className="mx-auto max-w-3xl px-4 pb-12 pt-5">
        <p className="text-[13.5px] text-sub">{L(c.developer)} · {L(c.district)}, {AREAS[c.area][lang]}</p>
        <h1 className="mt-1 text-[26px] font-semibold leading-tight tracking-[-0.02em]">{L(c.name)}</h1>
        <p className="mt-2 text-[14px] text-sub">
          {t(lang, 'coreShell')} · {t(lang, 'handover')}: {delivery(lang, c.handover)}{c.units ? <> · {t(lang, 'units', { n: c.units.toLocaleString('en-US') })}</> : null}
        </p>
        <h2 className="mt-7 text-[19px] font-semibold">{t(lang, 'chooseUnit')}</h2>
        <ul className="mt-4 grid gap-6 sm:grid-cols-2">
          {c.unitTypes.map((u) => {
            const ref = findUnit(c.id, u.id)!
            return (
              <li key={u.id}>
                <Link href={`/c/${c.id}/${u.id}`} data-testid={`unit-${u.id}`} className="block">
                  <div className="blueprint grid aspect-[4/3] place-items-center rounded-2xl p-5"><PlanSvg rooms={bookFor(ref.planId, 'essential').outline} className="h-full w-full" /></div>
                  <p className="mt-2.5 text-[15.5px] font-semibold">{L(u.name)}</p>
                  <p className="text-[14px] text-sub">
                    {t(lang, 'bedrooms', { n: u.bedrooms })} · {t(lang, 'baths', { n: u.baths })} · {t(lang, 'bua', { n: u.bua })} · {delivery(lang, u.delivery)}
                  </p>
                  <p className="mt-0.5 text-[14px]"><span className="text-sub">{t(lang, 'from')} </span><Money lang={lang} n={fromPrice(ref.planId)} className="font-semibold" /></p>
                </Link>
              </li>
            )
          })}
        </ul>
        <p className="mt-8 text-[12.5px] leading-relaxed text-sub">
          {t(lang, 'sourceLabel')}: {c.sources.map((s, i) => <span key={s.url}>{i ? ' · ' : ''}<a href={s.url} target="_blank" rel="noreferrer" className="underline">{s.label}</a></span>)}
        </p>
      </section>
    </main>
  )
}
