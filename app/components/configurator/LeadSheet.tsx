'use client'

import type { Design } from '@wright/engine'
import { Loader2, X } from 'lucide-react'
import { useState } from 'react'
import { track } from '@/lib/analytics'
import { apiFetch } from '@/lib/auth'

/**
 * "Make it real" (branch `app`): a name, a phone and what they want done, sent with the design.
 * Wright passes it to a designer, workshop or contractor by hand; nothing is charged here.
 */
const WANTS = [['everything', 'All of it'], ['furniture', 'The furniture'], ['finishing', 'The finishing'], ['design', 'More design help']] as const
const WHEN = ['This month', 'In 1–3 months', 'Later this year', 'Just exploring'] as const

export default function LeadSheet({ design, onClose }: { design: Design; onClose: () => void }) {
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [area, setArea] = useState('')
  const [wants, setWants] = useState<(typeof WANTS)[number][0]>('everything')
  const [timing, setTiming] = useState<string>(WHEN[1])
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'failed'>('idle')
  const valid = name.trim().length > 0 && /^\+?[0-9][0-9 -]{6,18}[0-9]$/.test(phone.trim())

  const send = async () => {
    setState('busy')
    try {
      const r = await apiFetch('/api/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, phone: phone.trim(), area, wants, timing, design }),
      })
      // Already asked today (the daily limit): it reached us, so say so rather than "try again".
      if (r.status === 429) { setState('done'); return }
      if (!r.ok) throw new Error(String(r.status))
      track('lead_sent', { wants, timing })
      setState('done')
    } catch {
      setState('failed')
    }
  }

  const field = 'mt-1 h-11 w-full border-b border-ink/25 bg-transparent text-[16px] outline-none focus:border-ink'
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/30 md:items-center" onClick={onClose}>
      <div data-testid="lead-sheet" role="dialog" aria-label="Make it real" className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-ground p-5 pb-8 md:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-4">
          <div><p className="plan-label text-brass">Make it real</p><h2 className="mt-1 text-[22px] font-medium tracking-[-0.015em]">Who should we call?</h2></div>
          <button aria-label="Close" onClick={onClose} className="grid h-9 w-9 place-items-center rounded-lg border border-ink/20"><X className="h-4 w-4" /></button>
        </div>
        {state === 'done' ? (
          <div data-testid="lead-done">
            <p className="mt-3 text-[15px] leading-6 text-ink-soft">Thank you, {name.split(' ')[0]}. We&apos;ll call you on {phone} to talk through your home and who can make it.</p>
            <button onClick={onClose} className="mt-6 h-[50px] w-full rounded-[10px] bg-ink text-[15px] font-medium text-ground">Back to my design</button>
          </div>
        ) : (
          <>
            <p className="mt-2 text-[14px] leading-6 text-ink-soft">Leave your number and we&apos;ll put you in touch with people who can build and furnish this design. Free, no commitment.</p>
            <label className="plan-label mt-5 block text-ink-soft">Your name<input data-testid="lead-name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} className={field} /></label>
            <label className="plan-label mt-4 block text-ink-soft">Mobile number<input data-testid="lead-phone" type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={40} placeholder="01x xxxx xxxx" className={field} /></label>
            <label className="plan-label mt-4 block text-ink-soft">Area or compound<input data-testid="lead-area" value={area} onChange={(e) => setArea(e.target.value)} maxLength={120} placeholder="New Cairo, Sheikh Zayed…" className={field} /></label>
            <p className="plan-label mt-5 text-ink-soft">What do you want done?</p>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {WANTS.map(([id, label]) => (
                <button key={id} data-testid={`lead-wants-${id}`} onClick={() => setWants(id)} aria-pressed={wants === id}
                  className={`h-9 rounded-md border px-3 text-[13.5px] ${wants === id ? 'border-ink bg-ink text-ground' : 'border-ink/25'}`}>{label}</button>
              ))}
            </div>
            <p className="plan-label mt-4 text-ink-soft">When?</p>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {WHEN.map((w) => (
                <button key={w} onClick={() => setTiming(w)} aria-pressed={timing === w}
                  className={`h-9 rounded-md border px-3 text-[13.5px] ${timing === w ? 'border-ink bg-ink text-ground' : 'border-ink/25'}`}>{w}</button>
              ))}
            </div>
            {state === 'failed' && <p role="alert" className="mt-4 text-[13px] text-ink">That didn&apos;t send. Check your connection and try again.</p>}
            <button data-testid="lead-send" disabled={!valid || state === 'busy'} onClick={() => void send()}
              className="mt-6 flex h-[50px] w-full items-center justify-center gap-2 rounded-[10px] bg-ink text-[15px] font-medium text-ground disabled:opacity-40">
              {state === 'busy' ? <Loader2 className="h-4 w-4 animate-spin" /> : <span className="h-1.5 w-1.5 rounded-full bg-brass-light" />}Send
            </button>
            <p className="mt-3 text-center text-[12px] text-mute">We only use your number to contact you about this home. <a href="/privacy" target="_blank" className="underline">Privacy</a></p>
          </>
        )}
      </div>
    </div>
  )
}
