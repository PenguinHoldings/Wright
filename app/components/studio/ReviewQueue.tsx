'use client'

/**
 * The senior designer's queue (docs/archive/designer-agent.md §Review): every room the designer agent has
 * finished, newest first. Pending ones wait for a verdict; approved and changed ones are the record.
 */
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { SheetTitle } from '@/components/folio/Folio'
import { Note } from '@/components/folio/Pen'
import { apiFetch } from '@/lib/auth'

export interface ReviewRow { id: string; title: string; version: number; status: 'pending' | 'approved' | 'changes'; kit_id: string | null; room_id: string; created_at: string; reviewer: string | null }

const STATUS = { pending: 'Waiting for you', approved: 'Approved', changes: 'Changes asked' } as const
const FILTERS = ['pending', 'changes', 'approved'] as const

export default function ReviewQueue() {
  const [status, setStatus] = useState<(typeof FILTERS)[number]>('pending')
  const [rows, setRows] = useState<ReviewRow[] | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let live = true
    apiFetch(`/api/reviews?status=${status}`)
      .then(async (r) => { if (!r.ok) throw new Error(r.status === 403 ? 'This queue is for reviewers.' : `Could not load the queue (${r.status}).`); return r.json() })
      .then((j: { reviews: ReviewRow[] }) => { if (live) { setRows(j.reviews); setError('') } })
      .catch((e: Error) => { if (live) setError(e.message) })
    return () => { live = false }
  }, [status])

  return (
    <main className="folio-paper min-h-dvh">
      <section className="mx-auto max-w-4xl px-5 py-12">
        <SheetTitle eyebrow="Wright Studio · review" sub="Rooms the designer agent has finished. Mark them up, approve them, or send them back.">The review desk</SheetTitle>
        <div className="mt-8 flex gap-2">
          {FILTERS.map((f) => (
            <button key={f} data-testid={`queue-${f}`} onClick={() => { setRows(null); setStatus(f) }} className={`hand-box px-3.5 py-1.5 text-[13.5px] ${status === f ? 'border-graphite bg-graphite text-sheet' : 'border-graphite/40 text-graphite'}`}>{STATUS[f]}</button>
          ))}
        </div>
        {error && <p className="mt-8"><Note>{error}</Note></p>}
        {!error && rows === null && <p className="mt-8"><Note>Opening the queue…</Note></p>}
        {rows && rows.length === 0 && <p className="mt-8"><Note>Nothing here.</Note></p>}
        <ul data-testid="queue" className="mt-8 divide-y divide-graphite/15 border-y border-graphite/15">
          {rows?.map((r) => (
            <li key={r.id}>
              <Link href={`/studio/reviews/${r.id}`} data-testid="queue-row" className="flex items-baseline justify-between gap-4 py-4 hover:bg-sheet/60">
                <span>
                  <span className="font-[family-name:var(--font-serif)] text-[19px] text-graphite">{r.title}</span>
                  <span className="ml-3 font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-[0.12em] text-pencil">v{r.version}{r.kit_id ? ` · ${r.kit_id}` : ''}</span>
                </span>
                <span className="flex-none font-[family-name:var(--font-mono)] text-[11px] text-pencil">{new Date(r.created_at).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </main>
  )
}
