'use client'

/**
 * The intake (docs/archive/taste-intake.md) as a designer's folio: a conversation the designer marks up
 * with a pen, a table of references you pin to your own board, and a brief written as a letter.
 * Everything a person says, picks or taps becomes evidence; the profile is re-fitted after every
 * answer, and the designer's notes in the margin show what it has understood.
 */
import {
  briefInput, deckCard, deckImage, LIFESTYLE_LABEL, nextCard, profileFromEvidence, styleSummary, tasteDesign, templateBrief, traits, whyToken, Brief, type Evidence, type Profile,
} from '@wright/engine'
import { ArrowUp } from 'lucide-react'
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { Action, HandChip, SheetTitle } from '@/components/folio/Folio'
import { Stamp } from '@/components/folio/Desk'
import { Arrow, Circle, Note, Strike, Tape, tilt, Underline } from '@/components/folio/Pen'
import { track } from '@/lib/analytics'
import { QUICK_SWIPES, startDesigning } from '@/lib/quick-start'
import { useRouter } from 'next/navigation'
import { apiFetch } from '@/lib/auth'
import { useTaste, type InterviewTurn, type Turn } from '@/lib/taste-store'

const opening = (name: string) => ({
  reply: `${name ? `${name}, before` : 'Before'} we look at a single picture — think of a place where you felt completely at home. Where was it, and what was it like?`,
  quick: ['A hotel I still think about', "My family's old flat", "A friend's house", 'Somewhere by the sea'],
})

// ─── Conversation ──────────────────────────────────────────────────────────

/** Their answer with the designer's underlines under the words that told it something. */
function Marked({ text, marks, seed }: { text: string; marks: { quote: string; label: string }[]; seed: string }) {
  const spans: { at: number; end: number }[] = []
  const low = text.toLowerCase()
  for (const m of marks) {
    const q = m.quote.trim().replace(/^["“]|["”]$/g, '').toLowerCase()
    const at = q.length > 2 ? low.indexOf(q) : -1
    if (at >= 0 && !spans.some((s) => at < s.end && at + q.length > s.at)) spans.push({ at, end: at + q.length })
  }
  spans.sort((a, b) => a.at - b.at)
  const out: React.ReactNode[] = []
  let i = 0
  spans.forEach((s, k) => {
    out.push(text.slice(i, s.at))
    out.push(<Underline key={k} seed={`${seed}${k}`} delay={250 + k * 220}>{text.slice(s.at, s.end)}</Underline>)
    i = s.end
  })
  out.push(text.slice(i))
  return <>{out}</>
}

