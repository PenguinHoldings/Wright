import { describe, it, expect, beforeEach } from 'vitest'
import { designServices, servicesFor } from './services'
import { DEMO_SCENE } from './demo-template'
import { buildWaypoints } from './waypoints'
import { useScene } from './store'
import { dispatch } from './mutators'
import { zoneFloorArea } from '../sourcing/quantities'
import type { ZoneNode, AnnotationKind } from './types'

const zone = (category: string): ZoneNode => ({
  id: `zone_${category}`, type: 'zone', name: category, category,
  polygon: [[0, 0], [0, 4], [4, 4], [4, 0]],
  floorMaterial: { name: 'oak', color: '#c8a882' },
})

const kinds = (z: ZoneNode, area: number, ext = true): AnnotationKind[] =>
  servicesFor(z, area, ext).map((n) => n.kind)

const countOf = (z: ZoneNode, area: number, kind: AnnotationKind, ext = true): number =>
  servicesFor(z, area, ext).find((n) => n.kind === kind)?.count ?? 0

describe('servicesFor — habitable rooms', () => {
  it('cools every habitable room, on an exterior wall', () => {
    expect(kinds(zone('living'), 30)).toContain('ac_unit')
    expect(kinds(zone('bedroom'), 14)).toContain('ac_unit')
  })

  it('omits the AC when there is no exterior wall rather than placing it nowhere', () => {
    expect(kinds(zone('bedroom'), 14, false)).not.toContain('ac_unit')
  })

  it('does not cool circulation or wet rooms', () => {
    for (const c of ['hallway', 'bathroom', 'kitchen']) {
      expect(kinds(zone(c), 6)).not.toContain('ac_unit')
    }
  })
})

describe('servicesFor — wet rooms', () => {
  it('gives every wet room BOTH supply and drainage', () => {
    for (const c of ['kitchen', 'bathroom']) {
      const k = kinds(zone(c), 10)
      expect(k).toContain('plumbing_point')
      expect(k).toContain('drainage_point')
    }
  })

  it('keeps general sockets out of the bathroom (one appliance point only)', () => {
    expect(countOf(zone('bathroom'), 5, 'add_outlet')).toBe(1)
  })

  it('gives the bathroom two fixtures, the kitchen one', () => {
    expect(countOf(zone('bathroom'), 5, 'drainage_point')).toBe(2)
    expect(countOf(zone('kitchen'), 12, 'drainage_point')).toBe(1)
  })

  it('leaves dry rooms with no water at all', () => {
    const k = kinds(zone('bedroom'), 14)
    expect(k).not.toContain('plumbing_point')
    expect(k).not.toContain('drainage_point')
  })
})

describe('servicesFor — density scales with the room', () => {
  it('gives a big open-plan living room more sockets than a small bedroom', () => {
    expect(countOf(zone('living'), 40, 'add_outlet')).toBeGreaterThan(countOf(zone('bedroom'), 12, 'add_outlet'))
  })

  it('adds ceiling points as area grows', () => {
    expect(countOf(zone('living'), 40, 'light_point')).toBeGreaterThan(countOf(zone('living'), 12, 'light_point'))
  })

  it('always switches the light, and switches a corridor from both ends', () => {
    expect(countOf(zone('bedroom'), 14, 'add_switch')).toBe(1)
    expect(countOf(zone('hallway'), 6, 'add_switch')).toBe(2)
  })

  it('is deterministic — the same room always yields the same design', () => {
    expect(servicesFor(zone('living'), 30, true)).toEqual(servicesFor(zone('living'), 30, true))
  })

  it('carries reasoning on every need, for the drawing schedules', () => {
    for (const need of servicesFor(zone('kitchen'), 12, true)) expect(need.why.length).toBeGreaterThan(0)
  })
})

describe('designServices — over a real multi-room plan', () => {
  beforeEach(() => {
    useScene.setState({ scene: structuredClone(DEMO_SCENE) })
  })

  const run = () => {
    const scene = useScene.getState().scene
    return designServices(buildWaypoints(scene), scene, zoneFloorArea, (calls) => dispatch(calls))
  }

  it('services EVERY room, not just the ones whose id matches a category', () => {
    const out = run()
    // Regression: region keys were derived by stripping the `zone_` prefix, which only
    // resolved for rooms that happened to share a name with their category. Master Bedroom,
    // Bedroom 2 and Bathroom silently got nothing.
    for (const zone of DEMO_SCENE.zones) {
      expect(out.lines.some((l) => l.startsWith(zone.name))).toBe(true)
    }
  })

  it('reaches the wet rooms — the kitchen and bathroom get supply AND drainage', () => {
    run()
    const anns = useScene.getState().scene.annotations ?? []
    expect(anns.filter((a) => a.kind === 'plumbing_point').length).toBeGreaterThanOrEqual(3)
    expect(anns.filter((a) => a.kind === 'drainage_point').length).toBeGreaterThanOrEqual(3)
  })

  it('cools all three habitable rooms', () => {
    run()
    const acs = (useScene.getState().scene.annotations ?? []).filter((a) => a.kind === 'ac_unit')
    expect(acs.length).toBe(3) // living + two bedrooms
  })

  it('triggers every MEP drawing sheet', () => {
    run()
    const kinds = new Set((useScene.getState().scene.annotations ?? []).map((a) => a.kind))
    for (const k of ['add_outlet', 'add_switch', 'light_point', 'ac_unit', 'plumbing_point', 'drainage_point']) {
      expect(kinds.has(k as AnnotationKind)).toBe(true)
    }
  })
})
