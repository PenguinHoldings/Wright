import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest'
import { rankAssetsForBrief, prewarmForBrief, _resetPrewarmForTest } from './asset-prewarm'
import { _setCatalogForTest } from './asset-catalog'

const CATALOG = [
  { key: 'sofa.white_linen', name: 'White Linen Sofa', category: 'sofa', glb_url: '/a/white_sofa.glb', dimensions: { width: 2.2, depth: 0.9, height: 0.8 } },
  { key: 'sofa.leather_classic', name: 'Classic Leather Sofa', category: 'sofa', glb_url: '/a/leather_sofa.glb', dimensions: { width: 2.4, depth: 0.95, height: 0.85 } },
  { key: 'table.coffee_glass', name: 'Glass Coffee Table', category: 'table', glb_url: '/a/coffee.glb', dimensions: { width: 1.1, depth: 0.6, height: 0.4 } },
  { key: 'rug.white_round', name: 'White Round Rug', category: 'rug', glb_url: '/a/rug.glb', dimensions: { width: 2, depth: 2, height: 0.02 } },
  { key: 'lamp.floor_black', name: 'Black Floor Lamp', category: 'lamp', glb_url: '/a/lamp.glb', dimensions: { width: 0.3, depth: 0.3, height: 1.6 } },
]

beforeEach(() => {
  _setCatalogForTest(CATALOG as never)
  _resetPrewarmForTest()
})
afterEach(() => { vi.unstubAllGlobals() })

describe('rankAssetsForBrief', () => {
  it('puts the named category first', () => {
    const urls = rankAssetsForBrief('add a sofa to the living room')
    expect(urls[0]).toMatch(/sofa/)
  })

  it('lets a colour word pick between two assets of the same category', () => {
    // Both sofas match the category; "white" should break the tie toward the white one.
    const urls = rankAssetsForBrief('add a white sofa')
    expect(urls[0]).toBe('/a/white_sofa.glb')
  })

  it('returns nothing for a brief with no catalog signal', () => {
    expect(rankAssetsForBrief('paint the back wall a warm off-white')).toEqual([])
  })

  it('ignores filler words that would otherwise match everything', () => {
    // "room", "the", "add" are stopwords: on their own they must not warm the catalog.
    expect(rankAssetsForBrief('add to the room')).toEqual([])
  })

  it('caps how many it will guess at', () => {
    expect(rankAssetsForBrief('sofa table rug lamp coffee', 2)).toHaveLength(2)
  })

  it('never returns the same url twice', () => {
    const urls = rankAssetsForBrief('sofa sofa sofa')
    expect(new Set(urls).size).toBe(urls.length)
  })
})

describe('prewarmForBrief', () => {
  it('fetches the likely assets at low priority', () => {
    const f = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(() => Promise.resolve(new Response()))
    vi.stubGlobal('fetch', f)

    const warmed = prewarmForBrief('add a white sofa')
    expect(warmed.length).toBeGreaterThan(0)
    expect(f).toHaveBeenCalledTimes(warmed.length)
    expect(f.mock.calls[0][1]).toMatchObject({ priority: 'low' })
  })

  it('never warms the same asset twice in a session', () => {
    const f = vi.fn(() => Promise.resolve(new Response()))
    vi.stubGlobal('fetch', f)

    prewarmForBrief('add a white sofa')
    const calls = f.mock.calls.length
    prewarmForBrief('add a white sofa')
    expect(f.mock.calls.length).toBe(calls)
  })

  it('a failed warm is forgotten, so the asset can be retried', async () => {
    const f = vi.fn(() => Promise.reject(new Error('offline')))
    vi.stubGlobal('fetch', f)

    prewarmForBrief('add a white sofa')
    await Promise.resolve(); await Promise.resolve()
    const first = f.mock.calls.length

    prewarmForBrief('add a white sofa')
    expect(f.mock.calls.length).toBeGreaterThan(first)
  })

  it('never throws, whatever fetch does', () => {
    vi.stubGlobal('fetch', () => { throw new Error('boom') })
    expect(() => prewarmForBrief('add a sofa')).not.toThrow()
  })

  it('does nothing when the brief has no signal', () => {
    const f = vi.fn(() => Promise.resolve(new Response()))
    vi.stubGlobal('fetch', f)
    expect(prewarmForBrief('make the wall red')).toEqual([])
    expect(f).not.toHaveBeenCalled()
  })
})