export function Talk() {
  const chat = useTaste((s) => s.chat)
  const quick = useTaste((s) => s.quick)
  const talked = useTaste((s) => s.talked)
  const name = useTaste((s) => s.names.me.trim())
  const lifestyle = useTaste((s) => s.lifestyle)
  const opened = useTaste((s) => s.opened)
  const said = useTaste((s) => s.said)
  const picked = useTaste((s) => s.picked)
  const heard = useTaste((s) => s.heard)
  const skip = useTaste((s) => s.skipTalk)
  const go = useTaste((s) => s.go)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const end = useRef<HTMLDivElement>(null)

  useEffect(() => { if (!chat.length) { const o = opening(name); opened(o.reply, o.quick) } }, [chat.length, opened, name])
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }) }, [chat.length, busy])

  const ask = async () => {
    setBusy(true)
    const all = useTaste.getState().chat
    const messages = all.map((m) => ({ role: m.role, text: m.text }))
    try {
      const res = await apiFetch('/api/taste/interview', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages, name, shown: all.filter((m) => m.show?.length).length, lifestyle: lifestyle.map((l) => LIFESTYLE_LABEL[l as keyof typeof LIFESTYLE_LABEL] ?? l) }),
      })
      if (!res.ok) throw new Error(String(res.status))
      const turn = (await res.json()) as InterviewTurn
      heard(turn)
      track('taste_talk', { turn: messages.filter((m) => m.role === 'person').length, signals: turn.signals.length, show: turn.show?.length ?? 0, model: turn.model ?? '' })
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }
  const send = (answer: string) => { const t = answer.trim(); if (!t || busy) return; said(t); setText(''); void ask() }
  const choose = (turn: Turn, id: string) => {
    if (busy || turn.picked) return
    const c = deckCard(id)
    picked(id, (turn.show ?? []).filter((x) => x !== id), `This one — the ${c ? `${c.genre.toLowerCase()} ${c.room === 'detail' ? 'detail' : c.room}` : 'photo'}.`)
    void ask()
  }
  const lastDesigner = chat.findLastIndex((m) => m.role === 'designer')

  return (
    <section className="mx-auto grid max-w-6xl gap-x-10 px-5 pt-8 md:grid-cols-[1fr_15rem] md:pt-12">
      <div className="min-w-0">
        <div className="flex items-start justify-between gap-4">
          <SheetTitle eyebrow="Conversation · first meeting">Tell me how you live.</SheetTitle>
          {!talked && <button data-testid="talk-skip" onClick={skip} className="mt-1 flex-none text-[13px] text-pencil underline decoration-graphite/30 underline-offset-4 hover:text-graphite">Skip to pictures</button>}
        </div>
        <ol data-testid="talk-thread" className="mt-10 space-y-8 pb-10">
          {chat.map((m, i) => m.role === 'designer' ? (
            <li key={i} className="ink-in">
              <p className="eyebrow">Your designer</p>
              <p data-testid="talk-designer" className="mt-1.5 max-w-2xl font-[family-name:var(--font-serif)] text-[21px] leading-[1.45] text-graphite md:text-[23px]">{m.text}</p>
              {m.show && m.show.length > 0 && (
                <div data-testid="talk-photos" className="mt-5 grid max-w-2xl grid-cols-3 gap-3 md:gap-5">
                  {m.show.map((id) => {
                    const img = (
                      <button data-testid="talk-photo" disabled={busy || !!m.picked || i !== lastDesigner} onClick={() => choose(m, id)}
                        className={`relative block w-full bg-sheet p-1.5 pb-5 shadow-[0_1px_3px_rgba(37,39,42,0.12)] transition-opacity md:p-2 md:pb-6 ${m.picked && m.picked !== id ? 'opacity-40' : ''}`} style={{ transform: tilt(id, 2) }}>
                        <Tape seed={id} />
                        <img src={deckImage(id)} alt="" className="aspect-[4/5] w-full object-cover" />
                      </button>
                    )
                    return <div key={id}>{m.picked === id ? <Circle seed={id} className="w-full">{img}</Circle> : img}</div>
                  })}
                </div>
              )}
            </li>
          ) : (
            <li key={i} className="ink-in grid gap-x-6 md:grid-cols-[1fr_auto] md:pl-10">
              <div>
                <p className="eyebrow">{name || 'You'}</p>
                <p className="mt-1.5 max-w-2xl text-[16.5px] leading-7 text-graphite"><Marked text={m.text} marks={m.marks ?? []} seed={`${i}`} /></p>
              </div>
              {m.marks && m.marks.length > 0 && (
                <p data-testid="talk-heard" className="mt-2 flex max-w-[15rem] items-start gap-1.5 md:mt-6">
                  <Arrow seed={`${i}a`} className="mt-0.5 flex-none rotate-180 md:rotate-0" />
                  <Note className="ink-in">{[...new Set(m.marks.map((x) => x.label))].slice(0, 5).join(' · ')}</Note>
                </p>
              )}
            </li>
          ))}
          {busy && <li className="flex items-center gap-2"><Note>writing</Note><span className="flex gap-1">{[0, 1, 2].map((k) => <span key={k} className="h-1 w-1 animate-pulse rounded-full bg-sepia" style={{ animationDelay: `${k * 200}ms` }} />)}</span></li>}
          {failed && !busy && <li><Note>The line dropped. Let&apos;s carry on with pictures; I&apos;ll learn from those.</Note></li>}
        </ol>
        <div ref={end} />
        <div className="sticky bottom-0 -mx-5 border-t border-graphite/10 bg-paper/95 px-5 pb-5 pt-4 backdrop-blur-sm">
          {talked || failed ? (
            <Action testId="talk-next" onClick={() => go('swipe')}>Show me some rooms</Action>
          ) : (
            <>
              {quick.length > 0 && !busy && (
                <div className="mb-4 flex flex-wrap gap-2">{quick.map((q) => <HandChip key={q} testId="talk-quick" onClick={() => send(q)}>{q}</HandChip>)}</div>
              )}
              <form onSubmit={(e) => { e.preventDefault(); send(text) }} className="flex items-end gap-3">
                <textarea
                  data-testid="talk-input" value={text} rows={1} placeholder="Write your answer…" disabled={busy}
                  onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(text) } }}
                  className="max-h-32 min-h-11 flex-1 resize-none border-b-[1.5px] border-graphite/40 bg-transparent px-0 py-2 text-[16.5px] leading-7 text-graphite outline-none placeholder:font-[family-name:var(--font-serif)] placeholder:italic placeholder:text-pencil focus:border-graphite"
                />
                <button data-testid="talk-send" type="submit" aria-label="Send" disabled={busy || !text.trim()} className="grid h-11 w-11 flex-none place-items-center rounded-full bg-graphite text-sheet disabled:opacity-25"><ArrowUp className="h-5 w-5" /></button>
              </form>
            </>
          )}
        </div>
      </div>
      <aside className="hidden md:block">
        <div className="sticky top-24 space-y-3 border-l border-graphite/15 pl-5">
          <p className="eyebrow">In the margin</p>
          <Note className="block">I&apos;ll underline what tells me something. You don&apos;t need design words — describe places, habits, what annoys you.</Note>
        </div>
      </aside>
    </section>
  )
}

