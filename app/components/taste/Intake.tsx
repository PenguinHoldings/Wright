'use client'

/**
 * The intake (docs/taste-intake.md): talk to your designer, swipe rooms, read your brief.
 * Everything a person says, keeps, passes or taps becomes evidence; the profile is re-fitted from
 * it after every answer, so what Wright has learned is always on screen.
 */
import {
  briefInput, deckImage, DECK_RUN, LIFESTYLE_LABEL, nextCard, styleSummary, tasteDesign, templateBrief, tokenLabel, traits, whyToken, Brief, type DeckCard, type Profile,
} from '@wright/engine'
import { ArrowUp, Check, Heart, Loader2, Undo2, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { track } from '@/lib/analytics'
import { apiFetch } from '@/lib/auth'
import { useTaste, type InterviewTurn } from '@/lib/taste-store'

const OPENING = {
  reply: "I'm your designer. Before any pictures — think of a place where you felt completely at home. Where was it, and what was it like?",
  quick: ['A hotel I loved', "My family's home", "A friend's place", 'Somewhere by the sea'],
}

const heardLabel = (h: string) => (h.startsWith('!') ? `not ${tokenLabel(h.slice(1))}` : tokenLabel(h))

// ─── Talk ──────────────────────────────────────────────────────────────────

export function Talk() {
  const chat = useTaste((s) => s.chat)
  const quick = useTaste((s) => s.quick)
  const talked = useTaste((s) => s.talked)
  const lifestyle = useTaste((s) => s.lifestyle)
  const opened = useTaste((s) => s.opened)
  const said = useTaste((s) => s.said)
  const heard = useTaste((s) => s.heard)
  const skip = useTaste((s) => s.skipTalk)
  const go = useTaste((s) => s.go)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const end = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (chat.length) return
    apiFetch('/api/taste/interview/opening').then((r) => (r.ok ? r.json() : OPENING)).catch(() => OPENING).then((o: typeof OPENING) => opened(o.reply, o.quick))
  }, [chat.length, opened])
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }) }, [chat.length, busy])

  const send = async (answer: string) => {
    const t = answer.trim()
    if (!t || busy) return
    said(t)
    setText('')
    setBusy(true)
    const messages = [...useTaste.getState().chat].map((m) => ({ role: m.role, text: m.text }))
    try {
      const res = await apiFetch('/api/taste/interview', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages, lifestyle: lifestyle.map((l) => LIFESTYLE_LABEL[l as keyof typeof LIFESTYLE_LABEL] ?? l) }) })
      if (!res.ok) throw new Error(String(res.status))
      const turn = (await res.json()) as InterviewTurn
      heard(turn)
      track('taste_talk', { turn: messages.filter((m) => m.role === 'person').length, signals: turn.signals.length, model: turn.model ?? '' })
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="mx-auto flex min-h-[calc(100dvh-60px)] max-w-2xl flex-col px-5 pt-6">
      <div className="flex items-baseline justify-between gap-4">
        <h1 data-testid="taste-title" className="text-[24px] font-semibold tracking-[-0.02em] md:text-[30px]">Meet your designer</h1>
        {!talked && <button data-testid="talk-skip" onClick={skip} className="flex-none text-[13px] text-mute hover:text-ink">Skip to pictures</button>}
      </div>
      <p className="mt-1 text-[14px] text-ink-soft">A few questions about how you live. Answer in your own words, or tap one.</p>
      <ol data-testid="talk-thread" className="mt-6 flex-1 space-y-4 pb-4">
        {chat.map((m, i) => m.role === 'designer' ? (
          <li key={i} className="flex gap-3">
            <span aria-hidden className="mt-1.5 h-2.5 w-2.5 flex-none rounded-full bg-brass" />
            <p data-testid="talk-designer" className="text-[16px] leading-6">{m.text}</p>
          </li>
        ) : (
          <li key={i} className="flex flex-col items-end">
            <p className="max-w-[85%] rounded-3xl rounded-br-lg bg-ink px-4 py-2.5 text-[15px] leading-6 text-panel">{m.text}</p>
            {m.heard && m.heard.length > 0 && (
              <p data-testid="talk-heard" className="mt-1.5 max-w-[85%] text-right text-[12px] text-mute">Heard: {[...new Set(m.heard.map(heardLabel))].join(' · ')}</p>
            )}
          </li>
        ))}
        {busy && <li className="flex items-center gap-3 text-[13px] text-mute"><span className="h-2.5 w-2.5 rounded-full bg-brass/50" /><Loader2 className="h-3.5 w-3.5 animate-spin" />Your designer is writing…</li>}
        {failed && !busy && <li className="text-[13px] text-mute">I lost the line for a moment. Carry on with pictures — I&apos;ll learn from those.</li>}
      </ol>
      <div ref={end} />
      <div className="sticky bottom-0 -mx-5 border-t border-hairline bg-ground/95 px-5 pb-5 pt-3 backdrop-blur">
        {talked || failed ? (
          <button data-testid="talk-next" onClick={() => go('swipe')} className="h-12 w-full rounded-full bg-ink text-[15px] font-medium text-panel">Show me some rooms</button>
        ) : (
          <>
            {quick.length > 0 && !busy && (
              <div className="mb-2.5 flex flex-wrap gap-2">
                {quick.map((q) => <button key={q} data-testid="talk-quick" onClick={() => send(q)} className="rounded-full bg-panel px-3.5 py-2 text-[13px] shadow-[inset_0_0_0_1px_var(--color-hairline)] hover:shadow-[inset_0_0_0_1px_var(--color-ink)]">{q}</button>)}
              </div>
            )}
            <form onSubmit={(e) => { e.preventDefault(); send(text) }} className="flex items-end gap-2">
              <textarea
                data-testid="talk-input" value={text} rows={1} placeholder="Type your answer…" disabled={busy}
                onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(text) } }}
                className="max-h-32 min-h-11 flex-1 resize-none rounded-3xl bg-panel px-4 py-2.5 text-[15px] shadow-[inset_0_0_0_1px_var(--color-hairline)] outline-none focus:shadow-[inset_0_0_0_1.5px_var(--color-ink)]"
              />
              <button data-testid="talk-send" type="submit" aria-label="Send" disabled={busy || !text.trim()} className="grid h-11 w-11 flex-none place-items-center rounded-full bg-ink text-panel disabled:opacity-30"><ArrowUp className="h-5 w-5" /></button>
            </form>
          </>
        )}
      </div>
    </section>
  )
}

