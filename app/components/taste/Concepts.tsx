'use client'

/**
 * Three directions (docs/archive/taste-intake.md §Concepts): what a studio presents after the brief.
 * The designer model writes three concepts from the brief (or the engine's template without a
 * model); each is BUILT into this apartment — its own room programmes, generated layouts and
 * picks — and shown live in 3D. The chosen one becomes the design the configurator opens.
 */
import { briefInput, LIFESTYLE_LABEL, plan as getPlan, styleSummary, tasteDesign, templateConcepts, Concept, type Profile } from '@wright/engine'
import dynamic from 'next/dynamic'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Action, SheetTitle } from '@/components/folio/Folio'
import { Arrow, Circle, Note, Tape, tilt } from '@/components/folio/Pen'
import { track } from '@/lib/analytics'
import { apiFetch } from '@/lib/auth'
import { compiled } from '@/lib/design-store'
import { useTaste } from '@/lib/taste-store'
import type { CameraView } from '@/viewer/Stage'

const Stage = dynamic(() => import('@/viewer/Stage'), { ssr: false })

/** Card stock for the three boards. */
const STOCK = ['#efe6d6', '#d3dde7', '#ecd0bf']
const LETTER = ['A', 'B', 'C']

/** What a concept does to the rooms, in plain words ("Salon: two sofas facing · dining for 10"). */
export function programLines(c: Concept): string[] {
  const out: string[] = []
  const r = c.rooms.reception?.program
  if (r?.seating || r?.dining) {
    const seat = r.seating === 'facing_sofas' ? 'two sofas facing, a formal salon' : r.seating === 'conversation' ? 'chairs round a round table' : r.seating === 'sofa_chairs' ? 'a sofa and two chairs' : ''
    out.push(`Reception: ${[seat, r.dining ? `dining for ${r.dining}` : ''].filter(Boolean).join(' · ')}`)
  }
  const l = c.rooms.living?.program
  if (l && (l.tv !== undefined || l.reading)) out.push(`Family room: ${[l.tv === false ? 'no TV, a sideboard instead' : l.tv ? 'a TV wall' : '', l.reading ? 'a reading corner' : ''].filter(Boolean).join(' · ')}`)
  const m = c.rooms.master?.program
  if (m && (m.reading || m.desk)) out.push(`Master: ${[m.reading ? 'a reading corner' : '', m.desk ? 'a dressing table by the window' : ''].filter(Boolean).join(' · ')}`)
  return out
}

const keyFor = (p: Profile) => `${p.brief?.headline ?? ''}|${p.evidence?.length ?? 0}|${p.vetoes.join(',')}`

