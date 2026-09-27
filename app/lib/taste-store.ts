'use client'

/**
 * The taste flow's state (docs/taste-design.md §5): who is designing, how they live, the
 * starting points they tapped, the profile learned from their choices and their vetoes.
 * Kept in localStorage so a refresh never loses answers; the design itself only carries the
 * resulting profile.
 */
import { answer, baseProfile, Profile, seedProfile, type Choice, type Pair } from '@wright/engine'
import { create } from 'zustand'

const KEY = 'wright.taste.v1'

export type Household = 'solo' | 'couple'
export type TasteStep = 'who' | 'live' | 'seeds' | 'pairs' | 'never' | 'card'
export const STEPS: TasteStep[] = ['who', 'live', 'seeds', 'pairs', 'never', 'card']

interface Saved {
  planId: string | null
  step: TasteStep
  household: Household
  lifestyle: string[]
  seeds: string[]
  profile: Profile | null
  rounds: number
  asked: string[]
}

interface TasteState extends Saved {
  begin: (planId: string) => void
  go: (step: TasteStep) => void
  setHousehold: (h: Household) => void
  toggleLifestyle: (id: string) => void
  toggleSeed: (id: string) => void
  /** Seeds → starting profile (S3 done). */
  seeded: () => void
  choose: (pair: Pair, choice: Choice) => void
  toggleVeto: (id: string) => void
  setProfile: (p: Profile) => void
  reset: () => void
}

const empty: Saved = { planId: null, step: 'who', household: 'solo', lifestyle: [], seeds: [], profile: null, rounds: 0, asked: [] }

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
      const { planId, step, household, lifestyle, seeds, profile, rounds, asked } = get()
      localStorage.setItem(KEY, JSON.stringify({ planId, step, household, lifestyle, seeds, profile, rounds, asked }))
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
      const p = get().profile ?? baseProfile()
      const asked = [...get().asked, ...pair.axes.map((x) => (x.kind === 'scale' ? x.dim : `${x.dim}:${x.a}/${x.b}`))]
      save({ profile: answer(p, pair, choice), rounds: get().rounds + 1, asked })
    },
    toggleVeto: (id) => {
      const p = get().profile ?? baseProfile()
      const vetoes = p.vetoes.includes(id) ? p.vetoes.filter((v) => v !== id) : [...p.vetoes, id]
      save({ profile: { ...p, vetoes } })
    },
    setProfile: (profile) => save({ profile }),
    reset: () => save({ ...empty, planId: get().planId }),
  }
})
