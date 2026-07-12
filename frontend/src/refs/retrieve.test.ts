import { describe, it, expect } from 'vitest'
import { tokenize, scoreCard, retrieve, promptLine } from './retrieve'
import type { ReferenceCard } from '../studio/board-store'

const card = (id: string, index?: ReferenceCard['index']): ReferenceCard => ({
  id, src: '', x: 0, y: 0, rotation: 0, width: 220, kind: 'unknown', note: '', addedAt: 0, index,
})

const brickLoft = card('ref_brick', {
  caption: 'Living room with a reclaimed red-brick feature wall and oak floor',
  objects: ['sofa', 'arched window'],
  materials: ['red brick', 'oak', 'linen'],
  colors: ['#8a4b32'],
  room: 'living room',
})

const marbleBath = card('ref_marble', {
  caption: 'Bathroom in honed white marble with brass fixtures',
  objects: ['vanity', 'mirror'],
  materials: ['white marble', 'brass'],
  colors: ['#e8e4dd'],
  room: 'bathroom',
})

describe('tokenize', () => {
  it('lowercases, splits, drops stopwords and short tokens', () => {
    expect(tokenize('Make the back wall like that Brick loft')).toEqual(['back', 'brick', 'loft'])
  })
})

describe('scoreCard / retrieve', () => {
  it('matches a partial material term ("brick" hits "red brick")', () => {
    expect(scoreCard(brickLoft, ['brick'])).toBeGreaterThan(0)
  })

  it('ranks the material-matching card first', () => {
    const out = retrieve([marbleBath, brickLoft], 'make the wall red brick', 3)
    expect(out[0].card.id).toBe('ref_brick')
  })

  it('excludes irrelevant and unindexed cards', () => {
    const out = retrieve([brickLoft, marbleBath, card('ref_raw')], 'brass fixtures for the bathroom', 3)
    expect(out.map((r) => r.card.id)).toEqual(['ref_marble'])
  })

  it('returns nothing for an all-stopword directive', () => {
    expect(retrieve([brickLoft], 'make the the and', 3)).toEqual([])
  })
})

describe('promptLine', () => {
  it('renders the compact factual line', () => {
    const line = promptLine(brickLoft)
    expect(line).toContain('ref_brick')
    expect(line).toContain('materials: red brick, oak, linen')
    expect(line).toContain('room: living room')
  })

  it('marks unindexed cards', () => {
    expect(promptLine(card('ref_x'))).toBe('ref_x — (unindexed)')
  })
})
