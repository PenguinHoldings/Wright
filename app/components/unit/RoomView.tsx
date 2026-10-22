'use client'

import { AlertTriangle, Check, CheckCircle2, ChevronRight, ExternalLink, Wrench } from 'lucide-react'
import dynamic from 'next/dynamic'
import { useEffect, useMemo, useState } from 'react'
import Track from '@/components/Track'
import { track } from '@/lib/analytics'
import { fmtNum, kindLabel, money, phrase, roomName, t, type Lang, type UIKey } from '@/lib/i18n'
import { chosenOption, roomTotals, type Choices, type Decision, type FitNote, type Group, type Option, type PriceLine, type RoomBook } from '@wright/engine/unit-types'
import LeadSheet from './LeadSheet'
import ShareButton from './ShareButton'
import Sheet from './Sheet'
import { photo, photoFit, TopBar } from './ui'
import type { RoomScene } from '@wright/engine/unit-scene'

// The 3D's code (three.js, the viewer) loads only when its tab is opened.
const Room3D = dynamic(() => import('./Room3D'), { ssr: false })

type Tier = 'essential' | 'comfort' | 'premium'
const CODE: Record<Tier, string> = { essential: 'e', comfort: 'c', premium: 'p' }
const GROUPS: Group[] = ['shell', 'furniture', 'lighting', 'touches', 'labour']
const SPECIAL = new Set(['none', 'painted', 'ceiling-essential', 'ceiling-comfort', 'ceiling-premium'])
const UNIT_KEY: Record<string, UIKey> = { 'm²': 'u_m2', lm: 'u_lm', L: 'u_L', piece: 'u_piece', pair: 'u_pair', job: 'u_job', point: 'u_point' }

export interface RoomViewProps {
  lang: Lang
  compound: { id: string; name: string }
  unit: { id: string; name: string }
  room: RoomBook
  /** Every other room's total (with the swaps made there), so the unit total stays live. */
  others: { total: number }
  /** This room's decisions' places in the unit's swap string, and the other rooms' part of it. */
  index: Record<string, number>
  othersS: string
  initial: Choices
  tier: Tier
  tiers: { id: string; label: string }[]
  shared: boolean
}

export const optionLabel = (lang: Lang, o: Option) => (SPECIAL.has(o.id) ? t(lang, `o_${o.id}` as UIKey) : o.label)
const unitText = (lang: Lang, u: PriceLine['unit']) => t(lang, UNIT_KEY[u] ?? 'u_piece')