// ─── References: the table and your board ──────────────────────────────────

type Mark = 'love' | 'dislike'

/** Pushpin colours: clay, Nile blue, ochre, sage, oxblood. */
const PINS = ['#b8674a', '#5b7794', '#c99a3e', '#7d8f6c', '#9e3b32']

/**
 * The designer's margin notes while you pin: a line the first time Wright becomes sure of
 * something ("You keep choosing curved." / "No grey. Noted."), in the order it learned them.
 */
function useDesignerNotes(evidence: Evidence[]) {
  return useMemo(() => {
    const seen = new Set<string>()
    const notes: { token: string; text: string }[] = []
    const idx = evidence.map((e, i) => (e.kind === 'swipe' ? i : -1)).filter((i) => i >= 0)
    for (const i of idx.slice(2)) {
      const t = traits(profileFromEvidence(evidence.slice(0, i + 1)), 3)
      for (const x of t.loves) if (!seen.has(x.token)) { seen.add(x.token); notes.push({ token: x.token, text: `You keep choosing ${x.label}.` }) }
      for (const x of t.avoids) if (!seen.has(x.token)) { seen.add(x.token); notes.push({ token: x.token, text: `No ${x.label}. Noted.` }) }
    }
    return notes.slice(-4)
  }, [evidence])
}

