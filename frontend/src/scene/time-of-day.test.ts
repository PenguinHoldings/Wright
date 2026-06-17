import { describe, it, expect } from 'vitest'
import { sunForHour } from './time-of-day'

describe('sunForHour', () => {
  it('is deterministic', () => {
    expect(sunForHour(13)).toEqual(sunForHour(13))
  })

  it('puts the sun highest at midday and low at the horizons', () => {
    const noon = sunForHour(12)
    const morning = sunForHour(7)
    const evening = sunForHour(17)
    expect(noon.sunPos[1]).toBeGreaterThan(morning.sunPos[1])
    expect(noon.sunPos[1]).toBeGreaterThan(evening.sunPos[1])
    expect(noon.sun).toBeGreaterThan(morning.sun)
  })

  it('rises in the east (+X) and sets in the west (−X)', () => {
    expect(sunForHour(7).sunPos[0]).toBeGreaterThan(0)
    expect(sunForHour(17).sunPos[0]).toBeLessThan(0)
  })

  it('returns a dim, cool night outside daylight hours', () => {
    const night = sunForHour(23)
    expect(night.sun).toBeLessThan(1)
    expect(night.env).toBeLessThan(0.5)
    expect(sunForHour(2)).toEqual(night)
  })

  it('wraps hours modulo 24', () => {
    expect(sunForHour(36)).toEqual(sunForHour(12))
  })
})
