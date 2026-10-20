'use client'

/**
 * Buy this room: the design's furniture as orders — each retailer's pieces with links straight to
 * their product pages, the workshop's made-to-measure pieces as one order request (no charge until
 * the workshop confirms), and what still needs a quote. What's due now and when it all arrives.
 */
import { BUY_LABEL, checkout, WORKSHOP, type Checkout, type Order } from '@wright/engine'
import { ArrowUpRight, Check, Loader2 } from 'lucide-react'
import Link from 'next/link'
import { useMemo, useState, useSyncExternalStore } from 'react'
import Header from '@/components/flow/Header'
import { apiFetch } from '@/lib/auth'
import { compiled, egpFull, useDesign } from '@/lib/design-store'
import { track } from '@/lib/analytics'
import PageSkeleton from '@/components/PageSkeleton'

const subscribe = () => () => {}

export default function BuyPage() {
  const client = useSyncExternalStore(subscribe, () => true, () => false)
  if (!client) return <PageSkeleton />
  return <Buy />
}

const readyBy = (days: number) => new Date(Date.now() + days * 86_400_000).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })

function Buy() {
  const design = useDesign((s) => s.design)
  if (!design) useDesign.getState().load()
  const d = useDesign.getState().design
  const c = useMemo(() => (d ? compiled(d) : null), [d])
  const co: Checkout | null = useMemo(() => (c ? checkout(c.bom.lines) : null), [c])
  if (!d || !c || !co) {
    return <main className="min-h-dvh bg-ground"><Header /><p className="px-5 py-16 text-center text-[14px] text-mute">No design yet. <Link href="/start" className="text-ink underline">Start one</Link>.</p></main>
  }
  const pieces = co.orders.reduce((n, o) => n + o.lines.length, 0)
  return (
    <main className="min-h-dvh bg-ground pb-16">
      <Header right={<Link href="/design" className="flex h-9 items-center rounded-full px-3 text-[13px] text-ink-soft hover:text-ink">Back to 3D</Link>} />
      <div className="mx-auto max-w-2xl px-4 pt-6">
        <p className="text-[12px] font-medium uppercase tracking-[0.08em] text-mute">Buy this home</p>
        <h1 className="mt-1 text-[28px] font-semibold leading-tight tracking-[-0.02em]">{pieces} pieces you can order today</h1>
        <div data-testid="buy-summary" className="mt-5 grid grid-cols-3 gap-2">
          <Stat label="Orderable now" value={egpFull(co.buyable)} />
          <Stat label="Due today" value={egpFull(co.dueNow)} hint="Retail in full, workshop deposit" />
          <Stat label="All in by" value={co.readyInDays ? readyBy(co.readyInDays) : '—'} hint={co.readyInDays ? `${Math.round(co.readyInDays / 7)} weeks` : undefined} />
        </div>

        <div className="mt-6 space-y-3">
          {co.orders.map((o) => (o.status === 'made_to_order' ? <WorkshopOrder key={o.seller} order={o} design={d} /> : <RetailOrder key={o.seller} order={o} />))}
        </div>

        {co.quotes.length > 0 && (
          <section data-testid="quotes" className="mt-3 rounded-3xl bg-panel p-5 shadow-[0_1px_0_var(--color-hairline)]">
            <div className="flex items-baseline justify-between">
              <h2 className="text-[15px] font-semibold">Needs a quote</h2>
              <span className="tabular text-[13px] text-mute">≈ {egpFull(co.quoteTotal)}</span>
            </div>
            <p className="mt-1 text-[12.5px] text-mute">Estimates until a real product or a workshop price is picked. Tap the piece in 3D to swap it for one you can buy.</p>
            <ul className="mt-3 space-y-1.5">
              {co.quotes.map((q, i) => <li key={i} className="flex justify-between gap-3 text-[13px]"><span className="text-ink-soft">{q.description}</span><span className="tabular text-mute">{egpFull(q.total)}</span></li>)}
            </ul>
          </section>
        )}
        <p className="mt-6 text-[11.5px] leading-5 text-mute">Retail prices are the retailers' listed prices when we last checked. {WORKSHOP.workshop} prices are its rate card for these sizes; it confirms before taking a deposit.</p>
      </div>
    </main>
  )
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-2xl bg-panel px-3.5 py-3 shadow-[0_1px_0_var(--color-hairline)]">
      <p className="text-[11.5px] text-mute">{label}</p>
      <p className="tabular mt-0.5 text-[15px] font-semibold leading-5">{value}</p>
      {hint && <p className="mt-0.5 text-[11px] text-mute">{hint}</p>}
    </div>
  )
}