export function Swipe() {
  const evidence = useTaste((s) => s.evidence)
  const profile = useTaste((s) => s.profile)
  const swiped = useTaste((s) => s.swiped)
  const undo = useTaste((s) => s.undoSwipe)
  const planId = useTaste((s) => s.planId)
  const router = useRouter()
  const card = useMemo(() => nextCard(evidence), [evidence])
  // The app's short path: a few rooms, then the designer starts on the reception.
  const design = () => { const p = useTaste.getState().profile; if (!planId || !p) return; track('taste_done', { swipes: count, quick: true }); startDesigning(planId, p); router.push('/design') }
  const swipes = evidence.filter((e): e is Extract<Evidence, { kind: 'swipe' }> => e.kind === 'swipe')
  const count = swipes.length
  const board = swipes.filter((e) => e.verdict !== 'pass').slice(-9)
  const notes = useDesignerNotes(evidence)
  const learned = useMemo(() => (profile ? traits(profile, 3) : { loves: [], avoids: [] }), [profile])
  const [marks, setMarks] = useState<{ card: string; m: Record<number, Mark> }>({ card: '', m: {} })
  const m = card && marks.card === card.id ? marks.m : {}
  const [drag, setDrag] = useState<{ x: number; y: number; from?: [number, number] }>({ x: 0, y: 0 })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (!card) design() }, [card])
  if (!card) return <p className="px-5 py-16 text-center"><Note>Laying out your board…</Note></p>

  const decide = (verdict: 'keep' | 'pass' | 'love') => {
    const loved = Object.entries(m).filter(([, v]) => v === 'love').map(([k]) => Number(k))
    const disliked = Object.entries(m).filter(([, v]) => v === 'dislike').map(([k]) => Number(k))
    swiped(card.id, verdict, loved, disliked)
    setDrag({ x: 0, y: 0 })
    track('taste_swipe', { card: card.id, verdict, n: count + 1, details: loved.length + disliked.length })
  }
  const cycle = (k: number) => {
    const next = { ...m }
    if (m[k] === undefined) next[k] = 'love'
    else if (m[k] === 'love') next[k] = 'dislike'
    else delete next[k]
    setMarks({ card: card.id, m: next })
  }
  const up = () => {
    const { x, y } = drag
    if (x > 90) decide('keep')
    else if (x < -90) decide('pass')
    else if (y < -90) decide('love')
    else setDrag({ x: 0, y: 0 })
  }

  return (
    <section className="mx-auto grid max-w-6xl gap-x-12 px-5 pb-10 pt-8 md:grid-cols-[1fr_19rem] md:pt-10">
      <div className="min-w-0">
        <div className="flex items-end justify-between gap-4">
          <SheetTitle eyebrow="References · the table">Could you live here?</SheetTitle>
          <span data-testid="swipe-count" className="flex-none font-[family-name:var(--font-mono)] text-[12px] text-pencil">{count < QUICK_SWIPES ? `${count + 1} of ${QUICK_SWIPES}` : `${count + 1} · more if you like`}</span>
        </div>
        <div className="relative mt-7">
          <div
            data-testid="swipe-card" data-card={card.id}
            onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture?.(e.pointerId); setDrag({ x: 0, y: 0, from: [e.clientX, e.clientY] }) }}
            onPointerMove={(e) => { if (drag.from) setDrag({ ...drag, x: e.clientX - drag.from[0], y: e.clientY - drag.from[1] }) }}
            onPointerUp={up} onPointerCancel={() => setDrag({ x: 0, y: 0 })}
            className="relative touch-none select-none bg-sheet p-2.5 pb-10 shadow-[0_2px_10px_rgba(37,39,42,0.10)] md:p-3.5 md:pb-12"
            style={{ transform: `translate(${drag.x}px, ${Math.min(0, drag.y)}px) ${tilt(card.id, 0.8)} rotate(${drag.x / 22}deg)`, transition: drag.from ? 'none' : 'transform 0.3s cubic-bezier(0.2,0.8,0.2,1)' }}
          >
            <Tape seed={card.id} />
            <img key={card.id} src={deckImage(card.id)} alt="" draggable={false} className="ink-in aspect-[4/5] w-full object-cover md:aspect-auto md:h-[min(52vh,560px)]" />
            <p className="absolute bottom-2.5 left-3.5 font-[family-name:var(--font-mono)] text-[10px] uppercase tracking-[0.14em] text-pencil md:bottom-3.5">Ref. {String(count + 1).padStart(2, '0')} · {card.room === 'detail' ? 'a detail' : card.room}</p>
            {drag.x > 40 && <span className="absolute left-6 top-6 hand-box border-graphite bg-sheet px-3 py-1 text-[14px] text-graphite">Pin it</span>}
            {drag.x < -40 && <span className="absolute right-6 top-6 hand-box border-pencil bg-sheet px-3 py-1 text-[14px] text-pencil">Not for me</span>}
            {drag.y < -40 && Math.abs(drag.x) < 40 && <span className="absolute inset-x-0 top-6 mx-auto w-fit hand-box border-sepia bg-sheet px-3 py-1 text-[14px] text-sepia">Love it</span>}
          </div>
        </div>
        <div className="mt-6">
          <Note>What catches your eye? Once to love it, twice if it&apos;s not for you.</Note>
          <div data-testid="swipe-elements" className="mt-3 flex flex-wrap gap-x-3 gap-y-2.5">
            {card.elements.map((el, k) => {
              const label = el.label.charAt(0).toUpperCase() + el.label.slice(1)
              const chip = (
                <button data-testid={`element-${k}`} data-mark={m[k] ?? ''} onClick={() => cycle(k)}
                  className={`px-2 py-1 text-[14px] transition-colors ${m[k] === 'love' ? 'text-sepia' : m[k] === 'dislike' ? 'text-pencil' : 'text-graphite hover:text-sepia'}`}>
                  {m[k] === 'dislike' ? <Strike seed={`${card.id}${k}`} on>{label}</Strike> : label}
                </button>
              )
              return <span key={`${card.id}${k}`}>{m[k] === 'love' ? <Circle seed={`${card.id}${k}`}>{chip}</Circle> : chip}</span>
            })}
          </div>
        </div>
        <div className="mt-7 grid grid-cols-3 gap-2.5">
          <button data-testid="swipe-pass" onClick={() => decide('pass')} className="hand-box-soft h-12 text-[14.5px] text-graphite">Not for me</button>
          <button data-testid="swipe-love" onClick={() => decide('love')} className="hand-box h-12 border-sepia text-[14.5px] text-sepia">Love it</button>
          <button data-testid="swipe-keep" onClick={() => decide('keep')} className="h-12 bg-graphite text-[14.5px] font-medium text-sheet" style={{ borderRadius: '28px 24px 30px 22px / 24px 30px 22px 28px' }}>Pin it</button>
        </div>
        <div className="mt-5 flex items-center justify-between text-[13px] text-pencil">
          {count > 0 ? <button data-testid="swipe-undo" onClick={undo} className="underline decoration-graphite/30 underline-offset-4 hover:text-graphite">Undo last</button> : <span />}
          {count >= QUICK_SWIPES ? <button data-testid="swipe-enough" onClick={design} className="rounded-full bg-sepia px-4 py-2 text-[13.5px] font-medium text-sheet">Design my reception →</button> : <span data-testid="swipe-left">{QUICK_SWIPES - count} more to go</span>}
        </div>
      </div>

      <aside className="mt-10 md:mt-0">
        <div className="md:sticky md:top-24">
          <p className="eyebrow">Your board</p>
          {/* A cork pinboard: the rooms you pin, each held by a coloured pin. */}
          <div className="cork mt-3 min-h-[128px] rounded-[3px] p-3.5 shadow-[inset_0_1px_4px_rgba(0,0,0,0.25)]">
            {board.length === 0 ? (
              <p className="bg-sheet/90 px-2.5 py-1.5"><Note>Rooms you pin land here. By the end it&apos;s your own mood board.</Note></p>
            ) : (
              <ul className="grid grid-cols-4 gap-3 md:grid-cols-3">
                {board.map((e, k) => {
                  const thumb = (
                    <span className="relative block bg-sheet p-1 pb-2.5 shadow-[0_2px_4px_rgba(37,39,42,0.3)]" style={{ transform: tilt(e.card, 5) }}>
                      <span className="absolute left-1/2 top-0.5 z-10 h-2.5 w-2.5 -translate-x-1/2 rounded-full shadow-[0_2px_2px_rgba(0,0,0,0.35),inset_-1px_-1px_1px_rgba(0,0,0,0.25)]" style={{ background: PINS[k % PINS.length] }} />
                      <img src={deckImage(e.card)} alt="" className="aspect-square w-full object-cover" />
                    </span>
                  )
                  return <li key={e.card} className="ink-in">{e.verdict === 'love' ? <Circle seed={e.card}>{thumb}</Circle> : thumb}</li>
                })}
              </ul>
            )}
          </div>
          <div className="mt-6 space-y-2 border-t border-graphite/15 pt-4">
            <p className="eyebrow">Designer&apos;s notes</p>
            {notes.length === 0 && <Note className="block text-pencil">Watching what you pin…</Note>}
            {notes.map((n) => <p key={n.token} className="ink-in flex items-start gap-1.5"><Arrow seed={n.token} className="mt-0.5 flex-none" /><Note>{n.text}</Note></p>)}
            {/* Machine-readable: what the model is surest of right now. */}
            <span className="sr-only">{[...learned.loves, ...learned.avoids].map((t) => <span key={t.token} data-testid="swipe-learned">{t.label}</span>)}</span>
          </div>
        </div>
      </aside>
    </section>
  )
}

