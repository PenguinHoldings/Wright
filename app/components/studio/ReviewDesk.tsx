'use client'

/**
 * One room on the review desk: the agent's version as the client would see it (the app's own 3D
 * from the room's fixed camera) and as a plan, with the agent's note, the checker's findings and
 * the bill. The senior designer pins notes to pieces on the plan or to points in the view, and
 * approves the room or sends it back; the agent revises from exactly these notes.
 */
import { Design, maybeEntry } from '@wright/engine'
import { planSvg, problems, sessionFromDesign, type Problem } from '@wright/engine/agent'
import dynamic from 'next/dynamic'
import { useEffect, useMemo, useState } from 'react'
import { Action, SheetTitle } from '@/components/folio/Folio'
import { Note } from '@/components/folio/Pen'
import { apiFetch } from '@/lib/auth'
import { compiled } from '@/lib/design-store'
import type { CameraView } from '@/viewer/Stage'

const Stage = dynamic(() => import('@/viewer/Stage'), { ssr: false })

export interface Markup { note: string; piece?: string | null; view: 'plan' | 'camera' | 'general'; x?: number | null; y?: number | null }
interface Review {
  id: string; title: string; version: number; status: 'pending' | 'approved' | 'changes'; brief: string; room_id: string; kit_id: string | null
  design: unknown; agent_note: string; markups: Markup[]; verdict_note: string; reviewer: string | null; parent_id: string | null
}

const money = (n: number) => `EGP ${Math.round(n).toLocaleString('en-US')}`

