'use client'

/**
 * The taste flow (docs/taste-design.md §5), one screen, one decision:
 *  S1 who's designing · S2 how you live · S3 starting points · S4 "which feels more like home?"
 *  in their own apartment (live 3D, A/B) · S5 never · S6 your style (card + three sliders).
 */
import {
  LIFESTYLE, LIFESTYLE_LABEL, SEEDS, SLIDERS, VETOES, adjust, confident, nextPair, plan as getPlan, sliderValue,
  styleSummary, tasteDesign, type Choice, type Pair, type Profile, type Slider,
} from '@wright/engine'
import { ArrowLeft, Check, Loader2 } from 'lucide-react'
import dynamic from 'next/dynamic'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useState } from 'react'
import Header from '@/components/flow/Header'
import { Chip } from '@/components/ui'
import { track } from '@/lib/analytics'
import { compiled } from '@/lib/design-store'
import { posterFor } from '@/lib/share'
import { STEPS, useTaste, type TasteStep } from '@/lib/taste-store'
import type { CameraView } from '@/viewer/Stage'

const Stage = dynamic(() => import('@/viewer/Stage'), { ssr: false })

const TITLES: Record<TasteStep, string> = {
  who: "Who's designing?", live: 'How you live', seeds: 'Rooms you’d live in', pairs: 'Which feels more like home?',
  never: 'Anything you never want?', card: 'Your style',
}

export default function TasteFlow({ planId }: { planId: string }) {
  const step = useTaste((s) => s.step)
  const begin = useTaste((s) => s.begin)
  const go = useTaste((s) => s.go)
  useEffect(() => { begin(planId) }, [begin, planId])
  const index = STEPS.indexOf(step)

  return (
    <main className="min-h-dvh bg-ground">
      <Header step={`2 of 3 · Your taste`} right={index > 0 && step !== 'pairs' ? (
        <button data-testid="taste-back" onClick={() => go(STEPS[index - 1]!)} className="flex items-center gap-1 text-[13px] text-mute hover:text-ink"><ArrowLeft className="h-4 w-4" />Back</button>
      ) : undefined} />
      <div className="mx-auto h-0.5 max-w-6xl bg-hairline" aria-hidden>
        <div className="h-full bg-ink transition-all" style={{ width: `${((index + 1) / STEPS.length) * 100}%` }} />
      </div>
      {step === 'who' && <Who />}
      {step === 'live' && <Live />}
      {step === 'seeds' && <Seeds planId={planId} />}
      {step === 'pairs' && <Pairs planId={planId} />}
      {step === 'never' && <Never />}
      {step === 'card' && <Card planId={planId} />}
    </main>
  )
}

function Title({ step, sub }: { step: TasteStep; sub: string }) {
  return (
    <>
      <h1 data-testid="taste-title" className="text-[26px] font-semibold tracking-[-0.02em] md:text-[34px]">{TITLES[step]}</h1>
      <p className="mt-2 text-[15px] text-ink-soft">{sub}</p>
    </>
  )
}

const Primary = ({ onClick, children, disabled, testId }: { onClick: () => void; children: React.ReactNode; disabled?: boolean; testId?: string }) => (
  <button data-testid={testId} onClick={onClick} disabled={disabled} className="h-12 w-full rounded-full bg-ink text-[15px] font-medium text-panel disabled:opacity-40 md:w-auto md:px-8">{children}</button>
)

// ─── S1 ────────────────────────────────────────────────────────────────────