// ─── The brief, as a letter ────────────────────────────────────────────────

const ROOM_NAME: Record<string, string> = { reception: 'Reception', living: 'Family living', dining: 'Dining', master: 'Master bedroom', kids: "Children's rooms", guest: 'Guest room', kitchen: 'Kitchen', bath: 'Bathrooms', study: 'Study', entrance: 'Entrance', balcony: 'Balcony' }

/** The evidence a brief was written from — a new answer makes it stale. */
const briefKey = (p: Profile) => `${p.evidence?.length ?? 0}:${p.vetoes.join(',')}`

export function BriefLetter({ planId, profile }: { planId: string; profile: Profile }) {
  const notes = useTaste((s) => s.notes)
  const lifestyle = useTaste((s) => s.lifestyle)
  const name = useTaste((s) => s.names.me.trim())
  const setBrief = useTaste((s) => s.setBrief)
  const corrected = useTaste((s) => s.corrected)
  // The brief in flight (a ref: starting a request is not a render).
  const writing = useRef<string | null>(null)
  const key = briefKey(profile)
  const [wrote, setWrote] = useState<string | null>(profile.brief ? key : null)
  const [struck, setStruck] = useState<string | null>(null)
  const genre = useMemo(() => styleSummary(tasteDesign(planId, profile)).name, [planId, profile])

  useEffect(() => {
    if (wrote === key || writing.current === key) return
    writing.current = key
    const draft: Brief = { headline: '', story: '', genre, rooms: notes.rooms, tensions: [], anchors: notes.anchors, keep: notes.keep, by: 'template' }
    const input = briefInput({ ...profile, brief: draft }, lifestyle.map((l) => LIFESTYLE_LABEL[l as keyof typeof LIFESTYLE_LABEL] ?? l))
    const fallback = templateBrief({ ...profile, brief: draft }, genre)
    apiFetch('/api/taste/brief', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ evidence: `${name ? `Client's name: ${name}.\n` : ''}${input}`, genre }) })
      .then(async (r) => (r.status === 200 ? Brief.parse({ ...(await r.json()), by: 'designer' }) : fallback))
      .catch(() => fallback)
      .then((b) => {
        // Whatever the model wrote, what they told us about rooms and belongings stays.
        setBrief({ ...b, rooms: { ...notes.rooms, ...b.rooms }, anchors: b.anchors.length ? b.anchors : notes.anchors, keep: b.keep.length ? b.keep : notes.keep })
        writing.current = null
        setStruck(null)
        setWrote(key)
      })
  }, [key, wrote, genre, notes, lifestyle, profile, setBrief, name])

  const b = profile.brief
  const t = useMemo(() => traits(profile, 5), [profile])
  /** "Not me": struck through at once, then the brief is rewritten from the corrected evidence. */
  const notMe = (token: string, label: string, love: boolean) => {
    setStruck(token)
    setTimeout(() => corrected(token, love ? -1 : 1, label), 650)
    track('taste_brief_correct', { token })
  }

  if (!b || wrote !== key) {
    return (
      <div data-testid="brief-writing" className="bg-sheet px-8 py-16 shadow-[0_2px_12px_rgba(37,39,42,0.08)]">
        <p className="eyebrow">Design brief</p>
        <Note className="mt-4 block text-[18px]">Writing your brief — reading back through everything you said and pinned…</Note>
      </div>
    )
  }
  const heardList = [...t.loves.map((x) => ({ ...x, love: true })), ...t.avoids.map((x) => ({ ...x, love: false }))]
  return (
    <article data-testid="brief" data-by={b.by} className="ink-in relative bg-sheet px-6 pb-10 pt-7 shadow-[0_2px_12px_rgba(37,39,42,0.08)] md:px-12 md:pb-14 md:pt-10">
      <Stamp top="WRIGHT STUDIO" bottom="CAIRO" style={{ right: 18, top: 58 }} />
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-graphite/15 pb-4">
        <p className="eyebrow">Design brief · Rev A</p>
        <p className="eyebrow">{b.genre || genre}</p>
      </div>
      <p className="mt-8 font-[family-name:var(--font-serif)] text-[17px] italic text-pencil">Dear {name || 'you'},</p>
      <h2 data-testid="brief-headline" className="mt-3 font-[family-name:var(--font-display)] text-[34px] leading-[1.08] text-graphite md:text-[44px]">{b.headline}</h2>
      <p data-testid="brief-story" className="mt-6 max-w-2xl font-[family-name:var(--font-serif)] text-[17.5px] leading-[1.75] text-graphite">{b.story}</p>

      {Object.keys(b.rooms).length > 0 && (
        <section className="mt-10">
          <p className="eyebrow">Room by room</p>
          <dl className="mt-4 space-y-3.5">
            {Object.entries(b.rooms).map(([r, feel]) => (
              <div key={r} className="grid gap-1 md:grid-cols-[10rem_1fr] md:gap-6">
                <dt className="font-[family-name:var(--font-mono)] text-[11.5px] uppercase tracking-[0.12em] text-graphite md:pt-1">{ROOM_NAME[r] ?? r}</dt>
                <dd className="font-[family-name:var(--font-serif)] text-[16px] leading-7 text-graphite">{feel}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      {b.tensions.length > 0 && (
        <section className="mt-10">
          <p className="eyebrow">Where you pull two ways</p>
          {b.tensions.map((x) => (
            <div key={x.between} className="mt-4">
              <p className="font-[family-name:var(--font-serif)] text-[16px] text-graphite">{x.between}</p>
              <p className="mt-1 flex items-start gap-1.5"><Arrow seed={x.between} className="mt-0.5 flex-none" /><Note>{x.resolve}</Note></p>
            </div>
          ))}
        </section>
      )}
      {(b.anchors.length > 0 || b.keep.length > 0) && (
        <p className="mt-8 font-[family-name:var(--font-serif)] text-[15px] italic leading-7 text-pencil">
          {b.anchors.length > 0 && <>Carrying with us: {b.anchors.join('; ')}.</>} {b.keep.length > 0 && <>Staying with you: {b.keep.join('; ')}.</>}
        </p>
      )}

      <section className="mt-10 border-t border-graphite/15 pt-6">
        <p className="eyebrow">What I heard — strike anything that isn&apos;t you</p>
        <ul data-testid="brief-heard" className="mt-4 space-y-3">
          {heardList.map((x) => (
            <li key={x.token} className="grid gap-x-6 md:grid-cols-[14rem_1fr_auto] md:items-baseline">
              <span className="font-[family-name:var(--font-serif)] text-[16px] text-graphite"><Strike seed={x.token} on={struck === x.token}>{x.love ? '' : 'Not '}{x.label}</Strike></span>
              <Note className="text-[14px]">{whyToken(profile.evidence ?? [], x.token, 1).map((w, k) => <Fragment key={k}>{w}</Fragment>)}</Note>
              <button data-testid="brief-notme" onClick={() => notMe(x.token, x.label, x.love)} className="justify-self-start text-[12.5px] text-pencil underline decoration-graphite/30 underline-offset-4 hover:text-graphite">Not me</button>
            </li>
          ))}
        </ul>
      </section>
      <p className="mt-10 font-[family-name:var(--font-hand)] text-[22px] text-sepia">— your designer</p>
    </article>
  )
}
