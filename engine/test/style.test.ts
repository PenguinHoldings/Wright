import { describe, expect, it } from 'vitest'
import {
  adjust, coherence, compile, fitBudget, listOptions, LOOKS, lookProfile, nearestLook, PLANS, resolveDesign, setGrade,
  entry, setLook, setTaste, shownTags, sliderValue, styleSummary, swap, tagsOf, tasteDesign, whyThis, type Profile,
} from '../src'
import { regression } from '../scripts/tune-looks'

const plan = PLANS[0]!.id
const warmMinimal: Profile = {
  scales: { lightness: [0.7, 0.2], temperature: [0.5, 0.25], saturation: [-0.5, 0.3], ornament: [-0.6, 0.3], line: [0.2, 0.5] },
  sets: { wood_tone: { pale: 1, mid: 0.2, dark: -0.8, none: -0.2 }, neutral: { cream: 1, beige: 0.8, white: 0.5, greige: 0.3, grey: -0.7 } },
  multi: { textiles: { linen: 1, boucle: 0.5, velvet: -0.5 } },
  vetoes: [], heroes: [],
}

/** Tags of what a taste design shows (procedural pieces take the profile's palette). */
const shown = (d: ReturnType<typeof tasteDesign>) => (id: string) => shownTags(entry(id), d.taste!)

const allPicks = (d: ReturnType<typeof tasteDesign>) => {
  const r = resolveDesign(d)
  return [...r.rooms.flatMap((x) => [...Object.values(x.finishes), ...Object.values(x.furniture)]), r.doors].map((e) => e!.id)
}

describe('style compiler', () => {
  it('compiles a whole apartment from a profile, fast and without warnings', () => {
    const t0 = performance.now()
    const d = tasteDesign(plan, warmMinimal)
    const c = compile(d)
    expect(performance.now() - t0).toBeLessThan(1000)
    expect(c.resolved.warnings).toEqual([])
    expect(c.bom.total).toBeGreaterThan(0)
  })

  it('is deterministic', () => {
    expect(allPicks(tasteDesign(plan, warmMinimal))).toEqual(allPicks(tasteDesign(plan, warmMinimal)))
  })

  it('follows the profile: warm minimal gets pale wood, no dark wood, no grey', () => {
    const d = tasteDesign(plan, warmMinimal)
    const tags = allPicks(d).map(shown(d))
    expect(tags.filter((t) => t.wood_tone?.v === 'dark').length).toBeLessThanOrEqual(1)
    expect(tags.filter((t) => t.wood_tone?.v === 'pale').length).toBeGreaterThan(3)
    expect(tags.filter((t) => t.neutral?.v === 'grey').length).toBeLessThanOrEqual(2)
  })

  it('vetoes remove options entirely', () => {
    const d = tasteDesign(plan, { ...warmMinimal, vetoes: ['grey', 'gloss', 'dark_wood'] })
    for (const t of allPicks(d).map(shown(d))) {
      expect(t.neutral?.v).not.toBe('grey')
      expect(t.wood_tone?.v).not.toBe('dark')
    }
  })

  it('keeps one metal family per room and wood tones that sit together', () => {
    const d = tasteDesign(plan, warmMinimal)
    const r = resolveDesign(d)
    const tag = shown(d)
    for (const room of r.rooms) {
      const metals = new Set(Object.values(room.furniture).map((e) => tag(e!.id).metal?.v).filter(Boolean))
      expect(metals.size, room.room.id).toBeLessThanOrEqual(1)
      const woods = new Set(Object.values(room.furniture).map((e) => tag(e!.id).wood_tone?.v).filter((w) => w && w !== 'none'))
      expect(woods.has('pale') && woods.has('dark'), room.room.id).toBe(false)
    }
  })

  it('coherence penalises clashes', () => {
    const pick = (tags: Record<string, unknown>) => ({ key: 'x', id: 'x', tags: tags as never, big: false })
    const calm = coherence([pick({ metal: { v: 'brass', src: 'authored' } }), pick({ metal: { v: 'brass', src: 'authored' } })], warmMinimal)
    const clash = coherence([pick({ metal: { v: 'brass', src: 'authored' } }), pick({ metal: { v: 'chrome', src: 'authored' } }), pick({ metal: { v: 'black', src: 'authored' } })], warmMinimal)
    expect(clash).toBeLessThan(calm)
    const woods = coherence([pick({ wood_tone: { v: 'pale', src: 'authored' } }), pick({ wood_tone: { v: 'dark', src: 'authored' } })], warmMinimal)
    expect(woods).toBeLessThan(-1)
  })

  it('hero pieces are pinned where they fit', () => {
    const d = tasteDesign(plan, warmMinimal)
    const sofaOptions = listOptions(d, 'reception', 'sofa')
    const hero = sofaOptions.at(-1)!.id
    const withHero = tasteDesign(plan, { ...warmMinimal, heroes: [hero] })
    expect(resolveDesign(withHero).rooms.find((r) => r.room.id === 'reception')!.furniture.sofa!.id).toBe(hero)
  })
})

