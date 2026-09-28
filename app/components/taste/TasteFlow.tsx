'use client'

/**
 * The taste flow (docs/taste-design.md §5), one screen, one decision:
 *  S1 who's designing · S2 how you live · S3 starting points · S4 "which feels more like home?"
 *  in their own apartment (live 3D, A/B) · S5 never · S6 your style (card + three sliders).
 */
import {
  LIFESTYLE, LIFESTYLE_LABEL, SEEDS, SLIDERS, SLOT_LABEL, SURFACE_LABEL, VETOES, adjust, blend, compare, confident, nextPair, plan as getPlan, proposeRooms, sliderValue,
  recolour, recolourable, resolveDesign, styleSummary, tasteDesign, type CatalogEntry, type Choice, type Pair, type Profile, type SceneModel, type Slider, type Slot, type Surface,
} from '@wright/engine'
import { ArrowLeft, Check, Loader2 } from 'lucide-react'
import dynamic from 'next/dynamic'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useState } from 'react'
import Header from '@/components/flow/Header'
import { Chip } from '@/components/ui'
import { track } from '@/lib/analytics'
import { compiled } from '@/lib/design-store'
import { encodeJson, posterFor } from '@/lib/share'
import { PARTNER_STEPS, STEPS, useTaste, type Invite, type TasteStep } from '@/lib/taste-store'
import type { CameraView } from '@/viewer/Stage'

const Stage = dynamic(() => import('@/viewer/Stage'), { ssr: false })

const TITLES: Record<TasteStep, string> = {
  who: "Who's designing?", live: 'How you live', seeds: 'Rooms you’d live in', pairs: 'Which feels more like home?',
  never: 'Anything you never want?', card: 'Your style', agree: 'Where you agree',
}

export default function TasteFlow({ planId }: { planId: string }) {
  const step = useTaste((s) => s.step)
  const begin = useTaste((s) => s.begin)
  const go = useTaste((s) => s.go)
  useEffect(() => { begin(planId) }, [begin, planId])
  const partner = useTaste((s) => !!s.invite)
  // The partner walks their own S2–S5 and ends at S7 (where you agree).
  const steps = partner ? PARTNER_STEPS : STEPS
  const index = Math.max(0, steps.indexOf(step))

  return (
    <main className="min-h-dvh bg-ground">
      <Header step={`2 of 3 · Your taste`} right={index > 0 && step !== 'pairs' ? (
        <button data-testid="taste-back" onClick={() => go(steps[index - 1]!)} className="flex items-center gap-1 text-[13px] text-mute hover:text-ink"><ArrowLeft className="h-4 w-4" />Back</button>
      ) : undefined} />
      <div className="mx-auto h-0.5 max-w-6xl bg-hairline" aria-hidden>
        <div className="h-full bg-ink transition-all" style={{ width: `${((index + 1) / steps.length) * 100}%` }} />
      </div>
      {step === 'who' && <Who />}
      {step === 'live' && <Live />}
      {step === 'seeds' && <Seeds planId={planId} />}
      {step === 'pairs' && <Pairs planId={planId} />}
      {step === 'never' && <Never />}
      {step === 'card' && <Card planId={planId} />}
      {step === 'agree' && <Agree planId={planId} />}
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
  const names = useTaste((s) => s.names)
  const setName = useTaste((s) => s.setName)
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
            <button data-testid={`who-${o.id}`} onClick={() => { setHousehold(o.id); if (o.id === 'solo') go('live') }} className={`w-full rounded-3xl bg-panel p-5 text-left ${household === o.id ? 'shadow-[inset_0_0_0_1.5px_var(--color-ink)]' : 'shadow-[inset_0_0_0_1px_var(--color-hairline)]'}`}>
              <p className="text-[16px] font-semibold">{o.title}</p>
              <p className="mt-0.5 text-[13px] text-mute">{o.sub}</p>
            </button>
          </li>
        ))}
      </ul>
      {household === 'couple' && (
        <div className="mt-6 grid gap-3 md:grid-cols-2">
          {(['me', 'partner'] as const).map((who) => (
            <label key={who} className="block">
              <span className="text-[12.5px] text-mute">{who === 'me' ? 'Your name' : "Your partner's name"}</span>
              <input data-testid={`name-${who}`} value={names[who]} onChange={(e) => setName(who, e.target.value)} className="mt-1 h-11 w-full rounded-2xl bg-panel px-4 text-[15px] shadow-[inset_0_0_0_1px_var(--color-hairline)] outline-none focus:shadow-[inset_0_0_0_1.5px_var(--color-ink)]" />
            </label>
          ))}
          <div className="md:col-span-2"><Primary testId="who-next" disabled={!names.me.trim() || !names.partner.trim()} onClick={() => go('live')}>Continue</Primary></div>
        </div>
      )}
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
  // Drawn plans have no posters of their own; the 3-bedroom archetype stands in.
  const fallback = posterFor(planId.startsWith('custom-') ? 'compound-3br-165' : planId, { 'quiet-luxury': 'quiet-luxury', 'modern-classic': 'neo-classic', boho: 'boho', moody: 'quiet-luxury', mediterranean: 'boho' }[id] ?? 'sand-linen', 'reception')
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
const TIEBREAK_ROUNDS = 2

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
/**
 * What actually differs between A and B in the room on screen, in plain words ("the sofa, the
 * walls and the floor") — so a buyer knows where to look instead of hunting for the change.
 */
