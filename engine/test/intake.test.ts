import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { Brief, DECK, DECK_RUN, DECK_TOKENS, nextCard, Profile, profileFromEvidence, tasteDesign, tasteVocab, templateBrief, traits, whyToken, type Evidence } from '../src'
import { resolveDesign } from '../src/resolve'

const said = (token: string, sign: 1 | -1, quote = 'x', strength = 1): Evidence => ({ kind: 'said', token, sign, strength, quote })
const light = DECK.filter((c) => (c.scales.lightness ?? 0) > 0.5)
const dark = DECK.filter((c) => (c.scales.lightness ?? 0) < -0.2)

describe('the swipe deck', () => {
  it('is annotated on the vocabulary, with elements to love', () => {
    expect(DECK.length).toBeGreaterThanOrEqual(40)
    for (const c of DECK) {
      expect(c.elements.length).toBeGreaterThanOrEqual(3)
      for (const el of c.elements) for (const t of el.tokens) expect(DECK_TOKENS).toContain(t)
    }
    expect(light.length).toBeGreaterThan(5)
    expect(dark.length).toBeGreaterThan(3)
  })

  it('the API vocabulary file is current (engine/scripts/taste-vocab.ts)', () => {
    const file = JSON.parse(readFileSync(join(import.meta.dirname, '../../backend/data/taste_vocab.json'), 'utf8'))
    expect(file).toEqual(JSON.parse(JSON.stringify(tasteVocab())))
  })
})

describe('learning from evidence', () => {
  it('what they say sets the prior, firmly when said firmly', () => {
    const p = profileFromEvidence([said('neutral:grey', -1, 'I hate grey'), said('lightness:+', 1, 'our flat is so dark', 0.7)])
    expect(p.sets.neutral!.grey).toBeLessThan(-0.5)
    expect(p.scales.lightness![0]).toBeGreaterThan(0.5)
    expect(traits(p).avoids.map((t) => t.token)).toContain('neutral:grey')
  })

  it('keeping light rooms and passing dark ones learns light, and grows surer', () => {
    const ev: Evidence[] = [...light.slice(0, 5).map((c) => ({ kind: 'swipe' as const, card: c.id, verdict: 'keep' as const })), ...dark.slice(0, 4).map((c) => ({ kind: 'swipe' as const, card: c.id, verdict: 'pass' as const }))]
    const before = profileFromEvidence([])
    const after = profileFromEvidence(ev)
    expect(after.scales.lightness![0]).toBeGreaterThan(before.scales.lightness![0] + 0.2)
    expect(after.scales.lightness![1]).toBeLessThan(before.scales.lightness![1])
  })

  it('a loved detail counts on its own tokens', () => {
    const c = DECK.find((x) => x.elements.some((e) => e.tokens.includes('textiles:boucle')))!
    const k = c.elements.findIndex((e) => e.tokens.includes('textiles:boucle'))
    const p = profileFromEvidence([{ kind: 'swipe', card: c.id, verdict: 'keep', loved: [k] }])
    const plain = profileFromEvidence([{ kind: 'swipe', card: c.id, verdict: 'keep' }])
    expect(p.multi.textiles!.boucle).toBeGreaterThan(plain.multi.textiles!.boucle! + 0.1)
    expect(whyToken(p.evidence!, 'textiles:boucle')[0]).toMatch(/You loved the/)
  })

  it('a pair in their own home moves its axis', () => {
    const base = profileFromEvidence([])
    const p = profileFromEvidence([{ kind: 'pair', round: 1, room: 'r', axes: ['temperature'], choice: 'b' }])
    expect(p.scales.temperature![0]).toBeLessThan(base.scales.temperature![0])
  })

  it('reasons quote their own words', () => {
    const p = profileFromEvidence([said('line:+', 1, 'big curved sofas')])
    expect(whyToken(p.evidence!, 'line:+')).toEqual(['You said: “big curved sofas”'])
  })

  it('the fitted profile is a valid profile that compiles a whole home, vetoes kept', () => {
    const p = profileFromEvidence([said('wood_tone:pale', 1), { kind: 'swipe', card: DECK[0]!.id, verdict: 'love' }], { vetoes: ['gold'] })
    expect(Profile.parse(p)).toBeTruthy()
    expect(p.vetoes).toEqual(['gold'])
    const d = tasteDesign('compound-3br-165', p)
    expect(resolveDesign(d).rooms.length).toBeGreaterThan(3)
  })
})

describe('choosing cards', () => {
  it('never repeats, varies rooms, and stops by the maximum', () => {
    const ev: Evidence[] = []
    const seen: string[] = []
    for (;;) {
      const c = nextCard(ev)
      if (!c) break
      expect(seen).not.toContain(c.id)
      seen.push(c.id)
      ev.push({ kind: 'swipe', card: c.id, verdict: seen.length % 3 ? 'keep' : 'pass' })
    }
    expect(seen.length).toBeGreaterThanOrEqual(DECK_RUN.min)
    expect(seen.length).toBeLessThanOrEqual(DECK_RUN.max)
    expect(new Set(seen.slice(0, 6).map((id) => DECK.find((c) => c.id === id)!.room)).size).toBeGreaterThanOrEqual(3)
  })
})

describe('the brief', () => {
  it('the template brief is honest and valid', () => {
    const p = profileFromEvidence([said('neutral:grey', -1), said('lightness:+', 1), said('wood_tone:pale', 1)])
    const b = Brief.parse(templateBrief(p, 'Warm minimal'))
    expect(b.by).toBe('template')
    expect(b.story).toMatch(/grey/)
  })
})
