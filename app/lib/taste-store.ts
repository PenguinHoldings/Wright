'use client'

/**
 * The taste flow's state (docs/archive/taste-design.md §5): who is designing, how they live, the
 * starting points they tapped, the profile learned from their choices and their vetoes — and for
 * couples, the partner invite and how the two tastes are resolved (S7).
 * Kept in localStorage so a refresh never loses answers; the design only carries the result.
 */
import { answer, baseProfile, plan as getPlan, Profile, profileFromEvidence, proposeRooms, seedProfile, tokenLabel, type Brief, type Concept, type Choice, type Evidence, type Household, type Member, type Pair } from '@wright/engine'
import { create } from 'zustand'

const KEY = 'wright.taste.v1'

export type HouseholdKind = 'solo' | 'couple'
export type TasteStep = 'who' | 'live' | 'talk' | 'swipe' | 'pairs' | 'never' | 'card' | 'concepts' | 'agree'
/** docs/archive/taste-intake.md: talk to the designer, swipe rooms, a few rounds in their own home, never, the brief. */
export const STEPS: TasteStep[] = ['who', 'live', 'talk', 'swipe', 'pairs', 'never', 'card', 'concepts']
/** The partner's path: their own interview, deck, pairs and nevers, then S7 where you agree. */
export const PARTNER_STEPS: TasteStep[] = ['live', 'talk', 'swipe', 'pairs', 'never', 'agree']

/**
 * One line of the designer interview. A designer line may show photos (`show`); a person's line
 * carries what the designer read from it (`marks`: their own words, and the reading in plain words).
 */
export interface Turn { role: 'designer' | 'person'; text: string; show?: string[]; picked?: string; marks?: { quote: string; label: string }[] }
/** What the interview gathered beyond taste tokens: room wishes, places, things that stay. */
export interface Notes { rooms: Record<string, string>; anchors: string[]; keep: string[] }
/** One interview reply from the API (backend/routes/taste.py). */
export interface InterviewTurn {
  reply: string; quick: string[]; done: boolean; model?: string; show?: string[]
  signals: { token: string; sign: 1 | -1; strength: number; quote: string }[]
  rooms: { room: string; feel: string }[]; anchors: string[]; keep: string[]; vetoes: string[]; life: string[]
}

/** What the first person sends their partner. */
export interface Invite { plan: string; from: string; to: string; taste: Profile }

interface Saved {
  planId: string | null
  step: TasteStep
  household: HouseholdKind
  names: { me: string; partner: string }
  lifestyle: string[]
  seeds: string[]
  profile: Profile | null
  rounds: number
  asked: string[]
  /** Set when this browser is the partner's: the first person's name and taste. */
  invite: Invite | null
  resolution: Household['mode']
  /** For `rooms`: room id → 0 (the first person) or 1 (the partner). */
  roomSplit: Record<string, 0 | 1>
  /** Tie-break: the blended profile refined by shared rounds. */
  shared: Profile | null
  /** The intake's evidence (said, swiped, chosen) — the profile is fitted from it. */
  evidence: Evidence[]
  chat: Turn[]
  quick: string[]
  talked: boolean
  notes: Notes
  /** Three directions written from the brief, and the brief they were written from. */
  concepts: Concept[]
  conceptsFor: string
}

interface TasteState extends Saved {
  begin: (planId: string) => void
  go: (step: TasteStep) => void
  setHousehold: (h: HouseholdKind) => void
  setName: (who: 'me' | 'partner', name: string) => void
  toggleLifestyle: (id: string) => void
  toggleSeed: (id: string) => void
  seeded: () => void
  choose: (pair: Pair, choice: Choice) => void
  toggleVeto: (id: string) => void
  setProfile: (p: Profile) => void
  /** Open a partner invite: this browser learns the partner's own taste. */
  accept: (invite: Invite) => void
  setResolution: (mode: Household['mode']) => void
  setRoomLead: (roomId: string, who: 0 | 1) => void
  setShared: (p: Profile | null) => void
  /** Designer interview: the first question, their answer, and what the designer heard and asks next. */
  opened: (reply: string, quick: string[]) => void
  said: (text: string) => void
  /** They chose one of the photos the designer showed. */
  picked: (card: string, others: string[], text: string) => void
  heard: (turn: InterviewTurn) => void
  skipTalk: () => void
  swiped: (card: string, verdict: 'keep' | 'pass' | 'love', loved: number[], disliked: number[]) => void
  undoSwipe: () => void
  /** "That's not me" on the brief: the strongest evidence there is. */
  corrected: (token: string, sign: 1 | -1, label: string) => void
  setBrief: (b: Brief) => void
  setConcepts: (c: Concept[], forKey: string) => void
  /** Choose a direction: the home is built from it (profile.concept). */
  chooseConcept: (c: Concept | undefined) => void
  reset: () => void
}