export default function RoomView(p: RoomViewProps) {
  const { lang, room } = p
  const [choices, setChoices] = useState<Choices>(p.initial)
  const [open, setOpen] = useState<Decision | null>(null)
  const [lead, setLead] = useState(false)
  const totals = useMemo(() => roomTotals(room, choices), [room, choices])
  const unitTotal = p.others.total + totals.total
  const base = `/c/${p.compound.id}/${p.unit.id}`
  const s = useMemo(() => {
    const own = Object.entries(choices).filter(([k, v]) => room.decisions.find((d) => d.key === k)?.chosen !== v).map(([k, v]) => [p.index[k]!, v] as const)
    const others = p.othersS ? p.othersS.split('-').map((x) => { const [i, o] = x.split('.'); return [parseInt(i!, 36), parseInt(o!, 36)] as const }) : []
    return [...others, ...own].sort((a, b) => a[0] - b[0]).map(([i, o]) => `${i.toString(36)}.${o.toString(36)}`).join('-')
  }, [choices, p.index, p.othersS, room.decisions])
  useEffect(() => {
    const q = new URLSearchParams(window.location.search)
    q.set('t', CODE[p.tier]); if (s) q.set('s', s); else q.delete('s'); q.delete('lang')
    window.history.replaceState(null, '', `${window.location.pathname}?${q}`)
  }, [s, p.tier])
  const backHref = `${base}?${new URLSearchParams({ t: CODE[p.tier], ...(s ? { s } : {}), ...(p.shared ? { shared: '1' } : {}) })}`
  const name = roomName(lang, room.name, room.type)
  const choose = (d: Decision, i: number) => {
    setChoices((c) => ({ ...c, [d.key]: i, ...(d.kind === 'floor' ? { [d.key.replace(/\.floor$/, '.skirting')]: i } : {}) }))
    track('swap', { compound: p.compound.id, unit: p.unit.id, decision: d.kind, lang })
    setOpen(null)
  }
  // The board is the room's look: furniture first, then touches and lamps, then the floor and curtains.
  const rank = (d: Decision) => (d.group === 'furniture' ? 0 : d.group === 'touches' ? 1 : d.group === 'lighting' && d.kind !== 'spots' ? 2 : d.kind === 'floor' ? 3 : d.kind === 'feature' ? 4 : 9)
  const board = room.decisions.filter((d) => rank(d) < 9).sort((a, b) => rank(a) - rank(b)).map((d) => ({ d, o: chosenOption(d, choices) })).filter((x) => x.o.image)
  // The board sits on the room's own wall colour: the pieces are seen against the paint chosen for them.
  const colour = room.decisions.find((d) => d.kind === 'colour')
  const wall = colour ? chosenOption(colour, choices) : undefined
  // Plan or 3D. The scene is fetched the first time the 3D is opened (the other rooms as chosen).
  const [view, setView] = useState<'plan' | '3d'>('plan')
  const [scene, setScene] = useState<RoomScene | 'loading' | 'error' | null>(null)
  const open3d = () => {
    setView('3d')
    track('view_3d', { compound: p.compound.id, unit: p.unit.id, room: room.type, lang })
    if (scene && scene !== 'error') return
    setScene('loading')
    const q = new URLSearchParams({ t: CODE[p.tier], ...(p.othersS ? { s: p.othersS } : {}) })
    fetch(`${base}/${room.id}/scene?${q}`).then((r) => (r.ok ? r.json() : Promise.reject(r.status))).then((x: RoomScene) => setScene(x), () => setScene('error'))
  }
  const pick = (key: string) => { const d = room.decisions.find((x) => x.key === key); if (d) setOpen(d) }

  return (
    <main className="min-h-dvh bg-page pb-28 text-text">
      <Track name="room_open" props={{ compound: p.compound.id, unit: p.unit.id, room: room.type, lang }} />
      <TopBar lang={lang} back={backHref} title={name} right={<ShareButton lang={lang} path={`${base}/${room.id}`} query={{ t: CODE[p.tier], s }} props={{ compound: p.compound.id, unit: p.unit.id }} />} />
      <section className="mx-auto max-w-3xl px-4 pt-5">
        <p className="text-[13.5px] text-sub">{p.compound.name} · {p.unit.name}</p>
        <div className="mt-1 flex items-baseline justify-between gap-3">
          <h1 className="text-[24px] font-semibold tracking-[-0.02em]">{name}</h1>
          <bdi data-testid="room-total" className="tabular text-[20px] font-semibold">{money(lang, totals.total)}</bdi>
        </div>
        <p className="text-[13.5px] text-sub">{t(lang, 'bua', { n: room.area })} · {t(lang, 'allPriced', { n: totals.decisions })}</p>

        <div className="mt-6 flex items-center justify-between gap-3">
          <h2 className="text-[17px] font-semibold">{t(lang, 'board')}</h2>
          {wall?.swatch && (
            <button onClick={() => setOpen(colour!)} className="flex h-11 min-w-0 items-center gap-2 rounded-full px-1 text-[12.5px] text-sub">
              <span className="h-4 w-4 shrink-0 rounded-full border border-rule" style={{ background: wall.swatch }} />
              <span className="truncate">{t(lang, 'wallsIn', { colour: wall.label })}</span>
            </button>
          )}
        </div>
        <div data-testid="room-board" className="mt-3 grid grid-cols-3 gap-1.5 overflow-hidden rounded-2xl sm:grid-cols-4">
          {board.slice(0, 12).map(({ d, o }, i) => (
            <button key={d.key} onClick={() => setOpen(d)} style={{ background: wall?.swatch ?? undefined }} className={`group relative overflow-hidden bg-wash text-start ${i === 0 ? 'col-span-2 row-span-2' : ''} aspect-square`}>
              <img src={photo(o.image!, i === 0 ? 400 : 200)} alt={optionLabel(lang, o)} loading={i < 4 ? 'eager' : 'lazy'} className={`absolute inset-0 h-full w-full transition group-hover:scale-[1.03] ${photoFit(o.lines[0]?.product?.store)}`} />
              <span className="absolute bottom-1.5 start-1.5 max-w-[92%] truncate rounded-full bg-page/95 px-2 py-0.5 text-[11.5px] font-medium">{kindLabel(lang, d.kind)}</span>
            </button>
          ))}
        </div>

        <div className="mt-4 rounded-2xl border border-rule p-4">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-[15px] font-semibold">{t(lang, 'fit')}</h3>
            <div role="tablist" className="flex rounded-full bg-wash p-0.5 text-[13px] font-medium">
              {(['plan', '3d'] as const).map((v) => (
                <button key={v} role="tab" aria-selected={view === v} data-testid={`view-${v}`} onClick={() => (v === '3d' ? open3d() : setView('plan'))}
                  className={`h-9 min-w-14 rounded-full px-3.5 ${view === v ? 'bg-page text-text shadow-sm' : 'text-sub'}`}>
                  {t(lang, v === 'plan' ? 'tabPlan' : 'tab3d')}
                </button>
              ))}
            </div>
          </div>
          {view === 'plan' && <>
            <p className="mt-1 text-[12.5px] text-sub">{t(lang, 'toScale')}</p>
            <RoomPlan room={room} lang={lang} choices={choices} />
            <ul className="mt-3 flex flex-col gap-1.5">
              {room.fit.map((f, i) => <FitRow key={i} lang={lang} f={f} />)}
            </ul>
          </>}
          {view === '3d' && (scene && typeof scene === 'object'
            ? <Room3D lang={lang} scene={scene} choices={choices} onPick={pick} />
            : (
              <div className="mt-3 grid aspect-[4/5] w-full place-items-center rounded-xl bg-wash text-[13px] text-sub sm:aspect-[16/10]">
                {scene === 'error' ? <button onClick={open3d} className="h-11 px-4 underline">{t(lang, 'view3dError')}</button> : t(lang, 'view3dLoading')}
              </div>
            ))}
        </div>

        {GROUPS.map((g) => {
          const ds = room.decisions.filter((d) => d.group === g)
          if (!ds.length) return null
          return (
            <div key={g} className="mt-7">
              <h2 className="text-[17px] font-semibold">{t(lang, `group_${g}` as UIKey)}</h2>
              <ul className="mt-2 divide-y divide-rule">
                {ds.map((d) => <DecisionRow key={d.key} lang={lang} d={d} o={chosenOption(d, choices)} onOpen={() => setOpen(d)} />)}
              </ul>
              {g === 'labour' && <p className="mt-2 text-[12.5px] text-sub">{t(lang, 'labourBasis')}</p>}
            </div>
          )
        })}
      </section>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-rule bg-page pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="text-[12px] text-sub">{t(lang, 'total')} · {p.tiers.find((x) => x.id === p.tier)?.label}</p>
            <p data-testid="bar-total" className="truncate text-[17px] font-semibold"><bdi className="tabular">{money(lang, unitTotal)}</bdi></p>
          </div>
          <button data-testid="get-quotes" onClick={() => setLead(true)} className="btn-brand h-12 rounded-xl px-5 text-[15px] font-semibold">{t(lang, 'getQuotes')}</button>
        </div>
      </div>

      <Sheet open={!!open} onClose={() => setOpen(null)} title={open ? kindLabel(lang, open.kind) : ''} closeLabel={t(lang, 'close')} testid="swap-sheet">
        {open && <SwapList lang={lang} d={open} current={choices[open.key] ?? open.chosen} onChoose={(i) => choose(open, i)} />}
      </Sheet>
      <LeadSheet lang={lang} open={lead} onClose={() => setLead(false)} ctx={{ compound: p.compound, unit: p.unit, tier: p.tier, tiers: p.tiers, choices: s, total: unitTotal }} />
    </main>
  )
}