export function Concepts({ planId }: { planId: string }) {
  const router = useRouter()
  const profile = useTaste((s) => s.profile)
  const concepts = useTaste((s) => s.concepts)
  const conceptsFor = useTaste((s) => s.conceptsFor)
  const setConcepts = useTaste((s) => s.setConcepts)
  const choose = useTaste((s) => s.chooseConcept)
  const lifestyle = useTaste((s) => s.lifestyle)
  const go = useTaste((s) => s.go)
  const plan = getPlan(planId)
  const key = profile ? keyFor(profile) : ''
  const asking = useRef<string | null>(null)
  const [pick, setPick] = useState(0)
  const [roomType, setRoomType] = useState<'reception' | 'living' | 'master'>('reception')
  const [ready, setReady] = useState(false)

  useEffect(() => { if (!profile) go('talk') }, [profile, go])
  useEffect(() => {
    if (!profile || conceptsFor === key || asking.current === key) return
    asking.current = key
    const fallback = templateConcepts(profile)
    const b = profile.brief
    const brief = b ? `${b.headline}\n${b.story}\n${Object.entries(b.rooms).map(([r, f]) => `${r}: ${f}`).join('\n')}` : ''
    apiFetch('/api/taste/concepts', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ brief, evidence: briefInput(profile, lifestyle.map((l) => LIFESTYLE_LABEL[l as keyof typeof LIFESTYLE_LABEL] ?? l)), rooms: [...new Set(plan.rooms.map((r) => r.type))] }),
    })
      .then(async (r) => (r.status === 200 ? ((await r.json()) as { concepts: unknown[] }).concepts.map((c) => Concept.parse(c)) : fallback))
      .catch(() => fallback)
      .then((cs) => { asking.current = null; setConcepts(cs.length === 3 ? cs : fallback, key) })
  }, [profile, key, conceptsFor, setConcepts, lifestyle, plan])

  const ready3 = conceptsFor === key && concepts.length === 3
  const chosen = ready3 ? concepts[pick]! : undefined
  // Each direction built into this apartment: its palette for the board, its home for the 3D.
  const built = useMemo(() => (ready3 && profile ? concepts.map((c) => tasteDesign(planId, { ...profile, concept: c })) : []), [ready3, concepts, profile, planId])
  const palettes = useMemo(() => built.map((d) => styleSummary(d).palette.slice(0, 4)), [built])
  const room = plan.rooms.find((r) => r.type === roomType) ?? plan.rooms.find((r) => r.type === 'reception')!
  const view: CameraView = useMemo(() => ({ kind: 'room', roomId: room.id }), [room.id])
  const model = useMemo(() => (built[pick] ? compiled(built[pick]!).scene : null), [built, pick])
  const rooms = (['reception', 'living', 'master'] as const).filter((t) => plan.rooms.some((r) => r.type === t))

  if (!profile) return null
  if (!ready3) {
    return (
      <section className="px-5 py-20 md:px-12">
        <SheetTitle eyebrow="Concepts">Three directions for your home.</SheetTitle>
        <Note className="mt-8 block text-[18px]">Sketching three directions from your brief — each one built into your apartment…</Note>
      </section>
    )
  }
  const build = () => {
    choose(chosen)
    track('concept_chosen', { concept: chosen!.id, by: chosen!.by })
    router.push(`/start/budget?plan=${planId}&taste=1`)
  }

  return (
    <section className="px-5 pb-12 pt-8 md:px-10 md:pt-12">
      <SheetTitle eyebrow="Concepts · presented by your designer" sub="The same you, three ways. Each is built into your apartment — the rooms themselves change, not just the colours. Pick the one to develop.">Three directions for your home.</SheetTitle>

      <ul data-testid="concepts" className="-mx-5 mt-10 flex snap-x snap-mandatory gap-5 overflow-x-auto px-5 pb-4 md:mx-0 md:grid md:grid-cols-3 md:gap-8 md:overflow-visible md:px-0">
        {concepts.map((c, i) => {
          const on = i === pick
          const board = (
            <button data-testid={`concept-${c.id}`} aria-pressed={on} onClick={() => { setPick(i); setReady(false) }}
              className={`relative block h-full w-[82vw] flex-none snap-center p-5 pb-6 text-left shadow-[0_2px_10px_rgba(37,39,42,0.14)] transition-transform md:w-auto ${on ? '-translate-y-1' : 'opacity-85 hover:-translate-y-0.5'}`}
              style={{ background: STOCK[i], transform: `${tilt(c.id, 1.2)}${on ? ' translateY(-4px)' : ''}` }}>
              <Tape seed={c.id} />
              <p className="eyebrow">Concept {LETTER[i]}</p>
              <p className="mt-2 font-[family-name:var(--font-display)] text-[27px] leading-[1.08] text-graphite">{c.name}</p>
              <p className="mt-3 font-[family-name:var(--font-serif)] text-[15.5px] leading-6 text-graphite">{c.idea}</p>
              <div className="mt-4 flex gap-1.5">
                {palettes[i]?.map((p) => <span key={p.hex} title={p.name} className="pointer-events-none h-9 flex-1 shadow-[0_1px_2px_rgba(37,39,42,0.2)]" style={{ background: p.hex }} />)}
              </div>
              <ul className="mt-4 space-y-1.5">
                {c.signature.map((l) => <li key={l} className="flex items-start gap-1.5"><Arrow seed={l} className="mt-0.5 flex-none" /><Note className="text-[14px] leading-[1.35]">{l}</Note></li>)}
              </ul>
            </button>
          )
          return <li key={c.id} className={`flex ${on ? 'relative z-10' : ''}`}>{on ? <Circle seed={`pick${c.id}`} className="w-full">{board}</Circle> : board}</li>
        })}
      </ul>

      <div className="mt-10 grid gap-8 md:grid-cols-[1.5fr_1fr]">
        <div>
          <div className="flex items-center gap-2">
            {rooms.map((t) => (
              <button key={t} data-testid={`concept-room-${t}`} onClick={() => { setRoomType(t); setReady(false) }}
                className={`hand-box px-3.5 py-1.5 text-[13.5px] ${roomType === t ? 'border-graphite bg-graphite text-sheet' : 'border-graphite/40 text-graphite'}`}>
                {t === 'reception' ? 'Reception' : t === 'living' ? 'Family room' : 'Master'}
              </button>
            ))}
          </div>
          <div data-testid="concept-stage" className="relative mt-4 aspect-[4/3] overflow-hidden bg-sheet p-2 shadow-[0_2px_12px_rgba(37,39,42,0.12)]">
            {model && <Stage key={`${pick}-${roomType}`} model={model} view={view} onReady={setReady} />}
            {!ready && <div className="absolute inset-0 grid place-items-center bg-sheet"><Note className="text-[17px]">Building concept {LETTER[pick]} in your {room.name.toLowerCase()}…</Note></div>}
          </div>
        </div>
        <div className="md:pt-12">
          <p className="eyebrow">Concept {LETTER[pick]} · {chosen!.name}</p>
          <ul data-testid="concept-program" className="mt-4 space-y-2">
            {programLines(chosen!).map((l) => <li key={l} className="font-[family-name:var(--font-serif)] text-[16px] leading-6 text-graphite">{l}</li>)}
          </ul>
          {Object.entries(chosen!.rooms).filter(([, r]) => r?.note).length > 0 && (
            <dl className="mt-6 space-y-2.5 border-t border-graphite/15 pt-4">
              {Object.entries(chosen!.rooms).filter(([, r]) => r?.note).map(([t, r]) => (
                <div key={t}><dt className="font-[family-name:var(--font-mono)] text-[10.5px] uppercase tracking-[0.12em] text-pencil">{t}</dt><dd className="mt-0.5"><Note className="text-[14.5px]">{r!.note}</Note></dd></div>
              ))}
            </dl>
          )}
          <div className="mt-8 flex flex-wrap items-center gap-5">
            <Action testId="taste-build" onClick={build}>Develop concept {LETTER[pick]}</Action>
            <button onClick={() => go('card')} className="text-[13px] text-pencil underline decoration-graphite/30 underline-offset-4 hover:text-graphite">Back to the brief</button>
          </div>
        </div>
      </div>
    </section>
  )
}