// ─── Swipe ─────────────────────────────────────────────────────────────────

type Mark = 'love' | 'dislike'

export function Swipe() {
  const evidence = useTaste((s) => s.evidence)
  const profile = useTaste((s) => s.profile)
  const swiped = useTaste((s) => s.swiped)
  const undo = useTaste((s) => s.undoSwipe)
  const go = useTaste((s) => s.go)
  const card = useMemo(() => nextCard(evidence), [evidence])
  const count = evidence.filter((e) => e.kind === 'swipe').length
  const [marks, setMarks] = useState<{ card: string; m: Record<number, Mark> }>({ card: '', m: {} })
  const m = card && marks.card === card.id ? marks.m : {}
  const [drag, setDrag] = useState<{ x: number; y: number; from?: [number, number] }>({ x: 0, y: 0 })
  const learned = useMemo(() => (profile ? traits(profile, 4) : { loves: [], avoids: [] }), [profile])
  useEffect(() => { if (!card) go('pairs') }, [card, go])
  if (!card) return <p className="px-5 py-16 text-center text-[13px] text-mute"><Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" />Learning…</p>

  const decide = (verdict: 'keep' | 'pass' | 'love') => {
    const loved = Object.entries(m).filter(([, v]) => v === 'love').map(([k]) => Number(k))
    const disliked = Object.entries(m).filter(([, v]) => v === 'dislike').map(([k]) => Number(k))
    swiped(card.id, verdict, loved, disliked)
    setDrag({ x: 0, y: 0 })
    track('taste_swipe', { card: card.id, verdict, n: count + 1, details: loved.length + disliked.length })
  }
  const cycle = (k: number) => setMarks({ card: card.id, m: { ...m, [k]: m[k] === undefined ? 'love' : m[k] === 'love' ? 'dislike' : (undefined as unknown as Mark) } })
  const up = () => {
    const { x, y } = drag
    if (x > 90) decide('keep')
    else if (x < -90) decide('pass')
    else if (y < -90) decide('love')
    else setDrag({ x: 0, y: 0 })
  }
  const tilt = drag.x / 18

  return (
    <section className="mx-auto flex max-w-3xl flex-col px-5 pb-6 pt-5 md:pt-8">
      <div className="flex items-center justify-between gap-4">
        <h1 data-testid="taste-title" className="text-[22px] font-semibold tracking-[-0.02em] md:text-[28px]">Could you live here?</h1>
        <span data-testid="swipe-count" className="flex-none text-[12px] text-mute tabular">{count + 1} of up to {DECK_RUN.max}</span>
      </div>
      <div className="mt-2 h-0.5 overflow-hidden rounded-full bg-hairline"><div className="h-full bg-brass transition-all" style={{ width: `${Math.min(100, ((count + 1) / DECK_RUN.max) * 100)}%` }} /></div>
      <div
        data-testid="swipe-card" data-card={card.id}
        onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture?.(e.pointerId); setDrag({ x: 0, y: 0, from: [e.clientX, e.clientY] }) }}
        onPointerMove={(e) => { if (drag.from) setDrag({ ...drag, x: e.clientX - drag.from[0], y: e.clientY - drag.from[1] }) }}
        onPointerUp={up} onPointerCancel={() => setDrag({ x: 0, y: 0 })}
        className="relative mt-4 aspect-[4/5] touch-none select-none overflow-hidden rounded-3xl bg-inset md:aspect-[3/2]"
        style={{ transform: `translate(${drag.x}px, ${Math.min(0, drag.y)}px) rotate(${tilt}deg)`, transition: drag.from ? 'none' : 'transform 0.25s' }}
      >
        <img key={card.id} src={deckImage(card.id)} alt="" draggable={false} className="h-full w-full object-cover" />
        {drag.x > 40 && <span className="absolute left-4 top-4 rounded-full bg-panel/95 px-3 py-1 text-[13px] font-semibold text-ink">Keep</span>}
        {drag.x < -40 && <span className="absolute right-4 top-4 rounded-full bg-panel/95 px-3 py-1 text-[13px] font-semibold text-mute">Not for me</span>}
        {drag.y < -40 && Math.abs(drag.x) < 40 && <span className="absolute inset-x-0 top-4 mx-auto w-fit rounded-full bg-brass px-3 py-1 text-[13px] font-semibold text-panel">Love</span>}
      </div>
      <p className="mt-4 text-[12.5px] text-mute">Tap what catches your eye — once to love it, twice if it&apos;s not for you.</p>
      <div data-testid="swipe-elements" className="mt-2 flex flex-wrap gap-2">
        {card.elements.map((el, k) => (
          <button key={k} data-testid={`element-${k}`} data-mark={m[k] ?? ''} onClick={() => cycle(k)}
            className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] ${m[k] === 'love' ? 'bg-brass text-panel' : m[k] === 'dislike' ? 'bg-inset text-mute line-through' : 'bg-panel shadow-[inset_0_0_0_1px_var(--color-hairline)]'}`}>
            {m[k] === 'love' && <Heart className="h-3.5 w-3.5 fill-current" />}{el.label.charAt(0).toUpperCase() + el.label.slice(1)}
          </button>
        ))}
      </div>
      <div className="mt-5 grid grid-cols-3 gap-2">
        <button data-testid="swipe-pass" onClick={() => decide('pass')} className="flex h-12 items-center justify-center gap-1.5 rounded-full bg-panel text-[14px] font-medium shadow-[inset_0_0_0_1px_var(--color-hairline)]"><X className="h-4 w-4" />Not for me</button>
        <button data-testid="swipe-love" onClick={() => decide('love')} className="flex h-12 items-center justify-center gap-1.5 rounded-full bg-brass text-[14px] font-medium text-panel"><Heart className="h-4 w-4" />Love</button>
        <button data-testid="swipe-keep" onClick={() => decide('keep')} className="flex h-12 items-center justify-center gap-1.5 rounded-full bg-ink text-[14px] font-medium text-panel"><Check className="h-4 w-4" />I could</button>
      </div>
      <div className="mt-5 flex min-h-6 flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-mute">
        {(learned.loves.length > 0 || learned.avoids.length > 0) && <span>Learning:</span>}
        {learned.loves.map((t) => <span key={t.token} data-testid="swipe-learned" className="rounded-full bg-inset px-2.5 py-0.5 text-ink-soft">{t.label}</span>)}
        {learned.avoids.map((t) => <span key={t.token} className="rounded-full bg-inset px-2.5 py-0.5 text-mute line-through">{t.label}</span>)}
      </div>
      <div className="mt-4 flex items-center justify-between text-[13px] text-mute">
        {count > 0 ? <button data-testid="swipe-undo" onClick={undo} className="flex items-center gap-1 hover:text-ink"><Undo2 className="h-3.5 w-3.5" />Undo</button> : <span />}
        {count >= 8 && <button data-testid="swipe-enough" onClick={() => go('pairs')} className="hover:text-ink">That&apos;s enough — next</button>}
      </div>
    </section>
  )
}

// ─── The brief ─────────────────────────────────────────────────────────────

const ROOM_NAME: Record<string, string> = { reception: 'Reception', living: 'Family living', dining: 'Dining', master: 'Master bedroom', kids: "Children's rooms", guest: 'Guest room', kitchen: 'Kitchen', bath: 'Bathrooms', study: 'Study', entrance: 'Entrance', balcony: 'Balcony' }

/** The evidence a brief was written from — a new answer makes it stale. */
const briefKey = (p: Profile) => `${p.evidence?.length ?? 0}:${p.vetoes.join(',')}`

export function BriefLetter({ planId, profile }: { planId: string; profile: Profile }) {
  const notes = useTaste((s) => s.notes)
  const lifestyle = useTaste((s) => s.lifestyle)
  const setBrief = useTaste((s) => s.setBrief)
  const corrected = useTaste((s) => s.corrected)
  // The brief in flight (a ref: starting a request is not a render).
  const writing = useRef<string | null>(null)
  const key = briefKey(profile)
  const [wrote, setWrote] = useState<string | null>(profile.brief ? key : null)
  const genre = useMemo(() => styleSummary(tasteDesign(planId, profile)).name, [planId, profile])

  useEffect(() => {
    if (wrote === key || writing.current === key) return
    writing.current = key
    const draft: Brief = { headline: '', story: '', genre, rooms: notes.rooms, tensions: [], anchors: notes.anchors, keep: notes.keep, by: 'template' }
    const input = briefInput({ ...profile, brief: draft }, lifestyle.map((l) => LIFESTYLE_LABEL[l as keyof typeof LIFESTYLE_LABEL] ?? l))
    const fallback = templateBrief({ ...profile, brief: draft }, genre)
    apiFetch('/api/taste/brief', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ evidence: input, genre }) })
      .then(async (r) => (r.status === 200 ? Brief.parse({ ...(await r.json()), by: 'designer' }) : fallback))
      .catch(() => fallback)
      .then((b) => {
        // Whatever the model wrote, what they told us about rooms and belongings stays.
        setBrief({ ...b, rooms: { ...notes.rooms, ...b.rooms }, anchors: b.anchors.length ? b.anchors : notes.anchors, keep: b.keep.length ? b.keep : notes.keep })
        writing.current = null
        setWrote(key)
      })
  }, [key, wrote, genre, notes, lifestyle, profile, setBrief])

  const b = profile.brief
  const t = useMemo(() => traits(profile, 5), [profile])
  /** "That's not me": a correction is the strongest thing they can say. */
  const notMe = (token: string, label: string, love: boolean) => {
    corrected(token, love ? -1 : 1, label)
    track('taste_brief_correct', { token })
  }

  if (!b || wrote !== key) {
    return <div data-testid="brief-writing" className="rounded-3xl bg-panel p-6 text-[14px] text-mute shadow-[inset_0_0_0_1px_var(--color-hairline)]"><Loader2 className="mb-2 h-5 w-5 animate-spin" />Your designer is writing your brief…</div>
  }
  return (
    <article data-testid="brief" data-by={b.by} className="rounded-3xl bg-panel p-5 shadow-[inset_0_0_0_1px_var(--color-hairline)] md:p-7">
      <p className="text-[12px] font-medium uppercase tracking-[0.08em] text-brass">Your brief · {b.genre || genre}</p>
      <h2 data-testid="brief-headline" className="mt-2 text-[24px] font-semibold leading-8 tracking-[-0.02em] md:text-[28px] md:leading-9">{b.headline}</h2>
      <p data-testid="brief-story" className="mt-3 text-[15px] leading-7 text-ink-soft">{b.story}</p>
      {Object.keys(b.rooms).length > 0 && (
        <dl className="mt-5 space-y-2 border-t border-hairline pt-4">
          {Object.entries(b.rooms).map(([r, feel]) => (
            <div key={r} className="grid grid-cols-[7.5rem_1fr] gap-3 text-[13.5px] leading-5"><dt className="font-medium">{ROOM_NAME[r] ?? r}</dt><dd className="text-ink-soft">{feel}</dd></div>
          ))}
        </dl>
      )}
      {b.tensions.length > 0 && (
        <div className="mt-5 border-t border-hairline pt-4">
          <p className="text-[12px] font-medium uppercase tracking-[0.06em] text-mute">Where you pull two ways</p>
          {b.tensions.map((x) => <p key={x.between} className="mt-2 text-[13.5px] leading-5"><span className="font-medium">{x.between}.</span> <span className="text-ink-soft">{x.resolve}</span></p>)}
        </div>
      )}
      {(b.anchors.length > 0 || b.keep.length > 0) && (
        <div className="mt-4 flex flex-wrap gap-1.5 text-[12.5px]">
          {b.anchors.map((a) => <span key={a} className="rounded-full bg-inset px-3 py-1">{a}</span>)}
          {b.keep.map((k) => <span key={k} className="rounded-full bg-inset px-3 py-1">Keeping: {k}</span>)}
        </div>
      )}
      <div className="mt-5 border-t border-hairline pt-4">
        <p className="text-[12px] font-medium uppercase tracking-[0.06em] text-mute">What I heard — tap anything that isn&apos;t you</p>
        <ul data-testid="brief-heard" className="mt-2 space-y-2">
          {[...t.loves.map((x) => ({ ...x, love: true })), ...t.avoids.map((x) => ({ ...x, love: false }))].map((x) => (
            <li key={x.token} className="flex items-start justify-between gap-3 text-[13.5px] leading-5">
              <span><span className="font-medium">{x.love ? '' : 'Not '}{x.label}</span>{whyToken(profile.evidence ?? [], x.token, 1).map((w) => <span key={w} className="text-mute"> — {w}</span>)}</span>
              <button data-testid="brief-notme" onClick={() => notMe(x.token, x.label, x.love)} className="flex-none text-[12px] text-mute underline underline-offset-2 hover:text-ink">Not me</button>
            </li>
          ))}
        </ul>
      </div>
    </article>
  )
}

export type { DeckCard }
