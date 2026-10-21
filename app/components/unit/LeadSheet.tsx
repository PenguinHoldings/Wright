'use client'

import { Check } from 'lucide-react'
import { useMemo, useState } from 'react'
import { track } from '@/lib/analytics'
import { money, t, type Lang } from '@/lib/i18n'
import Sheet from './Sheet'

export interface LeadContext {
  compound: { id: string; name: string }
  unit: { id: string; name: string }
  tier: string
  tiers: { id: string; label: string }[]
  choices: string
  total: number
}

const MOBILE = /^01[0125]\d{8}$/

/** "Get 3 quotes for my unit": a lead with a snapshot of the plan and every swap. */
export default function LeadSheet({ lang, open, onClose, ctx }: { lang: Lang; open: boolean; onClose: () => void; ctx: LeadContext }) {
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [handover, setHandover] = useState('')
  const [tier, setTier] = useState(ctx.tier)
  const [state, setState] = useState<'idle' | 'sending' | 'done' | 'error' | 'phone'>('idle')
  const months = useMemo(() => {
    const out: { id: string; label: string }[] = []
    const d = new Date()
    for (let i = 0; i < 24; i++) {
      const m = new Date(d.getFullYear(), d.getMonth() + i, 1)
      out.push({ id: `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}`, label: m.toLocaleDateString(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { month: 'long', year: 'numeric' }) })
    }
    return out
  }, [lang])
  const send = async (e: React.FormEvent) => {
    e.preventDefault()
    const digits = phone.replace(/[^\d]/g, '').replace(/^20/, '0')
    if (!MOBILE.test(digits)) { setState('phone'); return }
    setState('sending')
    const timing = handover || 'handed-over'
    const design = { kind: 'unit-quotes', compound: ctx.compound.id, unit: ctx.unit.id, tier, choices: tier === ctx.tier ? ctx.choices : '', total: ctx.total, lang, url: window.location.pathname, handover: timing }
    try {
      const r = await fetch('/api/leads', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, phone: digits, area: ctx.compound.name, wants: 'finishing', timing, design }) })
      // Past the daily limit, the request was already received today: it still reads as done.
      if (!r.ok && r.status !== 429) throw new Error(String(r.status))
      track('lead_submit', { compound: ctx.compound.id, unit: ctx.unit.id, tier, lang })
      setState('done')
    } catch { setState('error') }
  }
  const field = 'mt-1.5 h-12 w-full rounded-xl border border-rule bg-page px-3.5 text-[15.5px] outline-none focus:border-text'
  return (
    <Sheet open={open} onClose={onClose} title={t(lang, 'leadTitle')} closeLabel={t(lang, 'close')} testid="lead-sheet">
      {state === 'done' ? (
        <div data-testid="lead-done" className="py-8 text-center">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-text text-page"><Check className="h-7 w-7" /></span>
          <p className="mt-4 text-[19px] font-semibold">{t(lang, 'sent')}</p>
          <p className="mt-1.5 text-[15px] text-sub">{t(lang, 'sentBody')}</p>
        </div>
      ) : (
        <form onSubmit={send} className="flex flex-col gap-4">
          <p className="text-[14.5px] leading-relaxed text-sub">{t(lang, 'leadSub')}</p>
          <label className="text-[13.5px] font-medium">{t(lang, 'name')}
            <input data-testid="lead-name" required value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" className={field} />
          </label>
          <label className="text-[13.5px] font-medium">{t(lang, 'phone')}
            <input data-testid="lead-phone" required value={phone} onChange={(e) => { setPhone(e.target.value); if (state === 'phone') setState('idle') }} inputMode="tel" autoComplete="tel" dir="ltr" placeholder="010 1234 5678" className={`${field} text-start`} />
            <span className={`mt-1 block text-[12.5px] ${state === 'phone' ? 'text-warn' : 'text-sub'}`}>{state === 'phone' ? t(lang, 'badPhone') : t(lang, 'phoneHint')}</span>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-[13.5px] font-medium">{t(lang, 'compound')}
              <input readOnly value={ctx.compound.name} className={`${field} bg-wash text-sub`} />
            </label>
            <label className="text-[13.5px] font-medium">{t(lang, 'unit')}
              <input readOnly value={ctx.unit.name} className={`${field} bg-wash text-sub`} />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-[13.5px] font-medium">{t(lang, 'handoverMonth')}
              <select data-testid="lead-handover" value={handover} onChange={(e) => setHandover(e.target.value)} className={field}>
                <option value="">{t(lang, 'alreadyHanded')}</option>
                {months.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
              </select>
            </label>
            <label className="text-[13.5px] font-medium">{t(lang, 'tier')}
              <select value={tier} onChange={(e) => setTier(e.target.value)} className={field}>
                {ctx.tiers.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
              </select>
            </label>
          </div>
          {state === 'error' && <p className="text-[13.5px] text-warn">{t(lang, 'leadError')}</p>}
          <button data-testid="lead-send" disabled={state === 'sending'} className="mt-1 h-[52px] rounded-xl bg-text text-[16px] font-semibold text-page disabled:opacity-60">
            {state === 'sending' ? t(lang, 'sending') : t(lang, 'send')}
          </button>
          <p className="text-center text-[12.5px] text-sub">{t(lang, 'privacy')} · <bdi className="tabular">{money(lang, ctx.total)}</bdi></p>
        </form>
      )}
    </Sheet>
  )
}
