import { describe, it, expect, beforeEach } from 'vitest'
import { useCannedRenders } from './canned-renders'

const LIVING = 'https://x.test/living.jpg'
const KITCHEN = 'https://x.test/kitchen.jpg'
const WILD = 'https://x.test/wild.jpg'

beforeEach(() => {
  useCannedRenders.setState({ pins: [], cursor: 0, enabled: false })
})

describe('canned renders — serving', () => {
  it('serves nothing while disabled, so the live renderer stays the default', () => {
    useCannedRenders.setState({ pins: [{ url: WILD, zoneId: null }], enabled: false })
    expect(useCannedRenders.getState().take(null)).toBeNull()
  })

  it('serves the frame pinned to the room the camera is standing in', () => {
    useCannedRenders.getState().pinAll([LIVING, KITCHEN])
    useCannedRenders.getState().tag(0, 'zone_living')
    useCannedRenders.getState().tag(1, 'zone_kitchen')
    expect(useCannedRenders.getState().take('zone_kitchen')).toBe(KITCHEN)
    expect(useCannedRenders.getState().take('zone_living')).toBe(LIVING)
  })

  it('returns the same frame for repeated presses in the same room', () => {
    useCannedRenders.getState().pinAll([LIVING, KITCHEN])
    useCannedRenders.getState().tag(0, 'zone_living')
    useCannedRenders.getState().tag(1, 'zone_kitchen')
    // Rendering the living room twice must not drift to the kitchen's frame.
    expect(useCannedRenders.getState().take('zone_living')).toBe(LIVING)
    expect(useCannedRenders.getState().take('zone_living')).toBe(LIVING)
    expect(useCannedRenders.getState().take('zone_living')).toBe(LIVING)
  })

  it('falls back to a wildcard for a room with no frame of its own', () => {
    useCannedRenders.getState().pinAll([LIVING, WILD])
    useCannedRenders.getState().tag(0, 'zone_living')
    // zone_bed2 has no pin; the untagged one covers it rather than serving the living room.
    expect(useCannedRenders.getState().take('zone_bed2')).toBe(WILD)
  })

  it('rotates among wildcards when nothing is tagged', () => {
    useCannedRenders.getState().pinAll([LIVING, KITCHEN])
    const a = useCannedRenders.getState().take(null)
    const b = useCannedRenders.getState().take(null)
    expect(a).not.toBe(b)
    // and wraps
    expect(useCannedRenders.getState().take(null)).toBe(a)
  })

  it('still serves when the camera is outside every room', () => {
    useCannedRenders.getState().pinAll([WILD])
    expect(useCannedRenders.getState().take(null)).toBe(WILD)
  })

  it('pinning enables, clearing disables', () => {
    useCannedRenders.getState().pinAll([WILD])
    expect(useCannedRenders.getState().enabled).toBe(true)
    useCannedRenders.getState().clear()
    expect(useCannedRenders.getState().enabled).toBe(false)
    expect(useCannedRenders.getState().take(null)).toBeNull()
  })

  it('untagging a pin returns it to wildcard duty', () => {
    useCannedRenders.getState().pinAll([LIVING])
    useCannedRenders.getState().tag(0, 'zone_living')
    expect(useCannedRenders.getState().take('zone_kitchen')).toBe(LIVING) // no wildcard, falls through to any pin
    useCannedRenders.getState().tag(0, null)
    expect(useCannedRenders.getState().pins[0].zoneId).toBeNull()
  })
})
