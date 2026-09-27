'use client'

/**
 * The taste flow's state (docs/taste-design.md §5): who is designing, how they live, the
 * starting points they tapped, the profile learned from their choices and their vetoes — and for
 * couples, the partner invite and how the two tastes are resolved (S7).
 * Kept in localStorage so a refresh never loses answers; the design only carries the result.
 */
import { answer, baseProfile, plan as getPlan, Profile, proposeRooms, seedProfile, type Choice, type Household, type Member, type Pair } from '@wright/engine'
import { create } from 'zustand'

const KEY = 'wright.taste.v1'

export type HouseholdKind = 'solo' | 'couple'
export type TasteStep = 'who' | 'live' | 'seeds' | 'pairs' | 'never' | 'card' | 'agree'
export const STEPS: TasteStep[] = ['who', 'live', 'seeds', 'pairs', 'never', 'card']
/** The partner's path: their own S2–S5, then S7 where you agree. */
export const PARTNER_STEPS: TasteStep[] = ['live', 'seeds', 'pairs', 'never', 'agree']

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
  reset: () => void
}

const empty: Saved = {
  planId: null, step: 'who', household: 'solo', names: { me: '', partner: '' }, lifestyle: [], seeds: [], profile: null,
  rounds: 0, asked: [], invite: null, resolution: 'blend', roomSplit: {}, shared: null,
}

function load(): Saved {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return empty
    const s = JSON.parse(raw) as Saved
    return { ...empty, ...s, profile: s.profile ? Profile.parse(s.profile) : null }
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
      if (get().planId !== planId) save({ planId, step: get().profile ? 'card' : 'who' })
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
      else save({ profile: answer(get().profile ?? baseProfile(), pair, choice), rounds: get().rounds + 1, asked })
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
    reset: () => save({ ...empty, planId: get().planId }),
  }
})

/** The household the flow resolved to (the partner's browser), for the budget step and the design. */
export function resolvedHousehold(s: Pick<Saved, 'invite' | 'profile' | 'names' | 'resolution' | 'roomSplit' | 'shared'>) {
  if (!s.invite || !s.profile) return null
  const members: [Member, Member] = [{ name: s.invite.from, taste: s.invite.taste }, { name: s.names.me || s.invite.to, taste: s.profile }]
  const rooms = s.resolution === 'rooms' ? { ...proposeRooms(members[0].taste, members[1].taste, getPlan(s.invite.plan)), ...s.roomSplit } : undefined
  return { members, mode: s.resolution, rooms, shared: s.resolution === 'tiebreak' ? s.shared : null }
}
