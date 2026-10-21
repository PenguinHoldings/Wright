import { ArrowRight, ClipboardList, Search, Users } from 'lucide-react'
import Link from 'next/link'
import Track from '@/components/Track'
import { Money, photoFit, PlanSvg, TopBar } from '@/components/unit/ui'
import { t } from '@/lib/i18n'
import { getLang } from '@/lib/lang-server'
import { bookFor, COMPOUNDS, findUnit, fromPrice } from '@/lib/units'
import { chosenOption } from '@wright/engine'

export const dynamic = 'force-dynamic'

/** The landing: what Wright is in one line, real products as the picture, one way in. */
export default async function Home() {
  const lang = await getLang()
  // The picture is real products with their real prices, from a real unit's reception at Comfort.
  const ref = findUnit('mv-icity-new-cairo', '3br-155')!
  const book = bookFor(ref.planId, 'comfort')
  const reception = book.rooms[0]!
  const pieces = reception.decisions
    .filter((d) => d.group !== 'labour' && ['sofa', 'floor', 'rug', 'lounge_chair', 'coffee_table', 'ac', 'curtains'].includes(d.kind))
    .map((d) => chosenOption(d))
    .filter((o) => o.image && o.lines[0]?.product)
    .slice(0, 4)
  return (
    <main className="min-h-dvh bg-page text-text">
      <Track name="landing_view" props={{ lang }} />
      <TopBar lang={lang} />
      <section className="mx-auto max-w-3xl px-4 pb-10 pt-6">
        <div className="grid grid-cols-3 gap-2 overflow-hidden rounded-2xl">
          {pieces.map((o, i) => (
            <figure key={o.id} className={`relative bg-wash ${i === 0 ? 'col-span-3 aspect-[16/9]' : 'aspect-square'}`}>
              <img src={o.image!} alt={o.label} className={`absolute inset-0 h-full w-full ${photoFit(o.lines[0]!.product!.store)}`} loading={i === 0 ? 'eager' : 'lazy'} fetchPriority={i === 0 ? 'high' : 'auto'} />
              <figcaption className={`absolute bottom-2 start-2 max-w-[90%] rounded-full bg-page/95 px-2.5 py-1 font-medium shadow-sm ${i === 0 ? 'text-[12px]' : 'text-[10.5px]'}`}>
                <span className="line-clamp-1">{o.lines[0]!.product!.store} · <Money lang={lang} n={o.lines[0]!.product!.price} /></span>
              </figcaption>
            </figure>
          ))}
        </div>
        <h1 className="mt-7 text-[30px] font-semibold leading-[1.15] tracking-[-0.02em] sm:text-[38px]">{t(lang, 'heroTitle')}</h1>
        <p className="mt-3 text-[16px] leading-[1.55] text-sub">{t(lang, 'heroSub')}</p>
        <Link href="/c" data-testid="find-unit" className="mt-6 flex h-14 items-center gap-3 rounded-full border border-rule ps-5 pe-2 shadow-[0_3px_12px_rgba(0,0,0,0.08)] hover:shadow-[0_4px_16px_rgba(0,0,0,0.12)]">
          <Search className="h-[18px] w-[18px] text-text" />
          <span className="flex-1 text-[15.5px] font-medium">{t(lang, 'findUnit')}</span>
          <span className="grid h-10 w-10 place-items-center rounded-full bg-text text-page"><ArrowRight className="h-[18px] w-[18px] rtl:rotate-180" /></span>
        </Link>
        <p className="mt-3 text-center text-[13px] text-sub">{t(lang, 'heroNote')}</p>
      </section>

      <section className="border-t border-rule">
        <div className="mx-auto max-w-3xl px-4 py-9">
          <h2 className="text-[22px] font-semibold tracking-[-0.01em]">{t(lang, 'howTitle')}</h2>
          <ol className="mt-5 grid gap-5 sm:grid-cols-3">
            {([[Search, 'how1Title', 'how1Body'], [ClipboardList, 'how2Title', 'how2Body'], [Users, 'how3Title', 'how3Body']] as const).map(([Icon, title, body]) => (
              <li key={title} className="flex gap-3.5 sm:flex-col">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-wash"><Icon className="h-5 w-5" /></span>
                <span>
                  <span className="block text-[15.5px] font-semibold">{t(lang, title)}</span>
                  <span className="mt-1 block text-[14px] leading-[1.5] text-sub">{t(lang, body)}</span>
                </span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="border-t border-rule">
        <div className="mx-auto max-w-3xl px-4 py-9">
          <h2 className="text-[22px] font-semibold tracking-[-0.01em]">{t(lang, 'featured')}</h2>
          <ul className="no-scrollbar -mx-4 mt-5 flex snap-x gap-3 overflow-x-auto px-4 pb-2">
            {COMPOUNDS.map((c) => {
              const first = findUnit(c.id, c.unitTypes[0]!.id)!
              const outline = bookFor(first.planId, 'essential').outline
              const from = Math.min(...c.unitTypes.map((u) => fromPrice(findUnit(c.id, u.id)!.planId)))
              return (
                <li key={c.id} className="w-[72%] shrink-0 snap-start sm:w-[44%]">
                  <Link href={`/c/${c.id}`} className="block">
                    <div className="grid aspect-[4/3] place-items-center rounded-2xl bg-wash p-5"><PlanSvg rooms={outline} className="h-full w-full" /></div>
                    <p className="mt-2.5 truncate text-[15px] font-semibold">{lang === 'ar' ? c.name.ar : c.name.en}</p>
                    <p className="truncate text-[13.5px] text-sub">{lang === 'ar' ? c.developer.ar : c.developer.en} · {lang === 'ar' ? c.district.ar : c.district.en}</p>
                    <p className="mt-0.5 text-[13.5px]"><span className="text-sub">{t(lang, 'from')} </span><Money lang={lang} n={from} className="font-semibold" /></p>
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>
      </section>

      <footer className="border-t border-rule">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-6 text-[13px] text-sub">
          <span>© {new Date().getFullYear()} {t(lang, 'brand')}</span>
          <Link href="/privacy" className="hover:underline">{t(lang, 'privacyLink')}</Link>
        </div>
      </footer>
    </main>
  )
}
