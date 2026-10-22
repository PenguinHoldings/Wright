import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import UnitView from '@/components/unit/UnitView'
import { delivery, money, roomName, t } from '@/lib/i18n'
import { getLang } from '@/lib/lang-server'
import { bookFor, findUnit, summaries, tierOf } from '@/lib/units'

export const dynamic = 'force-dynamic'
type Props = { params: Promise<{ compound: string; unit: string }>; searchParams: Promise<Record<string, string | undefined>> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { compound, unit } = await params
  const ref = findUnit(compound, unit)
  if (!ref) return {}
  const lang = await getLang()
  const L = (x: { en: string; ar: string }) => (lang === 'ar' ? x.ar : x.en)
  const total = summaries(ref.planId, 'comfort', undefined).summaries[1]!.totals.total
  const title = `${L(ref.c.name)} · ${L(ref.u.name)}`
  const description = lang === 'ar'
    ? `خطة تشطيب كاملة لـ${ref.u.name.ar} في ${ref.c.name.ar}: كل قرار بمنتج حقيقي وسعره، حوالي ${money('ar', total)} في المستوى المريح.`
    : `The full finishing plan for the ${ref.u.name.en} at ${ref.c.name.en}: every decision a real product with its price — about ${money('en', total)} at Comfort.`
  return {
    title: `${title} · ${t(lang, 'brand')}`, description,
    alternates: { languages: { en: `/c/${compound}/${unit}?lang=en`, ar: `/c/${compound}/${unit}?lang=ar` } },
    openGraph: { title, description },
  }
}

export default async function UnitPage({ params, searchParams }: Props) {
  const [{ compound, unit }, q, lang] = await Promise.all([params, searchParams, getLang()])
  const ref = findUnit(compound, unit)
  if (!ref) notFound()
  const tier = tierOf(q.t)
  const { summaries: tiers } = summaries(ref.planId, tier, q.s)
  const book = bookFor(ref.planId, tier)
  const L = (x: { en: string; ar: string }) => (lang === 'ar' ? x.ar : x.en)
  const meta = [t(lang, 'bedrooms', { n: ref.u.bedrooms }), t(lang, 'baths', { n: ref.u.baths }), t(lang, 'bua', { n: ref.u.bua }), delivery(lang, ref.u.delivery)].join(' · ')
  return (
    <UnitView
      lang={lang}
      compound={{ id: ref.c.id, name: L(ref.c.name) }}
      unit={{ id: ref.u.id, name: L(ref.u.name), meta }}
      outline={book.outline}
      excluded={book.excluded.map((r) => roomName(lang, r.name, r.type))}
      summaries={tiers}
      tier={tier}
      s={q.s ?? ''}
      shared={q.shared === '1'}
      checked={Object.entries(book.checked).filter(([k]) => k !== 'Ceramica Cleopatra')}
      source={ref.u.source}
      area={book.area}
      openLead={q.quote === '1'}
    />
  )
}