export default function ReviewDesk({ id }: { id: string }) {
  const [review, setReview] = useState<Review | null>(null)
  const [error, setError] = useState('')
  const [marks, setMarks] = useState<Markup[]>([])
  const [draft, setDraft] = useState<{ piece?: string; x?: number; y?: number; view: Markup['view'] } | null>(null)
  const [text, setText] = useState('')
  const [note, setNote] = useState('')
  const [sending, setSending] = useState(false)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    apiFetch(`/api/reviews/${id}`).then(async (r) => { if (!r.ok) throw new Error(r.status === 403 ? 'Reviewers only.' : `Not found (${r.status}).`); return r.json() })
      .then((j: Review) => setReview(j)).catch((e: Error) => setError(e.message))
  }, [id])

  const design = useMemo(() => (review ? Design.safeParse(review.design) : null), [review])
  const d = design?.success ? design.data : null
  const session = useMemo(() => (d && review ? sessionFromDesign(d, review.room_id) : null), [d, review])
  const svg = useMemo(() => (session ? planSvg(session.world, 70, session.styling) : ''), [session])
  const found: Problem[] = useMemo(() => (session ? problems(session) : []), [session])
  const model = useMemo(() => (d ? compiled(d).scene : null), [d])
  const view: CameraView = useMemo(() => ({ kind: 'room', roomId: review?.room_id ?? '', cameraId: 'fixed' }), [review?.room_id])
  const pieces = session?.world.pieces ?? []
  // The room's furniture, as priced (sessionFromDesign has registered its custom pieces).
  const total = useMemo(() => (session ? session.world.pieces.reduce((t, p) => t + (maybeEntry(p.entry)?.price_egp ?? 0), 0) : 0), [session])

  if (error) return <main className="folio-paper min-h-dvh px-5 py-16"><Note>{error}</Note></main>
  if (!review || !session || !model) return <main className="folio-paper min-h-dvh px-5 py-16"><Note>Opening the room…</Note></main>
  const open = review.status === 'pending'
  const all = open ? marks : review.markups

  const pin = (m: Omit<Markup, 'note'>) => { if (open) { setDraft({ piece: m.piece ?? undefined, x: m.x ?? undefined, y: m.y ?? undefined, view: m.view }); setText('') } }
  const addMark = () => { if (!draft || !text.trim()) return; setMarks([...marks, { ...draft, note: text.trim() }]); setDraft(null); setText('') }
  const send = async (status: 'approved' | 'changes') => {
    setSending(true)
    const r = await apiFetch(`/api/reviews/${id}/verdict`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status, markups: marks, note }) })
    setSending(false)
    if (r.ok) setReview(await r.json())
    else setError(`Could not save the verdict (${r.status}).`)
  }

  return (
    <main className="folio-paper min-h-dvh">
      <section className="mx-auto max-w-7xl px-5 py-10">
        <SheetTitle eyebrow={`Review · v${review.version}${review.kit_id ? ` · ${review.kit_id}` : ''} · ${review.status === 'pending' ? 'waiting for you' : review.status === 'approved' ? 'approved' : 'changes asked'}`}>{review.title}</SheetTitle>
        <div className="mt-8 grid gap-6 lg:grid-cols-[1.25fr_1fr]">
          <div className="space-y-6">
            <figure>
              <p className="eyebrow">As the client sees it — click to pin a note</p>
              <div data-testid="review-camera" className="relative mt-2 aspect-[3/2] overflow-hidden bg-sheet shadow-[0_2px_12px_rgba(37,39,42,0.12)]"
                onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); pin({ view: 'camera', x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }) }}>
                <Stage model={model} view={view} onReady={setReady} />
                {!ready && <div className="absolute inset-0 grid place-items-center bg-sheet"><Note>Building the room…</Note></div>}
                {all.map((m, i) => m.view === 'camera' && m.x != null && m.y != null && (
                  <span key={i} className="pointer-events-none absolute grid h-6 w-6 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-sepia font-[family-name:var(--font-mono)] text-[11px] text-sheet shadow" style={{ left: `${m.x * 100}%`, top: `${m.y * 100}%` }}>{i + 1}</span>
                ))}
              </div>
            </figure>
            <figure>
              <p className="eyebrow">The plan — click a piece to pin a note to it</p>
              <div data-testid="review-plan" className="mt-2 cursor-crosshair overflow-auto bg-sheet shadow-[0_2px_12px_rgba(37,39,42,0.12)] [&_svg]:h-auto [&_svg]:max-w-full"
                onClick={(e) => { const piece = (e.target as Element).getAttribute?.('data-piece'); if (piece) pin({ view: 'plan', piece }) }}
                dangerouslySetInnerHTML={{ __html: svg }} />
            </figure>
          </div>

          <aside className="space-y-6">
            <div className="bg-sheet p-5 shadow-[0_1px_6px_rgba(37,39,42,0.08)]">
              <p className="eyebrow">The agent's note</p>
              <p className="mt-2 font-[family-name:var(--font-serif)] text-[15.5px] leading-7 text-graphite">{review.agent_note || '—'}</p>
              {review.brief && <><p className="eyebrow mt-4">The brief</p><p className="mt-1 text-[13.5px] leading-6 text-pencil">{review.brief}</p></>}
            </div>

            {draft && (
              <div data-testid="markup-draft" className="hand-box-soft bg-sheet p-4">
                <p className="eyebrow">{draft.piece ? `Note on ${draft.piece}` : 'Note on this spot'}</p>
                <textarea data-testid="markup-text" autoFocus value={text} onChange={(e) => setText(e.target.value)} rows={2} placeholder="e.g. pull it 20 cm toward the sofa"
                  className="mt-2 w-full resize-none border-b border-graphite/40 bg-transparent py-1 text-[15px] outline-none placeholder:italic placeholder:text-pencil" />
                <div className="mt-2 flex gap-3"><button data-testid="markup-add" onClick={addMark} className="text-[13px] font-medium text-graphite underline underline-offset-4">Add note</button><button onClick={() => setDraft(null)} className="text-[13px] text-pencil">Cancel</button></div>
              </div>
            )}

            <div>
              <p className="eyebrow">{open ? 'Your notes' : `Notes by ${review.reviewer ?? 'the reviewer'}`}</p>
              {all.length === 0 && <p className="mt-2"><Note>{open ? 'Click the view or a piece on the plan to add a note.' : 'No notes.'}</Note></p>}
              <ol data-testid="markups" className="mt-2 space-y-2">
                {all.map((m, i) => (
                  <li key={i} className="flex items-start gap-2 text-[14px] leading-5">
                    <span className="mt-0.5 grid h-5 w-5 flex-none place-items-center rounded-full bg-sepia font-[family-name:var(--font-mono)] text-[10px] text-sheet">{i + 1}</span>
                    <span className="flex-1"><span className="font-[family-name:var(--font-mono)] text-[11px] uppercase text-pencil">{m.piece ?? m.view}</span> {m.note}</span>
                    {open && <button onClick={() => setMarks(marks.filter((_, k) => k !== i))} className="text-[12px] text-pencil">remove</button>}
                  </li>
                ))}
              </ol>
            </div>

            <div>
              <p className="eyebrow">The checker</p>
              {found.length === 0 ? <p className="mt-2"><Note>No problems found.</Note></p> : (
                <ul className="mt-2 space-y-1 text-[13px] leading-5">{found.map((p, i) => <li key={i} className={p.severity === 'error' ? 'text-[#b33a2b]' : 'text-pencil'}>{p.severity === 'error' ? 'Error' : 'Note'} — {p.message}</li>)}</ul>
              )}
            </div>

            <div>
              <p className="eyebrow">{pieces.length} pieces · {money(total)}</p>
              <ul className="mt-2 max-h-56 space-y-0.5 overflow-auto text-[13px] leading-5 text-graphite">{pieces.map((p) => <li key={p.id}><span className="font-[family-name:var(--font-mono)] text-[11px] text-pencil">{p.id}</span> {p.name}</li>)}</ul>
            </div>

            {open ? (
              <div className="space-y-3 border-t border-graphite/15 pt-5">
                <textarea data-testid="verdict-note" value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="A word for the agent (optional)"
                  className="w-full resize-none border-b border-graphite/40 bg-transparent py-1 text-[15px] outline-none placeholder:italic placeholder:text-pencil" />
                <div className="flex flex-wrap items-center gap-4">
                  <Action testId="verdict-approve" disabled={sending} onClick={() => send('approved')}>Approve</Action>
                  <button data-testid="verdict-changes" disabled={sending || (!marks.length && !note.trim())} onClick={() => send('changes')} className="hand-box-soft h-12 px-6 text-[15px] text-graphite disabled:opacity-30">Ask for changes</button>
                </div>
              </div>
            ) : (
              <p className="border-t border-graphite/15 pt-5"><Note className="text-[16px]">{review.status === 'approved' ? 'Approved' : 'Sent back for changes'}{review.verdict_note ? ` — ${review.verdict_note}` : ''}</Note></p>
            )}
          </aside>
        </div>
      </section>
    </main>
  )
}
