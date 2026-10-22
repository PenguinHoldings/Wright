import { describe, expect, it } from 'vitest'
import {
  answer, baseProfile, confident, emptyProfile, nextPair, PLANS, practical, roomAffinity, SEEDS, seedProfile,
  tasteDesign, type Choice, type Profile,
} from '../src'
import { evaluate } from '../scripts/eval-learning'

const plan = PLANS[0]!.id

/**
 * Synthetic buyers (docs/archive/taste-design.md §9): a hidden target profile answers each pair honestly —
 * the version whose room scores higher under the target — and says "both" on near-ties.
 */
function honest(target: Profile) {
  return (pair: NonNullable<ReturnType<typeof nextPair>>): Choice => {
    const a = roomAffinity(target, pair.a, pair.roomId)
    const b = roomAffinity(target, pair.b, pair.roomId)
    return Math.abs(a - b) < 0.2 ? 'both' : a > b ? 'a' : 'b'
  }
}

function session(start: Profile, target: Profile, rounds = 10) {
  let p = start
  const asked: string[] = []
  let n = 0
  while (!confident(p, n)) {
    const room = n < rounds - 2 ? 'reception' : 'master'
    const pair = nextPair(p, plan, room, n + 1, asked)
    if (!pair) break
    asked.push(...pair.axes.map((x) => (x.kind === 'scale' ? x.dim : `${x.dim}:${x.a}/${x.b}`)))
    p = answer(p, pair, honest(target)(pair))
    n++
  }
  return { profile: p, rounds: n }
}

describe('S3 seeds', () => {
  it('nine starting points, each with a prompt and a full profile', () => {
    expect(SEEDS).toHaveLength(9)
    for (const s of SEEDS) {
      expect(s.prompt.length).toBeGreaterThan(80)
      expect(Object.keys(s.profile.scales).length).toBeGreaterThanOrEqual(6)
    }
  })

  it('picking seeds averages them and stays unsure', () => {
    const p = seedProfile(['warm-minimal', 'japandi'])
    expect(p.scales.lightness![0]).toBeGreaterThan(0.5)
    expect(p.scales.lightness![1]).toBeGreaterThanOrEqual(0.5)
    expect(p.sets.wood_tone!.pale).toBeGreaterThan(0)
    expect(seedProfile([])).toEqual(baseProfile())
  })
})

describe('S4 pairs', () => {
  it('a pair shows two visibly different versions of the room', () => {
    const pair = nextPair(seedProfile(['warm-minimal']), plan, 'reception', 1)!
    expect(pair).not.toBeNull()
    expect(pair.axes.length).toBeGreaterThanOrEqual(1)
    expect(pair.label).toMatch(/ vs /)
    expect(JSON.stringify(pair.a)).not.toEqual(JSON.stringify(pair.b))
  })

  it('answers move toward the chosen side, grow surer and are recorded', () => {
    const p = baseProfile()
    const pair = nextPair(p, plan, 'reception', 1)!
    const next = answer(p, pair, 'a')
    const axis = pair.axes[0]!
    if (axis.kind === 'scale') {
      expect(next.scales[axis.dim]![1]).toBeLessThan(p.scales[axis.dim]![1])
      expect(next.scales[axis.dim]![0]).toBeGreaterThan(p.scales[axis.dim]![0])
    }
    expect(next.answers).toHaveLength(1)
    expect(answer(next, pair, 'neither').answers).toHaveLength(2)
  })

  it('synthetic buyers: learning gets their homes closer to their hidden taste', () => {
    const targets = [SEEDS[2]!, SEEDS[6]!, SEEDS[7]!, SEEDS[0]!].map((s) => s.profile)
    let improved = 0
    for (const target of targets) {
      const start = baseProfile()
      const { profile, rounds } = session(start, target)
      expect(rounds).toBeLessThanOrEqual(10)
      const before = roomAffinity(target, tasteDesign(plan, start), 'reception')
      const after = roomAffinity(target, tasteDesign(plan, profile), 'reception')
      if (after > before) improved++
    }
    expect(improved).toBeGreaterThanOrEqual(3)
  }, 120_000)

  it('predicts held-out choices ≥ 75% of the time (the §1 gate, synthetic buyers)', () => {
    const r = evaluate()
    expect(r.prediction).toBeGreaterThanOrEqual(0.75)
    expect(r.gain).toBeGreaterThanOrEqual(0.7)
    expect(r.rounds).toBeLessThanOrEqual(10)
  }, 120_000)

  it('stops by the round limit', () => {
    expect(confident(emptyProfile(), 10)).toBe(true)
    expect(confident(emptyProfile(), 3)).toBe(false)
  })
})

describe('lifestyle', () => {
  it('heavy cooking keeps marble off the worktop; kids keep pale fabric off sofas', () => {
    expect(practical('kitchen_counter', { stone: { v: 'marble', src: 'parsed' } }, ['cooks'])).toBeLessThan(0)
    expect(practical('kitchen_counter', { stone: { v: 'marble', src: 'parsed' } }, [])).toBe(0)
    expect(practical('sofa', { lightness: { v: 0.9, src: 'parsed' } }, ['kids'])).toBeLessThan(0)
  })
})

describe('why this, traced', () => {
  it('names the round where the person chose a reason', async () => {
    const { whyThis, resolveDesign } = await import('../src')
    let p = baseProfile()
    const asked: string[] = []
    for (let round = 1; round <= 4; round++) {
      const pair = nextPair(p, plan, 'reception', round, asked)
      if (!pair) break
      asked.push(...pair.axes.map((x) => (x.kind === 'scale' ? x.dim : `${x.dim}:${x.a}/${x.b}`)))
      p = answer(p, pair, 'a')
    }
    const d = tasteDesign(plan, p)
    const r = resolveDesign(d)
    const reasons = r.rooms.flatMap((x) => Object.values(x.furniture).map((e) => whyThis(p, e!.id, x.room.type))).flat()
    expect(reasons.some((s) => /you chose it in rounds? \d/.test(s))).toBe(true)
  })
})