const diffCache = new Map<string, string[]>()
function differences(pair: Pair): string[] {
  const key = JSON.stringify([pair.a, pair.b, pair.roomId])
  const hit = diffCache.get(key)
  if (hit) return hit
  // Resolved rooms only (no full compile): finishes by option, furniture by option and, for
  // taste-recoloured pieces, by the colours each version shows them in.
  const [ra, rb] = [pair.a, pair.b].map((d) => resolveDesign(d).rooms.find((x) => x.room.id === pair.roomId))
  const out: string[] = []
  if (ra && rb) {
    for (const s of Object.keys(SURFACE_LABEL) as Surface[]) {
      if (ra.finishes[s] && ra.finishes[s]?.id !== rb.finishes[s]?.id) out.push(SURFACE_LABEL[s].toLowerCase())
    }
    const shown = (e: CatalogEntry | undefined, taste?: Profile) => (e?.model && taste && recolourable(e) ? JSON.stringify(recolour(e, e.model, taste).colors) : e?.id)
    for (const slot of Object.keys(ra.furniture) as Slot[]) {
      const [ea, eb] = [ra.furniture[slot], rb.furniture[slot]]
      if (ea?.id !== eb?.id || shown(ea, pair.a.taste) !== shown(eb, pair.b.taste)) out.push(SLOT_LABEL[slot].toLowerCase())
    }
  }
  const list = [...new Set(out)].slice(0, 3)
  diffCache.set(key, list)
  if (diffCache.size > 30) diffCache.delete(diffCache.keys().next().value!)
  return list
}

const joinThe = (xs: string[]) => {
  const the = xs.map((x) => `the ${x}`)
  return the.length < 2 ? the.join('') : `${the.slice(0, -1).join(', ')} and ${the.at(-1)}`
}

/**
 * A pair only ever shows one room: furnish just that room (and the view out), so each round
 * loads a handful of models instead of the whole apartment's.
 */
const roomCache = new WeakMap<SceneModel, Map<string, SceneModel>>()
function inRoom(scene: SceneModel, roomId: string): SceneModel {
  const byRoom = roomCache.get(scene) ?? new Map<string, SceneModel>()
  roomCache.set(scene, byRoom)
  let m = byRoom.get(roomId)
  if (!m) {
    m = {
      ...scene,
      items: scene.items.filter((i) => i.roomId === roomId),
      decor: scene.decor.filter((d) => d.roomId === roomId || d.roomId === 'outside'),
      fixtures: scene.fixtures.filter((f) => f.roomId === roomId),
    }
    byRoom.set(roomId, m)
  }
  return m
}

const views = new Map<string, CameraView>()
const roomView = (roomId: string): CameraView => {
  if (!views.has(roomId)) views.set(roomId, { kind: 'room', roomId })
  return views.get(roomId)!
}