const empty: Saved = {
  planId: null, step: 'who', household: 'solo', names: { me: '', partner: '' }, lifestyle: [], seeds: [], profile: null,
  rounds: 0, asked: [], invite: null, resolution: 'blend', roomSplit: {}, shared: null,
  evidence: [], chat: [], quick: [], talked: false, notes: { rooms: {}, anchors: [], keep: [] }, concepts: [], conceptsFor: '',
}

function load(): Saved {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return empty
    const s = JSON.parse(raw) as Omit<Saved, 'step'> & { step: TasteStep | 'seeds' }
    // Saved before the intake existed: the old starting-points step becomes the interview.
    return { ...empty, ...s, step: s.step === 'seeds' ? 'talk' : s.step, profile: s.profile ? Profile.parse(s.profile) : null }
  } catch {
    return empty
  }
}

export const useTaste = create<TasteState>((set, get) => {
  const save = (patch: Partial<Saved>) => {
    set(patch)
    try {
      const saved = Object.fromEntries(Object.entries(get()).filter(([, v]) => typeof v !== 'function'))
      localStorage.setItem(KEY, JSON.stringify(saved))
    } catch { /* storage unavailable — the flow still works this session */ }
  }
  const withLifestyle = (p: Profile): Profile => ({ ...p, lifestyle: get().lifestyle as Profile['lifestyle'] })
  return {
    ...(typeof window === 'undefined' ? empty : load()),
    begin: (planId) => {
      // A different apartment keeps the taste (it is about the person), but restarts the steps.
      // The app (branch `app`) always opens on the swipe deck: the shortest way to a designed room.
      if (get().planId !== planId || get().step !== 'swipe') save({ planId, step: 'swipe', talked: true })
    },
    go: (step) => save({ step }),
    setHousehold: (household) => save({ household }),
    setName: (who, name) => save({ names: { ...get().names, [who]: name.slice(0, 40) } }),
    toggleLifestyle: (id) => {
      const cur = get().lifestyle
      const lifestyle = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]
      const p = get().profile
      save({ lifestyle, profile: p ? { ...p, lifestyle: lifestyle as Profile['lifestyle'] } : p })
    },
    toggleSeed: (id) => {
      const cur = get().seeds
      save({ seeds: cur.includes(id) ? cur.filter((x) => x !== id) : cur.length >= 4 ? cur : [...cur, id] })
    },
    seeded: () => save({ profile: withLifestyle(get().seeds.length ? seedProfile(get().seeds) : baseProfile()), rounds: 0, asked: [], step: 'pairs' }),
    choose: (pair, choice) => {
      const shared = get().shared
      const asked = [...get().asked, ...pair.axes.map((x) => (x.kind === 'scale' ? x.dim : `${x.dim}:${x.a}/${x.b}`))]
      // During a tie-break round the shared (blended) profile learns, not either person's own.
      if (shared) save({ shared: answer(shared, pair, choice), rounds: get().rounds + 1, asked })
      else if (get().evidence.length) {
        // After the intake, a pair is one more piece of evidence and the profile is re-fitted.
        const evidence: Evidence[] = [...get().evidence, { kind: 'pair', round: pair.round, room: pair.roomId, axes: pair.axes.map((x) => (x.kind === 'scale' ? x.dim : `${x.dim}:${x.a}/${x.b}`)), choice }]
        save({ evidence, profile: refit(evidence, get().profile), rounds: get().rounds + 1, asked })
      } else save({ profile: answer(get().profile ?? baseProfile(), pair, choice), rounds: get().rounds + 1, asked })
    },
    toggleVeto: (id) => {
      const p = get().profile ?? baseProfile()
      const vetoes = p.vetoes.includes(id) ? p.vetoes.filter((v) => v !== id) : [...p.vetoes, id]
      save({ profile: { ...p, vetoes } })
    },
    setProfile: (profile) => save({ profile }),
    accept: (invite) => {
      if (get().invite && JSON.stringify(get().invite) === JSON.stringify(invite)) return
      save({ ...empty, planId: invite.plan, invite, household: 'couple', names: { me: invite.to, partner: invite.from }, step: 'live' })
    },
    setResolution: (resolution) => save({ resolution }),
    setRoomLead: (roomId, who) => save({ roomSplit: { ...get().roomSplit, [roomId]: who } }),
    setShared: (shared) => save({ shared, rounds: 0, asked: [] }),
    opened: (reply, quick) => { if (!get().chat.length) save({ chat: [{ role: 'designer', text: reply }], quick }) },
    said: (text) => save({ chat: [...get().chat, { role: 'person', text: text.slice(0, 1200) }], quick: [] }),
    picked: (card, others, text) => {
      // A photo chosen mid-conversation is a loved room; the others were seen and not chosen.
      const evidence: Evidence[] = [...get().evidence, { kind: 'swipe', card, verdict: 'love' }, ...others.map((c): Evidence => ({ kind: 'swipe', card: c, verdict: 'pass' }))]
      const chat = [...get().chat]
      const d = chat.findLastIndex((m) => m.role === 'designer')
      if (d >= 0) chat[d] = { ...chat[d]!, picked: card }
      save({ chat: [...chat, { role: 'person', text }], quick: [], evidence, profile: refit(evidence, get().profile, get().lifestyle) })
    },
    heard: (t) => {
      const said: Evidence[] = t.signals.map((x) => ({ kind: 'said', token: x.token, sign: x.sign, strength: x.strength, quote: x.quote.slice(0, 200) }))
      const evidence = [...get().evidence, ...said]
      const cur = get().profile
      const vetoes = [...new Set([...(cur?.vetoes ?? []), ...t.vetoes])]
      const lifestyle = [...new Set([...get().lifestyle, ...t.life])]
      const n = get().notes
      const notes: Notes = {
        rooms: { ...n.rooms, ...Object.fromEntries(t.rooms.map((r) => [r.room, r.feel])) },
        anchors: [...n.anchors, ...t.anchors].slice(0, 5), keep: [...n.keep, ...t.keep].slice(0, 6),
      }
      // What the designer read from their answer: their own words (underlined) and the reading.
      const chat = [...get().chat]
      const last = chat.findLastIndex((m) => m.role === 'person')
      if (last >= 0) chat[last] = { ...chat[last]!, marks: t.signals.map((x) => ({ quote: x.quote, label: `${x.sign < 0 ? 'not ' : ''}${tokenLabel(x.token)}` })) }
      save({
        chat: [...chat, { role: 'designer', text: t.reply, ...(t.show?.length ? { show: t.show } : {}) }], quick: t.quick, talked: t.done, evidence, lifestyle, notes,
        profile: refit(evidence, { ...(cur ?? baseProfile()), vetoes }, lifestyle),
      })
    },
    skipTalk: () => save({ talked: true, step: 'swipe' }),
    swiped: (card, verdict, loved, disliked) => {
      const evidence: Evidence[] = [...get().evidence, { kind: 'swipe', card, verdict, ...(loved.length ? { loved } : {}), ...(disliked.length ? { disliked } : {}) }]
      save({ evidence, profile: refit(evidence, get().profile, get().lifestyle), rounds: 0, asked: [] })
    },
    undoSwipe: () => {
      const i = get().evidence.findLastIndex((e) => e.kind === 'swipe')
      if (i < 0) return
      const evidence = get().evidence.filter((_, k) => k !== i)
      save({ evidence, profile: refit(evidence, get().profile, get().lifestyle) })
    },
    corrected: (token, sign, label) => {
      const evidence: Evidence[] = [...get().evidence, { kind: 'said', token, sign, strength: 1, quote: `Not me: ${label} (corrected on the brief)` }]
      save({ evidence, profile: refit(evidence, get().profile, get().lifestyle) })
    },
    setConcepts: (concepts, conceptsFor) => save({ concepts, conceptsFor }),
    chooseConcept: (concept) => { const p = get().profile; if (p) save({ profile: { ...p, concept } }) },
    setBrief: (brief) => { const p = get().profile; if (p) save({ profile: { ...p, brief } }) },
    reset: () => save({ ...empty, planId: get().planId }),
  }
})

/** The profile fitted from evidence, keeping what evidence doesn't hold (vetoes, heroes, brief, pair answers). */
function refit(evidence: Evidence[], cur: Profile | null, lifestyle?: string[]): Profile {
  return profileFromEvidence(evidence, { vetoes: cur?.vetoes ?? [], heroes: cur?.heroes ?? [], brief: cur?.brief, answers: cur?.answers, lifestyle: (lifestyle ?? cur?.lifestyle) as Profile['lifestyle'] })
}

/** The household the flow resolved to (the partner's browser), for the budget step and the design. */
export function resolvedHousehold(s: Pick<Saved, 'invite' | 'profile' | 'names' | 'resolution' | 'roomSplit' | 'shared'>) {
  if (!s.invite || !s.profile) return null
  const members: [Member, Member] = [{ name: s.invite.from, taste: s.invite.taste }, { name: s.names.me || s.invite.to, taste: s.profile }]
  const rooms = s.resolution === 'rooms' ? { ...proposeRooms(members[0].taste, members[1].taste, getPlan(s.invite.plan)), ...s.roomSplit } : undefined
  return { members, mode: s.resolution, rooms, shared: s.resolution === 'tiebreak' ? s.shared : null }
}