function detail(lang: Lang, d: Decision) {
  return t(lang, `d_${d.detail.key}` as UIKey, Object.fromEntries(Object.entries(d.detail.vars).map(([k, v]) => [k, fmtNum(v)])))
}

function Thumb({ o, size = 'h-14 w-14' }: { o: Option; size?: string }) {
  if (o.swatch) return <span className={`${size} shrink-0 rounded-xl border border-rule`} style={{ background: o.swatch }} />
  if (o.image) return <span className={`${size} relative shrink-0 overflow-hidden rounded-xl bg-wash`}><img src={photo(o.image, 120)} alt="" loading="lazy" className={`absolute inset-0 h-full w-full ${photoFit(o.lines[0]?.product?.store)}`} /></span>
  return <span className={`${size} grid shrink-0 place-items-center rounded-xl bg-wash`}><Wrench className="h-5 w-5 text-sub" /></span>
}

function DecisionRow({ lang, d, o, onOpen }: { lang: Lang; d: Decision; o: Option; onOpen: () => void }) {
  const swappable = d.group !== 'labour'
  return (
    <li>
      <button onClick={onOpen} data-testid={`decision-${d.kind}`} className="flex w-full items-center gap-3 py-3 text-start">
        <Thumb o={o} />
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] text-sub">{kindLabel(lang, d.kind)}</span>
          <span className="line-clamp-2 block text-[15px] font-medium leading-snug">{d.group === 'labour' ? detail(lang, d) : optionLabel(lang, o)}</span>
          {d.group !== 'labour' && <span className="block truncate text-[12.5px] text-sub">{detail(lang, d)}{o.lines[0]?.product ? ` · ${o.lines[0].product.store}` : ''}</span>}
        </span>
        <span className="shrink-0 text-end">
          <bdi className="tabular block text-[15px] font-semibold">{money(lang, o.total)}</bdi>
          {swappable && <span className="text-[12px] text-sub">{t(lang, 'options', { n: d.options.length })}</span>}
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-sub rtl:rotate-180" />
      </button>
    </li>
  )
}

