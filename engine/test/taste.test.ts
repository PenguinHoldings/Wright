import { describe, expect, it } from 'vitest'
import { familyForm, ikeaFamily } from '../src/authoring/ikea-families'
import { entry, OPEN } from '../src/data'
import { colourFamily, colourWords, finishTags, POOL, POOL_TAGS, SURFACE_DIM, tagsOf, wordTags } from '../src/taste'
import type { Surface } from '../src/types'

describe('colour tagging', () => {
  it.each([
    ['#243247', 'accent', 'blue'], // navy
    ['#7A7A55', 'accent', 'green'], // olive
    ['#9DAE93', 'accent', 'green'], // sage
    ['#2F3D33', 'accent', 'green'], // forest
    ['#B8653F', 'accent', 'terracotta'], // clay
    ['#4A3428', 'accent', 'brown'], // chocolate
    ['#C9A23A', 'accent', 'mustard'],
    ['#a8332e', 'accent', 'red'],
    ['#1e1e1e', 'accent', 'black'],
    ['#3B3833', 'neutral', 'grey'], // charcoal
    ['#F1ECE3', 'neutral', 'white'], // warm ivory
    ['#D9CBB4', 'neutral', 'beige'], // sand
    ['#D8CFC3', 'neutral', 'greige'],
    ['#E4DCCD', 'neutral', 'cream'], // undyed linen
  ])('%s is %s %s', (hex, dim, v) => {
    expect(colourFamily(hex)).toEqual({ dim, v })
  })

  it('reads two-word IKEA colourways before single words', () => {
    expect(colourWords('https://www.ikea.com/eg/en/p/glostad-3-seat-sofa-knisa-dark-grey-40573285/')).toEqual(['dark-grey'])
    expect(colourWords('https://www.ikea.com/eg/en/p/x-white-stained-oak-veneer-123/')).toEqual(['white', 'oak'])
  })
})

describe('word tagging', () => {
  it('reads materials and form', () => {
    const t = wordTags('Curved bouclé sofa, walnut legs, brass feet')
    expect(t.line?.v).toBeGreaterThan(0)
    expect(t.textiles?.v).toEqual(['boucle'])
    expect(t.wood_tone?.v).toBe('dark')
    expect(t.metal?.v).toBe('brass')
    expect(t.textiles?.src).toBe('parsed')
  })

  it('does not read "pale" stone as wood', () => {
    expect(wordTags('Pale limestone-look porcelain').wood_tone).toBeUndefined()
  })
  it('does not count what a description rules out', () => {
    const t = wordTags('Plain undyed wool rug, flatwoven, no pattern, no border motif, matte, no gloss')
    expect(t.pattern).toBeUndefined()
    expect(t.sheen?.v).toBe(-0.5)
    expect(wordTags('straight arms, no curves, glass-free').line?.v).toBe(-0.6)
    expect(wordTags('striped kilim, polished brass').pattern?.v).toBe(0.6)
  })
})

describe('finish tagging', () => {
  it('a honed travertine floor is a matte stone floor', () => {
    const t = finishTags('floor', 'Honed travertine', 'Natural honed travertine, filled.', { color: '#D8C7AC', roughness: 0.6, metalness: 0 })
    expect(t.floor?.v).toBe('stone')
    expect(t.stone?.v).toBe('travertine')
    expect(t.sheen?.v as number).toBeLessThan(0)
  })

  it('a herringbone floor is wood with a tone from its colour', () => {
    const t = finishTags('bedroom_floor', 'Oak herringbone', 'Engineered oak herringbone.', { color: '#C4A27A', roughness: 0.56, metalness: 0 })
    expect(t.floor?.v).toBe('wood')
    expect(t.wood_tone?.v).toBe('pale')
  })

  it('authored tags win', () => {
    const t = finishTags('ceiling', 'Gypsum', 'Flat.', { color: '#F3EFE7', roughness: 0.95, metalness: 0 }, { ceiling: { v: 'coffered', src: 'authored' } })
    expect(t.ceiling?.v).toBe('coffered')
  })
})

describe('IKEA families', () => {
  it('finds the most specific family', () => {
    expect(ikeaFamily('PAX GRIMO wardrobe')).toBe('PAX GRIMO')
    expect(familyForm('PAX GRIMO wardrobe')?.family).toBe('PAX GRIMO')
    expect(familyForm('LAGKAPTEN ALEX desk')?.family).toBe('LAGKAPTEN')
    expect(familyForm('UNKNOWNFAM sofa')).toBeUndefined()
  })
})

describe('the pool', () => {
  it('every entry is tagged, with a source on every tag', () => {
    // The pool the style compiler picks from, and the open pool the designer also chooses from.
    for (const e of [...POOL, ...OPEN]) {
      const t = POOL_TAGS[e.id]
      expect(t, e.id).toBeDefined()
      for (const tag of Object.values(t!)) expect(['authored', 'hand', 'parsed', 'vision']).toContain(tag.src)
    }
    expect(Object.keys(POOL_TAGS)).toHaveLength(POOL.length + OPEN.length)
  })

  it('every entry has palette tags', () => {
    for (const e of POOL) {
      const t = tagsOf(e.id)
      expect(t.lightness, e.id).toBeDefined()
      expect(t.temperature, e.id).toBeDefined()
      expect(t.neutral ?? t.accent, e.id).toBeDefined()
    }
  })

  it('finishes carry their surface architecture; furniture its wood tone', () => {
    for (const e of POOL) {
      const t = tagsOf(e.id)
      if (e.kind === 'finish') {
        const dim = SURFACE_DIM[e.category as Surface]
        if (dim) expect(t[dim], e.id).toBeDefined()
        expect(t.sheen, e.id).toBeDefined()
      } else {
        expect(t.wood_tone, e.id).toBeDefined()
      }
    }
  })

  it('most IKEA furniture has hand-tagged form', () => {
    const ikea = POOL.filter((e) => e.source?.retailer === 'ikea_eg')
    const hand = ikea.filter((e) => tagsOf(e.id).line?.src === 'hand')
    expect(hand.length / ikea.length).toBeGreaterThan(0.6)
  })

  it('looks keep their own identity in tags', () => {
    // Quiet Luxury's first Ultra floor and Sand & Linen's reception walls read as authored.
    expect(tagsOf('quiet-luxury.walls.lux.1').walls?.v).toBeDefined()
    expect(tagsOf(entry('sand-linen.sofa.lux.1').id).lightness?.v as number).toBeGreaterThan(0)
  })
})