function Pairs({ planId }: { planId: string }) {
  // A couple's tie-break round learns on the shared (blended) profile, for two rounds.
  const shared = useTaste((s) => s.shared)
  const own = useTaste((s) => s.profile)
  const profile = shared ?? own
  const maxRounds = shared ? TIEBREAK_ROUNDS : MAX_ROUNDS
  const rounds = useTaste((s) => s.rounds)
  const asked = useTaste((s) => s.asked)
  const choose = useTaste((s) => s.choose)
  const go = useTaste((s) => s.go)
  const plan = getPlan(planId)
  const reception = plan.rooms.find((r) => r.type === 'reception')!.id
  const master = plan.rooms.find((r) => r.type === 'master')?.id ?? reception
  const roomId = !shared && rounds >= MAX_ROUNDS - BEDROOM_ROUNDS ? master : reception
  const done = !profile || confident(profile, rounds, maxRounds)
  const pair = profile && !done ? pairFor(profile, planId, roomId, rounds, asked) : null
  // Which version is on screen, remembered per round: a new pair always opens on A.
  const [flip, setFlip] = useState<{ round: number; side: 'a' | 'b' }>({ round: 0, side: 'a' })
  const shown = pair && flip.round === pair.round ? flip.side : 'a'
  const [ready, setReady] = useState(false)
  useEffect(() => { if (profile && (done || !pair)) go(shared ? 'agree' : 'never') }, [profile, done, pair, go, shared])
  // What differs (compiles B too): worked out just after the round paints, so the buttons stay
  // responsive on slow phones; the hint follows a moment later.
  const [diff, setDiff] = useState<{ round: number; list: string[] }>({ round: 0, list: [] })
  useEffect(() => {
    if (!pair) return
    const t = setTimeout(() => setDiff({ round: pair.round, list: differences(pair) }), 300)
    return () => clearTimeout(t)
  }, [pair])

  if (!pair) return <p className="px-5 py-16 text-center text-[13px] text-mute"><Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" />Learning…</p>
  const model = inRoom(compiled(shown === 'a' ? pair.a : pair.b).scene, roomId)
  const show = (side: 'a' | 'b') => setFlip({ round: pair.round, side })
  const answer = (c: Choice) => { choose(pair, c); track('taste_pair', { round: rounds + 1, choice: c, axes: pair.label }) }
  const roomName = plan.rooms.find((r) => r.id === roomId)!.name.toLowerCase()

  return (
    <section className="mx-auto flex max-w-6xl flex-col px-0 md:px-5 md:py-6">
      <div className="px-5 pt-5 md:px-0 md:pt-0">
        <p data-testid="pair-round" className="text-[12px] text-mute">{shared ? 'Tie-break' : 'Round'} {rounds + 1} of {shared ? '' : 'up to '}{maxRounds} · your {roomName}</p>
        <h1 data-testid="taste-title" className="mt-1 text-[22px] font-semibold tracking-[-0.02em] md:text-[28px]">{TITLES.pairs}</h1>
      </div>
      <div className="relative mt-4 h-[56dvh] overflow-hidden bg-inset md:h-[62dvh] md:rounded-3xl">
        <div data-testid="pair-stage" data-shown={shown} className="absolute inset-0" onClick={() => show(shown === 'a' ? 'b' : 'a')}>
          <Stage model={model} view={roomView(roomId)} onReady={setReady} compare />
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
      {diff.round === pair.round && diff.list.length > 0 && (
        <p data-testid="pair-hint" className="px-5 pt-3 text-center text-[13px] text-ink-soft md:px-0">Look at {joinThe(diff.list)}</p>
      )}
      <div className="grid grid-cols-2 gap-2 px-5 py-4 md:grid-cols-4 md:px-0">
        <button data-testid="pair-a" onClick={() => answer('a')} className="h-12 rounded-full bg-ink text-[14px] font-medium text-panel">A</button>
        <button data-testid="pair-b" onClick={() => answer('b')} className="h-12 rounded-full bg-ink text-[14px] font-medium text-panel">B</button>
        <button data-testid="pair-both" onClick={() => answer('both')} className="h-11 rounded-full bg-panel text-[13px] shadow-[inset_0_0_0_1px_var(--color-hairline)]">Both are fine</button>
        <button data-testid="pair-neither" onClick={() => answer('neither')} className="h-11 rounded-full bg-panel text-[13px] shadow-[inset_0_0_0_1px_var(--color-hairline)]">Neither</button>
      </div>
      {!shared && rounds >= 5 && <button data-testid="pair-stop" onClick={() => go('never')} className="mx-auto mb-6 text-[13px] text-mute hover:text-ink">That&apos;s enough — show my style</button>}
    </section>
  )
}

