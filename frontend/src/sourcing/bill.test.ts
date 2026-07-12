import { describe, it, expect } from 'vitest'
import { parsePrice, fmtCompact } from './finishes'

describe('parsePrice', () => {
  it('parses plain EGP price strings', () => {
    expect(parsePrice('EGP 12,500')).toBe(12500)
    expect(parsePrice('12,500 EGP')).toBe(12500)
    expect(parsePrice('LE 4900')).toBe(4900)
  })

  it('parses estimate-marked prices (~ prefix)', () => {
    expect(parsePrice('~EGP 64,900')).toBe(64900)
    expect(parsePrice('~ EGP 3,500')).toBe(3500)
  })

  it('parses bare numbers', () => {
    expect(parsePrice('7500')).toBe(7500)
    expect(parsePrice('7,500.50')).toBe(7500.5)
  })

  it('rejects foreign currencies — they must not pollute an EGP total', () => {
    expect(parsePrice('$1,299')).toBeNull()
    expect(parsePrice('USD 40')).toBeNull()
    expect(parsePrice('€899')).toBeNull()
    expect(parsePrice('£120')).toBeNull()
  })

  it('rejects empty/absent/garbage values', () => {
    expect(parsePrice(null)).toBeNull()
    expect(parsePrice(undefined)).toBeNull()
    expect(parsePrice('')).toBeNull()
    expect(parsePrice('Price on site')).toBeNull()
    expect(parsePrice('EGP')).toBeNull()
    expect(parsePrice('0')).toBeNull()
  })
})

describe('fmtCompact', () => {
  it('renders thousands as k', () => {
    expect(fmtCompact(512_400)).toBe('EGP 512k')
    expect(fmtCompact(1_000)).toBe('EGP 1k')
  })

  it('renders millions with one decimal below 10M', () => {
    expect(fmtCompact(1_240_000)).toBe('EGP 1.2M')
    expect(fmtCompact(12_400_000)).toBe('EGP 12M')
  })

  it('renders small amounts in full', () => {
    expect(fmtCompact(950)).toBe('EGP 950')
  })
})