describe('looks as profiles', () => {
  it('each look is its own nearest look', () => {
    for (const look of LOOKS) expect(nearestLook(lookProfile(look)).id).toBe(look.id)
  })

  it('each look compiles back close to its own designs (regression guard)', () => {
    const r = regression()
    expect(r.mean).toBeGreaterThan(0.72)
    expect(r.worst).toBeGreaterThan(0.6)
  }, 60_000)
})

describe('taste designs', () => {
  it('grade changes and budget fitting recompile from taste', () => {
    const d = tasteDesign(plan, warmMinimal)
    const lux = setGrade(d, 'lux')
    expect(resolveDesign(lux).warnings).toEqual([])
    expect(resolveDesign(lux).rooms.every((r) => Object.values(r.finishes).every((e) => e!.grade === 'lux'))).toBe(true)
    const fit = fitBudget(d, compile(d).bom.total * 0.9)
    expect(fit.fits).toBe(true)
    expect(fit.design.taste).toEqual(d.taste)
  })

  it('options are the pool ranked by taste, and swaps accept them', () => {
    const d = tasteDesign(plan, warmMinimal)
    const options = listOptions(d, 'reception', 'sofa')
    expect(options.length).toBeGreaterThan(2)
    expect(options.some((o) => o.current)).toBe(true)
    const other = options.find((o) => !o.current)!
    const swapped = swap(d, 'reception', 'sofa', other.id)
    expect(resolveDesign(swapped).rooms.find((r) => r.room.id === 'reception')!.furniture.sofa!.id).toBe(other.id)
    expect(resolveDesign(swapped).warnings).toEqual([])
  })

  it('sliders move the profile and the design', () => {
    const d = tasteDesign(plan, warmMinimal)
    const darker = adjust(warmMinimal, 'light', -1)
    expect(sliderValue(darker, 'light')).toBeLessThan(sliderValue(warmMinimal, 'light'))
    const lightness = (x: typeof d) => {
      const ids = allPicks(x).map(tagsOf).map((t) => t.lightness?.v as number)
      return ids.reduce((s, v) => s + v, 0) / ids.length
    }
    expect(lightness(setTaste(d, adjust(adjust(warmMinimal, 'light', -1), 'light', -1)))).toBeLessThan(lightness(d))
  })

  it('switching to a look drops the profile', () => {
    expect(setLook(tasteDesign(plan, warmMinimal), 'boho').taste).toBeUndefined()
  })

  it('explains picks and summarises the style in plain words', () => {
    const d = tasteDesign(plan, warmMinimal)
    const sofa = resolveDesign(d).rooms.find((r) => r.room.id === 'reception')!.furniture.sofa!
    expect(whyThis(warmMinimal, sofa.id, 'reception').length).toBeGreaterThan(0)
    const s = styleSummary(d)
    expect(s.name).toMatch(/^Warm minimal/)
    expect(s.palette.length).toBeGreaterThanOrEqual(2)
    expect(s.palette.reduce((a, x) => a + x.share, 0)).toBeGreaterThan(95)
    expect(s.learned.join(' ')).toMatch(/light, airy/)
  })
})