// ─── S5 ────────────────────────────────────────────────────────────────────

function Never() {
  const vetoes = useTaste((s) => s.profile?.vetoes ?? [])
  const toggle = useTaste((s) => s.toggleVeto)
  const go = useTaste((s) => s.go)
  const partner = useTaste((s) => !!s.invite)
  return (
    <section className="mx-auto max-w-2xl px-5 py-10">
      <Title step="never" sub="Anything here is removed completely. Optional." />
      <div className="mt-8 flex flex-wrap gap-2">
        {Object.entries(VETOES).map(([id, v]) => <Chip key={id} testId={`veto-${id}`} active={vetoes.includes(id)} onClick={() => toggle(id)}>{v.label}</Chip>)}
      </div>
      <div className="mt-10"><Primary testId="never-next" onClick={() => go(partner ? 'agree' : 'card')}>{partner ? 'See where you agree' : 'Show my style'}</Primary></div>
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
        {household === 'couple' && <PartnerInvite planId={planId} profile={profile} />}
        <div className="mt-6 flex flex-wrap items-center gap-4">
          <Primary testId="taste-build" onClick={() => { track('taste_done', { rounds: profile.answers?.length ?? 0 }); router.push(`/start/budget?plan=${planId}&taste=1`) }}>Build my home</Primary>
          <button onClick={reset} className="text-[13px] text-mute hover:text-ink">Start over</button>
        </div>
      </div>
    </section>
  )
}

// ─── Partner invite (S1 couples) ───────────────────────────────────────────

/** The link the first person sends: it carries their name and taste (not their answers). */
function PartnerInvite({ planId, profile }: { planId: string; profile: Profile }) {
  const names = useTaste((s) => s.names)
  const [copied, setCopied] = useState(false)
  const invite: Invite = { plan: planId, from: names.me || 'Me', to: names.partner || 'Partner', taste: { ...profile, answers: undefined } }
  const url = `${window.location.origin}/start/taste/partner?i=${encodeJson(invite)}`
  const send = async () => {
    track('partner_invited', {})
    try {
      if (navigator.share) await navigator.share({ title: 'Our home — add your taste', url })
      else { await navigator.clipboard.writeText(url); setCopied(true) }
    } catch { /* dismissed */ }
  }
  return (
    <div className="mt-4 rounded-2xl bg-inset px-4 py-3">
      <p className="text-[13px] text-ink-soft">Send {invite.to} this link — they add their taste on their phone and see where you agree.</p>
      <div className="mt-2 flex gap-2">
        <input data-testid="invite-link" readOnly value={url} onFocus={(e) => e.currentTarget.select()} className="h-10 min-w-0 flex-1 rounded-full bg-panel px-3 text-[12px] text-mute" />
        <button data-testid="invite-send" onClick={send} className="h-10 flex-none rounded-full bg-ink px-4 text-[13px] font-medium text-panel">{copied ? 'Copied' : `Send to ${invite.to}`}</button>
      </div>
    </div>
  )
}

// ─── S7 where you agree (the partner's phone) ───────────────────────────────

const MODES = [
  { id: 'blend' as const, title: 'Blend', sub: 'One home that meets in the middle.' },
  { id: 'rooms' as const, title: 'By room', sub: 'Each of you leads some rooms; the rest blends.' },
  { id: 'tiebreak' as const, title: 'One tie-break round', sub: 'Choose together between two versions.' },
]