function LineRow({ lang, l }: { lang: Lang; l: PriceLine }) {
  return (
    <li className="flex items-start justify-between gap-3 text-[13px]">
      <span className="min-w-0 text-sub">
        {phrase(lang, l.label)} · {t(lang, 'qtyLine', { qty: fmtNum(l.qty), unit: unitText(lang, l.unit), price: money(lang, l.unitPrice) })}
        {l.range && <span className="block">{phrase(lang, l.range.basis)}</span>}
        {l.note && <span className="block">{phrase(lang, l.note)}</span>}
      </span>
      <bdi className="tabular shrink-0">{l.range ? `${money(lang, l.range.low)} – ${money(lang, l.range.high)}` : money(lang, l.total)}</bdi>
    </li>
  )
}

function SwapList({ lang, d, current, onChoose }: { lang: Lang; d: Decision; current: number; onChoose: (i: number) => void }) {
  const swappable = d.group !== 'labour'
  return (
    <div>
      <p className="text-[13.5px] text-sub">{detail(lang, d)}</p>
      <ul className="mt-3 flex flex-col gap-3">
        {d.options.map((o, i) => {
          const product = o.lines.find((l) => l.product && !l.range)?.product
          const on = i === current
          return (
            <li key={o.id} data-testid="swap-option" className={`rounded-2xl border p-3 ${on ? 'border-text' : 'border-rule'}`}>
              <div className="flex gap-3">
                <Thumb o={o} size="h-20 w-20" />
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-[15px] font-semibold leading-snug">{optionLabel(lang, o)}</p>
                  {product && (
                    <p className="mt-0.5 text-[12.5px] text-sub">
                      {product.store} · {t(lang, product.stock === 'in' ? 'inStock' : product.stock === 'showroom' ? 'showroom' : 'quote')} · {t(lang, 'checkedOn', { date: product.checked })}
                    </p>
                  )}
                  <p className="mt-1 text-[16px] font-semibold"><bdi className="tabular">{money(lang, o.total)}</bdi></p>
                </div>
              </div>
              {o.lines.length > 0 && <ul className="mt-2 flex flex-col gap-1 border-t border-rule pt-2">{o.lines.map((l, j) => <LineRow key={j} lang={lang} l={l} />)}</ul>}
              {swappable && (
                <div className="mt-3 flex gap-2">
                  {product && (
                    <a href={product.url} target="_blank" rel="noreferrer" className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-rule text-[13.5px] font-medium hover:bg-wash">
                      {t(lang, 'viewAtStore', { store: product.store })}<ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                  <button data-testid="swap-choose" disabled={on} onClick={() => onChoose(i)} className={`flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl text-[13.5px] font-semibold ${on ? 'bg-wash text-sub' : 'border border-text text-text hover:bg-wash'}`}>
                    {on ? <><Check className="h-4 w-4" />{t(lang, 'chosen')}</> : t(lang, 'choose')}
                  </button>
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function FitRow({ lang, f }: { lang: Lang; f: FitNote }) {
  const piece = (k?: string) => (k ? (lang === 'en' ? kindLabel(lang, k).toLowerCase() : kindLabel(lang, k)) : '')
  const a = piece(f.a), b = piece(f.b)
  const text = f.kind === 'sofa-table' ? t(lang, f.level === 'ok' ? 'f_sofaTable' : 'f_sofaTableTight', { cm: f.cm! })
    : f.kind === 'walkway' ? t(lang, f.level === 'ok' ? 'f_walkway' : 'f_walkwayTight', { cm: f.cm!, a, b })
      : f.kind === 'outside' ? t(lang, 'f_outside', { a }) : t(lang, 'f_allFit', { n: f.n! })
  return (
    <li className="flex items-start gap-2 text-[13.5px]">
      {f.level === 'ok' ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-ok" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warn" />}
      <span>{text}</span>
    </li>
  )
}

/** The room to scale: walls, doors and windows, every piece at its real size (as chosen). Never mirrored. */
function RoomPlan({ room, lang, choices }: { room: RoomBook; lang: Lang; choices: Choices }) {
  const pad = 0.25
  const W = room.w + pad * 2, H = room.h + pad * 2
  const X = (x: number) => x - room.x + pad, Y = (y: number) => room.y + room.h - y + pad
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 max-h-[320px] w-full" style={{ direction: 'ltr' }} role="img" aria-label={roomName(lang, room.name, room.type)}>
      <rect x={pad} y={pad} width={room.w} height={room.h} fill="var(--color-wash)" stroke="var(--color-text)" strokeWidth={0.1} />
      {room.openings.map((o, i) => (
        <line key={i} x1={X(o.x0)} y1={Y(o.y0)} x2={X(o.x1)} y2={Y(o.y1)} stroke={o.type === 'window' ? 'var(--color-blueline)' : 'var(--color-page)'} strokeWidth={o.type === 'window' ? 0.14 : 0.16} />
      ))}
      {room.footprints.map((f0, i) => {
        // A swapped piece is drawn at its own ordered size (the same size the 3D draws).
        const d0 = room.decisions.find((x) => x.key === `${room.id}.${f0.slot}`)
        const size = d0 ? chosenOption(d0, choices).size : undefined
        const f = size ? { ...f0, w: size.w, d: size.d } : f0
        const turned = Math.round(((f.rot % 180) + 180) % 180) === 90
        const w = turned ? f.d : f.w, d = turned ? f.w : f.d
        const rug = f.slot === 'rug'
        return (
          <g key={i}>
            <rect x={X(f.x - w / 2)} y={Y(f.y + d / 2)} width={w} height={d} rx={0.04}
              fill={rug ? 'none' : 'var(--color-page)'} stroke={rug ? 'var(--color-line)' : 'var(--color-sub)'} strokeWidth={0.03} strokeDasharray={rug ? '0.08 0.06' : undefined} />
            {!rug && w * d > 0.25 && (
              <text x={X(f.x)} y={Y(f.y)} textAnchor="middle" dominantBaseline="middle" fontSize={Math.min(0.2, w / 6)} fill="var(--color-sub)" fontFamily="var(--font-sans)">{kindLabel(lang, f.slot)}</text>
            )}
          </g>
        )
      })}
    </svg>
  )
}