function Who() {
  const household = useTaste((s) => s.household)
  const setHousehold = useTaste((s) => s.setHousehold)
  const go = useTaste((s) => s.go)
  const options = [
    { id: 'solo' as const, title: 'Just me', sub: 'Your taste, your home.' },
    { id: 'couple' as const, title: 'Me and my partner', sub: 'You go first; they get a link and add their taste after.' },
  ]
  return (
    <section className="mx-auto max-w-2xl px-5 py-10">
      <Title step="who" sub="About four minutes. No right answers — we learn from what you pick." />
      <ul className="mt-8 space-y-3">
        {options.map((o) => (
          <li key={o.id}>
            <button data-testid={`who-${o.id}`} onClick={() => { setHousehold(o.id); go('live') }} className={`w-full rounded-3xl bg-panel p-5 text-left ${household === o.id ? 'shadow-[inset_0_0_0_1.5px_var(--color-ink)]' : 'shadow-[inset_0_0_0_1px_var(--color-hairline)]'}`}>
              <p className="text-[16px] font-semibold">{o.title}</p>
              <p className="mt-0.5 text-[13px] text-mute">{o.sub}</p>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

// ─── S2 ────────────────────────────────────────────────────────────────────

function Live() {
  const lifestyle = useTaste((s) => s.lifestyle)
  const toggle = useTaste((s) => s.toggleLifestyle)
  const go = useTaste((s) => s.go)
  return (
    <section className="mx-auto max-w-2xl px-5 py-10">
      <Title step="live" sub="Tap what's true. It changes practical choices, not the look." />
      <div className="mt-8 flex flex-wrap gap-2">
        {LIFESTYLE.map((id) => <Chip key={id} testId={`life-${id}`} active={lifestyle.includes(id)} onClick={() => toggle(id)}>{LIFESTYLE_LABEL[id]}</Chip>)}
      </div>
      <div className="mt-10 flex items-center gap-4">
        <Primary testId="live-next" onClick={() => go('seeds')}>Continue</Primary>
        <button onClick={() => go('seeds')} className="text-[13px] text-mute hover:text-ink">Skip</button>
      </div>
    </section>
  )
}

// ─── S3 ────────────────────────────────────────────────────────────────────

/** Our own renders of each starting point (scripts/seeds.mjs), or the owner's generated images. */
function SeedImage({ id, planId }: { id: string; planId: string }) {
  const [src, setSrc] = useState(`/taste/seeds/${id}.jpg`)
  const fallback = posterFor(planId, { 'quiet-luxury': 'quiet-luxury', 'modern-classic': 'neo-classic', boho: 'boho', moody: 'quiet-luxury', mediterranean: 'boho' }[id] ?? 'sand-linen', 'reception')
  return <img src={src} alt="" onError={() => setSrc(fallback)} className="aspect-[4/5] w-full object-cover" loading="lazy" />
}

function Seeds({ planId }: { planId: string }) {
  const seeds = useTaste((s) => s.seeds)
  const toggle = useTaste((s) => s.toggleSeed)
  const seeded = useTaste((s) => s.seeded)
  return (
    <section className="mx-auto max-w-5xl px-5 py-10">
      <Title step="seeds" sub="Tap two to four rooms you could see yourself living in." />
      <ul className="mt-8 grid grid-cols-3 gap-2 md:gap-4">
        {SEEDS.map((s) => {
          const on = seeds.includes(s.id)
          return (
            <li key={s.id}>
              <button data-testid={`seed-${s.id}`} aria-pressed={on} onClick={() => toggle(s.id)} className={`relative block w-full overflow-hidden rounded-2xl bg-inset md:rounded-3xl ${on ? 'ring-2 ring-ink ring-offset-2 ring-offset-ground' : ''}`}>
                <SeedImage id={s.id} planId={planId} />
                {on && <span className="absolute right-2 top-2 grid h-6 w-6 place-items-center rounded-full bg-ink text-panel"><Check className="h-3.5 w-3.5" /></span>}
                <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink/60 to-transparent px-2.5 pb-2 pt-6 text-left text-[12px] font-medium text-panel md:text-[13px]">{s.title}</span>
              </button>
            </li>
          )
        })}
      </ul>
      <div className="sticky bottom-0 mt-6 flex items-center gap-4 bg-ground/90 py-4 backdrop-blur">
        <Primary testId="seeds-next" disabled={seeds.length < 1} onClick={() => { seeded(); track('taste_seeded', { seeds: seeds.join(',') }) }}>
          {seeds.length ? `Continue with ${seeds.length}` : 'Pick at least one'}
        </Primary>
        <button onClick={seeded} className="text-[13px] text-mute hover:text-ink">None of these</button>
      </div>
    </section>
  )
}

// ─── S4 ────────────────────────────────────────────────────────────────────

const MAX_ROUNDS = 10
const BEDROOM_ROUNDS = 2

/** Pairs are deterministic for a profile, room and round — computed once, reused on re-render. */
const pairCache = new Map<string, Pair | null>()
function pairFor(profile: Profile, planId: string, roomId: string, rounds: number, asked: string[]): Pair | null {
  const key = `${JSON.stringify({ ...profile, answers: undefined })}|${planId}|${roomId}|${rounds}|${asked.slice(-2).join(',')}`
  if (!pairCache.has(key)) {
    pairCache.set(key, nextPair(profile, planId, roomId, rounds + 1, asked))
    if (pairCache.size > 30) pairCache.delete(pairCache.keys().next().value!)
  }
  return pairCache.get(key)!
}
const views = new Map<string, CameraView>()
const roomView = (roomId: string): CameraView => {
  if (!views.has(roomId)) views.set(roomId, { kind: 'room', roomId })
  return views.get(roomId)!
}

function Pairs({ planId }: { planId: string }) {
  const profile = useTaste((s) => s.profile)
  const rounds = useTaste((s) => s.rounds)
  const asked = useTaste((s) => s.asked)
  const choose = useTaste((s) => s.choose)
  const go = useTaste((s) => s.go)
  const plan = getPlan(planId)
  const reception = plan.rooms.find((r) => r.type === 'reception')!.id
  const master = plan.rooms.find((r) => r.type === 'master')?.id ?? reception
  const roomId = rounds >= MAX_ROUNDS - BEDROOM_ROUNDS ? master : reception
  const done = !profile || confident(profile, rounds, MAX_ROUNDS)
  const pair = profile && !done ? pairFor(profile, planId, roomId, rounds, asked) : null
  // Which version is on screen, remembered per round: a new pair always opens on A.
  const [flip, setFlip] = useState<{ round: number; side: 'a' | 'b' }>({ round: 0, side: 'a' })
  const shown = pair && flip.round === pair.round ? flip.side : 'a'
  const [ready, setReady] = useState(false)
  useEffect(() => { if (profile && (done || !pair)) go('never') }, [profile, done, pair, go])

  if (!pair) return <p className="px-5 py-16 text-center text-[13px] text-mute"><Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" />Learning…</p>
  const model = compiled(shown === 'a' ? pair.a : pair.b).scene
  const show = (side: 'a' | 'b') => setFlip({ round: pair.round, side })
  const answer = (c: Choice) => { choose(pair, c); track('taste_pair', { round: rounds + 1, choice: c, axes: pair.label }) }
  const roomName = plan.rooms.find((r) => r.id === roomId)!.name.toLowerCase()

  return (
    <section className="mx-auto flex max-w-6xl flex-col px-0 md:px-5 md:py-6">
      <div className="px-5 pt-5 md:px-0 md:pt-0">
        <p data-testid="pair-round" className="text-[12px] text-mute">Round {rounds + 1} of up to {MAX_ROUNDS} · your {roomName}</p>
        <h1 data-testid="taste-title" className="mt-1 text-[22px] font-semibold tracking-[-0.02em] md:text-[28px]">{TITLES.pairs}</h1>
      </div>
      <div className="relative mt-4 h-[56dvh] overflow-hidden bg-inset md:h-[62dvh] md:rounded-3xl">
        <div data-testid="pair-stage" data-shown={shown} className="absolute inset-0" onClick={() => show(shown === 'a' ? 'b' : 'a')}>
          <Stage model={model} view={roomView(roomId)} onReady={setReady} />
        </div>
        {!ready && <div className="absolute inset-0 grid place-items-center bg-ground"><p className="text-[13px] text-mute">Building your {roomName}…</p></div>}
        <div className="pointer-events-none absolute inset-x-0 top-3 flex justify-center">
          <div className="pointer-events-auto flex rounded-full bg-panel/95 p-1 text-[13px] shadow-sm backdrop-blur">
            {(['a', 'b'] as const).map((k) => (
              <button key={k} data-testid={`pair-show-${k}`} onClick={() => show(k)} className={`h-8 rounded-full px-5 font-medium ${shown === k ? 'bg-ink text-panel' : 'text-mute'}`}>{k.toUpperCase()}</button>
            ))}
          </div>
        </div>
        <p className="pointer-events-none absolute inset-x-0 bottom-3 text-center text-[12px] text-panel drop-shadow">Tap to flip</p>
      </div>
      <div className="grid grid-cols-2 gap-2 px-5 py-4 md:grid-cols-4 md:px-0">
        <button data-testid="pair-a" onClick={() => answer('a')} className="h-12 rounded-full bg-ink text-[14px] font-medium text-panel">A</button>
        <button data-testid="pair-b" onClick={() => answer('b')} className="h-12 rounded-full bg-ink text-[14px] font-medium text-panel">B</button>
        <button data-testid="pair-both" onClick={() => answer('both')} className="h-11 rounded-full bg-panel text-[13px] shadow-[inset_0_0_0_1px_var(--color-hairline)]">Both are fine</button>
        <button data-testid="pair-neither" onClick={() => answer('neither')} className="h-11 rounded-full bg-panel text-[13px] shadow-[inset_0_0_0_1px_var(--color-hairline)]">Neither</button>
      </div>
      {rounds >= 5 && <button data-testid="pair-stop" onClick={() => go('never')} className="mx-auto mb-6 text-[13px] text-mute hover:text-ink">That&apos;s enough — show my style</button>}
    </section>
  )
}

// ─── S5 ────────────────────────────────────────────────────────────────────

function Never() {
  const vetoes = useTaste((s) => s.profile?.vetoes ?? [])
  const toggle = useTaste((s) => s.toggleVeto)
  const go = useTaste((s) => s.go)
  return (
    <section className="mx-auto max-w-2xl px-5 py-10">
      <Title step="never" sub="Anything here is removed completely. Optional." />
      <div className="mt-8 flex flex-wrap gap-2">
        {Object.entries(VETOES).map(([id, v]) => <Chip key={id} testId={`veto-${id}`} active={vetoes.includes(id)} onClick={() => toggle(id)}>{v.label}</Chip>)}
      </div>
      <div className="mt-10"><Primary testId="never-next" onClick={() => go('card')}>Show my style</Primary></div>
    </section>
  )
}

// ─── S6 ────────────────────────────────────────────────────────────────────

export function StyleCard({ planId, profile, onChange }: { planId: string; profile: Profile; onChange?: (p: Profile) => void }) {
  const summary = useMemo(() => styleSummary(tasteDesign(planId, profile)), [planId, profile])
  return (
    <div data-testid="style-card" className="rounded-3xl bg-panel p-5 shadow-[inset_0_0_0_1px_var(--color-hairline)] md:p-6">
      <p data-testid="style-name" className="text-[20px] font-semibold tracking-[-0.02em]">{summary.name}</p>
      <div className="mt-4 flex h-10 overflow-hidden rounded-2xl">
        {summary.palette.map((c) => <span key={c.hex} title={`${c.name} · ${c.share}%`} style={{ background: c.hex, flexGrow: c.share }} />)}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11.5px] text-mute">
        {summary.palette.map((c) => <span key={c.hex}>{c.name} {c.share}%</span>)}
      </div>
      {summary.materials.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-1.5">
          {summary.materials.map((m) => <span key={m} className="rounded-full bg-inset px-3 py-1 text-[12.5px]">{m}</span>)}
        </div>
      )}
      <div className="mt-4 space-y-1 text-[13.5px] leading-5 text-ink-soft">{summary.learned.map((l) => <p key={l}>{l}</p>)}</div>
      {onChange && <Sliders profile={profile} onChange={onChange} />}
    </div>
  )
}

/** The three plain sliders. Each step moves the profile and the whole design with it. */
export function Sliders({ profile, onChange }: { profile: Profile; onChange: (p: Profile) => void }) {
  return (
    <div className="mt-5 space-y-4 border-t border-hairline pt-5">
      {(Object.keys(SLIDERS) as Slider[]).map((k) => {
        const v = sliderValue(profile, k)
        return (
          <div key={k}>
            <div className="flex justify-between text-[12.5px] text-mute"><span>{SLIDERS[k].label[0]}</span><span>{SLIDERS[k].label[1]}</span></div>
            <div className="mt-1.5 flex items-center gap-2">
              <button aria-label={SLIDERS[k].label[0]} data-testid={`slider-${k}-down`} onClick={() => onChange(adjust(profile, k, -0.4))} className="grid h-8 w-8 flex-none place-items-center rounded-full bg-inset text-[15px]">−</button>
              <div className="relative h-1.5 flex-1 rounded-full bg-inset">
                <span className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink" style={{ left: `${((v + 1) / 2) * 100}%` }} />
              </div>
              <button aria-label={SLIDERS[k].label[1]} data-testid={`slider-${k}-up`} onClick={() => onChange(adjust(profile, k, 0.4))} className="grid h-8 w-8 flex-none place-items-center rounded-full bg-inset text-[15px]">+</button>
            </div>
          </div>
        )
      })}
    </div>
  )
}

/** Their reception, compiled from the profile, live — every slider moves it. */
function HomePreview({ planId, profile }: { planId: string; profile: Profile }) {
  const plan = getPlan(planId)
  const reception = plan.rooms.find((r) => r.type === 'reception')!.id
  const model = useMemo(() => compiled(tasteDesign(planId, profile)).scene, [planId, profile])
  const view: CameraView = useMemo(() => ({ kind: 'room', roomId: reception }), [reception])
  const [ready, setReady] = useState(false)
  return (
    <div className="relative mt-6 aspect-[4/3] overflow-hidden rounded-3xl bg-inset">
      <Stage model={model} view={view} onReady={setReady} />
      {!ready && <div className="absolute inset-0 grid place-items-center bg-inset"><p className="text-[13px] text-mute">Designing your reception…</p></div>}
    </div>
  )
}

function Card({ planId }: { planId: string }) {
  const router = useRouter()
  const profile = useTaste((s) => s.profile)
  const setProfile = useTaste((s) => s.setProfile)
  const household = useTaste((s) => s.household)
  const reset = useTaste((s) => s.reset)
  const go = useTaste((s) => s.go)
  useEffect(() => { if (!profile) go('seeds') }, [profile, go])
  if (!profile) return null
  return (
    <section className="mx-auto grid max-w-5xl gap-6 px-5 py-10 md:grid-cols-[1fr_1.1fr]">
      <div>
        <Title step="card" sub="What we learned. Adjust it, or build your home — you can change anything later." />
        <HomePreview planId={planId} profile={profile} />
      </div>
      <div>
        <StyleCard planId={planId} profile={profile} onChange={setProfile} />
        {household === 'couple' && <p className="mt-4 rounded-2xl bg-inset px-4 py-3 text-[13px] text-ink-soft">After you build, send your partner a link — they add their taste and we show where you agree.</p>}
        <div className="mt-6 flex flex-wrap items-center gap-4">
          <Primary testId="taste-build" onClick={() => { track('taste_done', { rounds: profile.answers?.length ?? 0 }); router.push(`/start/budget?plan=${planId}&taste=1`) }}>Build my home</Primary>
          <button onClick={reset} className="text-[13px] text-mute hover:text-ink">Start over</button>
        </div>
      </div>
    </section>
  )
}