function Agree({ planId }: { planId: string }) {
  const router = useRouter()
  const invite = useTaste((s) => s.invite)
  const own = useTaste((s) => s.profile)
  const names = useTaste((s) => s.names)
  const mode = useTaste((s) => s.resolution)
  const setMode = useTaste((s) => s.setResolution)
  const roomSplit = useTaste((s) => s.roomSplit)
  const setRoomLead = useTaste((s) => s.setRoomLead)
  const shared = useTaste((s) => s.shared)
  const setShared = useTaste((s) => s.setShared)
  const go = useTaste((s) => s.go)
  const plan = getPlan(planId)
  if (!invite || !own) return <p className="px-5 py-16 text-center text-[14px] text-mute">Open your partner&apos;s link to compare your tastes.</p>
  const a = invite.taste
  const cmp = compare(a, own)
  const who = [invite.from, names.me || invite.to] as const
  const split = { ...proposeRooms(a, own, plan), ...roomSplit }
  const tiebreakDone = mode !== 'tiebreak' || (shared?.answers?.length ?? 0) >= 2
  return (
    <section className="mx-auto max-w-3xl px-5 py-10">
      <Title step="agree" sub={`${who[0]} and ${who[1]}, side by side.`} />
      <div data-testid="agree-summary" className="mt-6 space-y-2 rounded-3xl bg-panel p-5 text-[14px] leading-6 shadow-[inset_0_0_0_1px_var(--color-hairline)]">
        {cmp.agree.length > 0 && <p>You both like <strong>{cmp.agree.slice(0, 4).join(', ')}</strong>.</p>}
        {cmp.differ.slice(0, 4).map((d) => (
          <p key={d.what} className="text-ink-soft">You differ on {d.what}: {who[0]} leans <strong className="text-ink">{d.a}</strong>, {who[1]} leans <strong className="text-ink">{d.b}</strong>.</p>
        ))}
        {!cmp.differ.length && <p className="text-ink-soft">No real disagreements — a blend will suit you both.</p>}
      </div>
      <p className="mb-2 mt-6 text-[12px] font-medium uppercase tracking-[0.06em] text-mute">How should we resolve it?</p>
      <ul className="grid gap-2 md:grid-cols-3">
        {MODES.map((m) => (
          <li key={m.id}>
            <button data-testid={`mode-${m.id}`} onClick={() => setMode(m.id)} className={`h-full w-full rounded-2xl bg-panel p-4 text-left ${mode === m.id ? 'shadow-[inset_0_0_0_1.5px_var(--color-ink)]' : 'shadow-[inset_0_0_0_1px_var(--color-hairline)]'}`}>
              <p className="text-[14px] font-semibold">{m.title}</p>
              <p className="mt-0.5 text-[12.5px] text-mute">{m.sub}</p>
            </button>
          </li>
        ))}
      </ul>
      {mode === 'rooms' && (
        <ul data-testid="room-split" className="mt-4 space-y-2">
          {plan.rooms.filter((r) => split[r.id] !== undefined).map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-3 rounded-2xl bg-panel px-4 py-2.5 shadow-[inset_0_0_0_1px_var(--color-hairline)]">
              <span className="text-[14px]">{r.name}</span>
              <span className="flex rounded-full bg-inset p-1 text-[12.5px]">
                {([0, 1] as const).map((i) => (
                  <button key={i} data-testid={`lead-${r.id}-${i}`} onClick={() => setRoomLead(r.id, i)} className={`h-8 rounded-full px-3 ${split[r.id] === i ? 'bg-ink text-panel' : 'text-mute'}`}>{who[i]}</button>
                ))}
              </span>
            </li>
          ))}
          <li className="px-1 text-[12.5px] text-mute">Every other room, and the floors and walls throughout, blend both tastes.</li>
        </ul>
      )}
      {mode === 'tiebreak' && (
        <div className="mt-4 rounded-2xl bg-inset px-4 py-3 text-[13px] text-ink-soft">
          {tiebreakDone ? <p data-testid="tiebreak-done">Tie-break done — your shared choices are in.</p> : (
            <button data-testid="tiebreak-start" onClick={() => { setShared(blend(a, own)); go('pairs') }} className="font-medium text-ink underline underline-offset-2">Play the tie-break round together (2 choices)</button>
          )}
        </div>
      )}
      <div className="mt-8">
        <Primary testId="agree-build" disabled={!tiebreakDone} onClick={() => { track('household_resolved', { mode }); router.push(`/start/budget?plan=${planId}&taste=1&household=1`) }}>Build our home</Primary>
      </div>
    </section>
  )
}
