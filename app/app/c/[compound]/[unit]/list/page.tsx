import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import Track from '@/components/Track'
import PrintButton from '@/components/unit/PrintButton'
import { TopBar } from '@/components/unit/ui'
import { fmtNum, kindLabel, money, phrase, roomName, t, type UIKey } from '@/lib/i18n'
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
  const checkedOn = Object.values(book.checked).sort()[0]
  const items = stores.reduce((n, st) => n + st.lines.length, 0)
  const room = (name: string) => roomName(lang, name, book.rooms.find((r) => r.name === name)?.type ?? '')
  const unitName = `${lang === 'ar' ? ref.c.name.ar : ref.c.name.en} · ${lang === 'ar' ? ref.u.name.ar : ref.u.name.en}`
  // The end of the flow is a receipt (brand, 2026-10-21): itemised by store, mono figures, a stamped total.
  return (
    <main className="blueprint min-h-dvh pb-16 text-text">
      <Track name="list_open" props={{ compound, unit, lang }} />
      <div className="no-print"><TopBar lang={lang} back={back} title={t(lang, 'shoppingList')} /></div>
      <section className="mx-auto max-w-xl px-4 pt-6">
        <div className="receipt rounded-t-xl px-5 pb-8 pt-6">
          <div className="text-center font-mono">
            <p className="text-[13px] tracking-[0.3em]">WRIGHT</p>
            <p className="mt-1 text-[11.5px] uppercase tracking-[0.06em] text-sub">{unitName}</p>
            <p className="text-[11.5px] uppercase tracking-[0.06em] text-sub">{t(lang, `tier_${tier}` as UIKey)} · {t(lang, 'receiptItems', { n: items })}</p>
          </div>
          <h1 className="mt-5 text-center text-[20px] font-semibold tracking-[-0.01em]">{t(lang, 'listTitle')}</h1>
          <p className="mt-1 text-center text-[13px] text-sub">{t(lang, 'listSub')}</p>

          {stores.map((st) => (
            <div key={st.store} data-testid="store-group" className="book-section mt-6">
              <p className="dashed pt-3 font-mono text-[11.5px] uppercase tracking-[0.12em] text-sub">{st.store}</p>
              <ul className="mt-1">
                {st.lines.map((l, i) => (
                  <li key={i} className="flex items-start gap-3 py-1.5">
                    <span className="min-w-0 flex-1">
                      <a href={l.product!.url} target="_blank" rel="noreferrer" className="line-clamp-2 text-[13.5px] leading-snug underline-offset-2 hover:underline">{l.product!.name}</a>
                      <span className="block font-mono text-[11px] text-sub">
                        <bdi dir="ltr">{fmtNum(l.qty)} {t(lang, UNIT_KEY[l.unit] ?? 'u_piece')} × {fmtNum(Math.round(l.unitPrice))}</bdi> · {room(l.room)} · {phrase(lang, l.label)}
                      </span>
                    </span>
                    <bdi dir="ltr" className="shrink-0 font-mono text-[13.5px]">{fmtNum(l.total)}</bdi>
                  </li>
                ))}
              </ul>
              <div className="mt-1 flex justify-between font-mono text-[12.5px]">
                <span className="text-sub">{t(lang, 'storeTotal')}</span><bdi className="font-medium">{money(lang, st.total)}</bdi>
              </div>
            </div>
          ))}

          <div className="dashed mt-6 pt-4">
            <div className="flex items-baseline justify-between font-mono">
              <span className="text-[14px] uppercase tracking-[0.1em]">{t(lang, 'receiptTotal')}</span>
              <bdi data-testid="receipt-total" className="text-[22px] font-medium">{money(lang, total.total)}</bdi>
            </div>
            <p className="mt-1 text-end font-mono text-[11.5px] text-sub"><bdi>{t(lang, 'receiptLabour')}: {money(lang, total.low)} – {money(lang, total.high)}</bdi></p>
            {checkedOn && <p className="mt-4 text-center"><span className="stamp text-[11.5px]">{t(lang, 'stampChecked', { date: checkedOn })}</span></p>}
          </div>
        </div>

        <div className="receipt book-section mt-8 rounded-t-xl px-5 pb-7 pt-5">
          <p className="text-center font-mono text-[12px] uppercase tracking-[0.2em]">{t(lang, 'scopeTitle')}</p>
          <p className="mt-1 text-center text-[13px] text-sub">{t(lang, 'scopeSub')}</p>
          <ul data-testid="scope" className="dashed mt-4 grid grid-cols-1 gap-y-1 pt-3 font-mono text-[12.5px] sm:grid-cols-2 sm:gap-x-6">
            {quantities.filter(([, n]) => n > 0).map(([label, n, u]) => (
              <li key={label} className="flex justify-between gap-2"><span className="font-sans text-sub">{label}</span><bdi dir="ltr">{fmtNum(Math.round(n * 10) / 10)} {u}</bdi></li>
            ))}
          </ul>
          <ul className="dashed mt-4 pt-2">
            {scope.map((l, i) => (
              <li key={i} className="flex items-start justify-between gap-3 py-1.5 text-[13px]">
                <span className="min-w-0">{phrase(lang, l.label)} · <span className="text-sub">{room(l.room)}</span>
                  <span className="block font-mono text-[11px] text-sub"><bdi dir="ltr">{fmtNum(l.qty)} {t(lang, UNIT_KEY[l.unit] ?? 'u_piece')}</bdi></span></span>
                <bdi dir="ltr" className="shrink-0 font-mono text-[12.5px]">{l.range ? `${fmtNum(l.range.low)} – ${fmtNum(l.range.high)}` : fmtNum(l.total)}</bdi>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[12px] text-sub">{t(lang, 'labourBasis')}</p>
        </div>

        <div className="no-print mt-8 flex flex-col gap-3">
          <Link href={`${back}&quote=1`} data-testid="list-quotes" className="btn-brand flex h-[52px] items-center justify-center rounded-xl text-[16px] font-semibold">{t(lang, 'quoteThisList')}</Link>
          <div className="flex justify-center"><PrintButton label={t(lang, 'print')} /></div>
        </div>
      </section>
    </main>
  )
}