function OrderHead({ order }: { order: Order }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <div>
        <h2 className="text-[15px] font-semibold">{order.seller}</h2>
        <p className="text-[12px] text-mute">{BUY_LABEL[order.status]} · {order.status === 'buy' ? `delivered in about ${order.leadDays} days` : `about ${Math.round(order.leadDays / 7)} weeks to make`}</p>
      </div>
      <span className="tabular text-[15px] font-semibold">{egpFull(order.total)}</span>
    </div>
  )
}

function RetailOrder({ order }: { order: Order }) {
  return (
    <section data-testid="order" data-seller={order.seller} className="rounded-3xl bg-panel p-5 shadow-[0_1px_0_var(--color-hairline)]">
      <OrderHead order={order} />
      <ul className="mt-3 divide-y divide-hairline">
        {order.lines.map((l, i) => (
          <li key={i} className="flex items-center justify-between gap-3 py-2 text-[13px]">
            <span className="min-w-0 text-ink-soft">{l.description}{l.qty > 1 ? ` ×${l.qty}` : ''}</span>
            <span className="flex flex-none items-center gap-3">
              <span className="tabular text-mute">{egpFull(l.total)}</span>
              {l.url && (
                <a href={l.url} target="_blank" rel="noopener noreferrer" onClick={() => track('buy_link', { seller: order.seller })} className="flex h-8 items-center gap-1 rounded-full bg-ink px-3 text-[12px] font-medium text-panel">
                  Buy <ArrowUpRight className="h-3.5 w-3.5" />
                </a>
              )}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

function WorkshopOrder({ order, design }: { order: Order; design: unknown }) {
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [note, setNote] = useState('')
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle')
  const [error, setError] = useState('')
  const send = async () => {
    setState('sending')
    try {
      const res = await apiFetch('/api/orders', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, phone, note, design, deposit: order.dueNow, lines: order.lines.map((l) => ({ description: l.description, qty: l.qty, total: l.total })) }),
      })
      if (!res.ok) throw new Error(res.status === 422 ? 'Check your name and phone number.' : `Could not send (${res.status}).`)
      track('workshop_order', { total: order.total })
      setState('sent')
    } catch (err) {
      setError((err as Error).message)
      setState('error')
    }
  }
  return (
    <section data-testid="order" data-seller={order.seller} className="rounded-3xl bg-panel p-5 shadow-[0_1px_0_var(--color-hairline)]">
      <OrderHead order={order} />
      <ul className="mt-3 divide-y divide-hairline">
        {order.lines.map((l, i) => (
          <li key={i} className="flex justify-between gap-3 py-2 text-[13px]"><span className="text-ink-soft">{l.description}{l.qty > 1 ? ` ×${l.qty}` : ''}</span><span className="tabular text-mute">{egpFull(l.total)}</span></li>
        ))}
      </ul>
      <p className="mt-3 text-[12.5px] text-ink-soft">Deposit <span className="tabular font-medium">{egpFull(order.dueNow)}</span> when the workshop confirms; the rest on delivery.</p>
      {state === 'sent' ? (
        <p data-testid="order-sent" className="mt-4 flex items-center gap-2 rounded-2xl bg-inset px-4 py-3 text-[13px]"><Check className="h-4 w-4" /> Sent. The workshop will call you to confirm sizes and finishes — nothing is charged until then.</p>
      ) : (
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          <input data-testid="order-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" autoComplete="name" className="h-11 rounded-xl bg-inset px-3.5 text-[14px] outline-none" />
          <input data-testid="order-phone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone" inputMode="tel" autoComplete="tel" className="h-11 rounded-xl bg-inset px-3.5 text-[14px] outline-none" />
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Anything the workshop should know (optional)" className="h-11 rounded-xl bg-inset px-3.5 text-[14px] outline-none sm:col-span-2" />
          <button data-testid="order-send" disabled={state === 'sending' || name.trim().length < 2 || phone.trim().length < 6} onClick={() => void send()} className="flex h-11 items-center justify-center gap-2 rounded-full bg-ink text-[13.5px] font-medium text-panel disabled:opacity-40 sm:col-span-2">
            {state === 'sending' && <Loader2 className="h-4 w-4 animate-spin" />} Request the workshop order
          </button>
          {state === 'error' && <p role="alert" className="text-[12.5px] text-mute sm:col-span-2">{error}</p>}
        </div>
      )}
    </section>
  )
}
