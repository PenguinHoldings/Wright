import type { Metadata } from 'next'
import Track from '@/components/Track'
import Picker, { type PickerItem } from '@/components/unit/Picker'
import { TopBar } from '@/components/unit/ui'
import { delivery, t } from '@/lib/i18n'
import { getLang } from '@/lib/lang-server'
import { AREAS, bookFor, COMPOUNDS, findUnit, fromPrice } from '@/lib/units'

export const dynamic = 'force-dynamic'

export async function generateMetadata(): Promise<Metadata> {
  const lang = await getLang()
  return { title: `${t(lang, 'pickTitle')} · ${t(lang, 'brand')}`, description: t(lang, 'heroSub') }
}

export default async function PickCompound() {
  const lang = await getLang()
  const items: PickerItem[] = COMPOUNDS.map((c) => {
    const first = findUnit(c.id, c.unitTypes[0]!.id)!
    return {
      id: c.id, name: lang === 'ar' ? c.name.ar : c.name.en, alt: lang === 'ar' ? c.name.en : c.name.ar,
      developer: lang === 'ar' ? c.developer.ar : c.developer.en, district: lang === 'ar' ? c.district.ar : c.district.en,
      area: c.area, areaLabel: AREAS[c.area][lang], handover: delivery(lang, c.handover), units: c.units, types: c.unitTypes.length,
      from: Math.min(...c.unitTypes.map((u) => fromPrice(findUnit(c.id, u.id)!.planId))),
      plan: bookFor(first.planId, 'essential').outline,
    }
  })
  const areas = (Object.keys(AREAS) as (keyof typeof AREAS)[]).filter((a) => COMPOUNDS.some((c) => c.area === a)).map((a) => ({ id: a, label: AREAS[a][lang] }))
  return (
    <main className="min-h-dvh bg-page text-text">
      <Track name="picker_view" props={{ lang }} />
      <TopBar lang={lang} back="/" />
      <section className="mx-auto max-w-3xl px-4 pb-12 pt-5">
        <h1 className="text-[26px] font-semibold tracking-[-0.02em]">{t(lang, 'pickTitle')}</h1>
        <Picker lang={lang} items={items} areas={areas} />
      </section>
    </main>
  )
}
