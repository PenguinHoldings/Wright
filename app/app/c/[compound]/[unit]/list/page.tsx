import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import Track from '@/components/Track'
import PrintButton from '@/components/unit/PrintButton'
import { TopBar } from '@/components/unit/ui'
import { fmtNum, iso, kindLabel, money, phrase, roomName, t, type UIKey } from '@/lib/i18n'
import { getLang } from '@/lib/lang-server'
import { bookFor, findUnit, tierOf } from '@/lib/units'
import { decodeChoices, shoppingList, unitTotals } from '@wright/engine'

export const dynamic = 'force-dynamic'
type Props = { params: Promise<{ compound: string; unit: string }>; searchParams: Promise<Record<string, string | undefined>> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { compound, unit } = await params
  const ref = findUnit(compound, unit)
  const lang = await getLang()
  return ref ? { title: `${t(lang, 'shoppingList')} · ${lang === 'ar' ? ref.c.name.ar : ref.c.name.en} · ${t(lang, 'brand')}` } : {}
}

const UNIT_KEY: Record<string, UIKey> = { 'm²': 'u_m2', lm: 'u_lm', L: 'u_L', piece: 'u_piece', pair: 'u_pair', job: 'u_job', point: 'u_point' }

export default async function ListPage({ params, searchParams }: Props) {
  const [{ compound, unit }, q, lang] = await Promise.all([params, searchParams, getLang()])
  const ref = findUnit(compound, unit)
  if (!ref) notFound()
  const tier = tierOf(q.t)
  const book = bookFor(ref.planId, tier)
  const choices = decodeChoices(book, q.s)
  const { stores, scope } = shoppingList(book, choices)
  const total = unitTotals(book, choices)
  const back = `/c/${compound}/${unit}?${new URLSearchParams({ t: q.t ?? 'c', ...(q.s ? { s: q.s } : {}) })}`
  // The contractor's quantities: the shell work, summed over the rooms in the plan.
  const sumVar = (kind: string, v: string) => book.rooms.reduce((s, r) => s + (r.decisions.find((d) => d.kind === kind)?.detail.vars[v] ?? 0), 0)
  const quantities: [string, number, string][] = [
    [kindLabel(lang, 'floor'), sumVar('floor', 'area'), t(lang, 'u_m2')], [kindLabel(lang, 'skirting'), sumVar('skirting', 'lm'), t(lang, 'u_lm')],
    [kindLabel(lang, 'walls'), sumVar('walls', 'area'), t(lang, 'u_m2')], [kindLabel(lang, 'ceiling'), sumVar('ceiling', 'area'), t(lang, 'u_m2')],
    [kindLabel(lang, 'spots'), sumVar('spots', 'n'), ''], [kindLabel(lang, 'switches'), sumVar('switches', 'switches') + sumVar('switches', 'sockets'), t(lang, 'u_point')],
    [kindLabel(lang, 'ac'), sumVar('ac', 'units'), ''],
  ]
  return (
    <main className="min-h-dvh bg-page pb-16 text-text">
      <Track name="list_view" props={{ compound, unit, lang }} />
      <div className="no-print"><TopBar lang={lang} back={back} title={t(lang, 'shoppingList')} /></div>
      <section className="mx-auto max-w-3xl px-4 pt-5">
        <p className="text-[13.5px] text-sub">{lang === 'ar' ? ref.c.name.ar : ref.c.name.en} · {lang === 'ar' ? ref.u.name.ar : ref.u.name.en} · {t(lang, `tier_${tier}` as UIKey)}</p>
        <h1 className="mt-1 text-[24px] font-semibold tracking-[-0.02em]">{t(lang, 'listTitle')}</h1>
        <p className="mt-1 text-[14px] text-sub">{t(lang, 'listSub')}</p>
        <p className="mt-3 text-[15px]">{t(lang, 'total')}: <bdi className="tabular font-semibold">{money(lang, total.total)}</bdi></p>
        <div className="no-print mt-3"><PrintButton label={t(lang, 'print')} /></div>

        {stores.map((s) => (
          <div key={s.store} data-testid="store-group" className="book-section mt-7">
            <div className="flex items-baseline justify-between gap-3 border-b border-text pb-2">
              <h2 className="text-[18px] font-semibold">{s.store}</h2>
              <span className="text-[13.5px] text-sub">{t(lang, 'storeTotal')} <bdi className="tabular font-semibold text-text">{money(lang, s.total)}</bdi></span>
            </div>
            <ul className="divide-y divide-rule">
              {s.lines.map((l, i) => (
                <li key={i} className="flex items-center gap-3 py-2.5">
                  {l.product?.image ? <img src={l.product.image} alt="" loading="lazy" className="h-12 w-12 shrink-0 rounded-lg bg-wash object-cover" /> : <span className="h-12 w-12 shrink-0 rounded-lg bg-wash" />}
                  <span className="min-w-0 flex-1">
                    <a href={l.product!.url} target="_blank" rel="noreferrer" className="line-clamp-2 text-[14px] font-medium leading-snug hover:underline">{l.product!.name}</a>
                    <span className="block text-[12.5px] text-sub">
                      {phrase(lang, l.label)} · {t(lang, 'inRoom', { room: roomName(lang, l.room, book.rooms.find((r) => r.name === l.room)?.type ?? '') })} · {t(lang, 'qtyLine', { qty: fmtNum(l.qty), unit: t(lang, UNIT_KEY[l.unit] ?? 'u_piece'), price: money(lang, l.unitPrice) })}
                    </span>
                  </span>
                  <bdi className="tabular shrink-0 text-[14px] font-semibold">{money(lang, l.total)}</bdi>
                </li>
              ))}
            </ul>
          </div>
        ))}

        <div className="book-section mt-9 rounded-2xl border border-rule p-4">
          <h2 className="text-[18px] font-semibold">{t(lang, 'scopeTitle')}</h2>
          <p className="text-[13.5px] text-sub">{t(lang, 'scopeSub')}</p>
          <ul data-testid="scope" className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-[14px]">
            {quantities.filter(([, n]) => n > 0).map(([label, n, u]) => (
              <li key={label} className="flex justify-between gap-2"><span className="text-sub">{label}</span><span>{iso(lang, fmtNum(Math.round(n * 10) / 10))} {u}</span></li>
            ))}
          </ul>
          <ul className="mt-4 divide-y divide-rule border-t border-rule">
            {scope.map((l, i) => (
              <li key={i} className="flex items-start justify-between gap-3 py-2 text-[13.5px]">
                <span className="min-w-0">{phrase(lang, l.label)} · <span className="text-sub">{roomName(lang, l.room, book.rooms.find((r) => r.name === l.room)?.type ?? '')}</span>
                  <span className="block text-[12px] text-sub">{iso(lang, fmtNum(l.qty))} {t(lang, UNIT_KEY[l.unit] ?? 'u_piece')}</span></span>
                <bdi className="tabular shrink-0">{l.range ? `${money(lang, l.range.low)} – ${money(lang, l.range.high)}` : money(lang, l.total)}</bdi>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[12.5px] text-sub">{t(lang, 'labourBasis')}</p>
        </div>
      </section>
    </main>
  )
}
