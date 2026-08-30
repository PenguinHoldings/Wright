import { describe, expect, it } from 'vitest'
import { AnyNode as PascalAnyNode, type AnyNode, type AnyNodeId } from '@pascal-app/core'
import { DEFAULT_SCENE } from './default-scene'
import { pascalHeadingToWright, pascalToWright, toPascalPlan, toWrightPlan, wrightHeadingToPascal, wrightToPascal } from './wright-pascal'
import type { WrightScene } from './wright-types'

const scene: WrightScene = {
  ...structuredClone(DEFAULT_SCENE),
  lighting: 'golden_hour',
  lightingIntensity: 0.72,
  timeOfDay: 17.5,
  items: [{
    id: 'sofa_1', type: 'item', assetKey: 'sofa.mena', position: [2.2, 3.4], rotation: 35,
    elevation: 0.1, dimensions: { width: 2.1, depth: 0.9, height: 0.82 }, placedBy: 'wright_ai',
    product: { title: 'Local linen sofa', price_egp: 32000, url: 'https://example.test/sofa', retailer: 'Maker' },
  }],
  annotations: [{ id: 'outlet_1', type: 'annotation', kind: 'add_outlet', position: [4, 0], wallId: 'wall_south', height: 0.35, note: 'TV outlet' }],
}

describe('Wright and Pascal scene boundary', () => {
  it('converts coordinate and heading conventions reversibly', () => {
    expect(toWrightPlan(toPascalPlan([2.5, -7]))).toEqual([2.5, -7])
    for (const heading of [0, 35, 90, 180, 270, 359]) {
      expect(pascalHeadingToWright(wrightHeadingToPascal(heading))).toBeCloseTo(heading, 8)
    }
  })

  it('round trips architecture, products, lighting, and annotations', () => {
    const graph = wrightToPascal(scene)
    for (const node of Object.values(graph.nodes)) expect(PascalAnyNode.safeParse(node).success).toBe(true)
    const restored = pascalToWright(graph)

    expect(graph.rootNodeIds).toHaveLength(1)
    expect(restored.walls).toHaveLength(scene.walls.length)
    expect(restored.zones).toHaveLength(scene.zones.length)
    expect(restored.openings).toHaveLength(scene.openings.length)
    expect(restored.items).toHaveLength(1)
    expect(restored.annotations).toEqual(scene.annotations)
    expect(restored.lighting).toBe('golden_hour')
    expect(restored.lightingIntensity).toBe(0.72)
    expect(restored.items[0]?.product?.price_egp).toBe(32000)
    expect(restored.items[0]?.position).toEqual([2.2, 3.4])
    expect(restored.items[0]?.rotation).toBeCloseTo(35, 8)
    expect(restored.openings.find((opening) => opening.id === 'window_north')?.sill).toBeCloseTo(0.8, 8)
  })

  it('projects manual Pascal transforms back into the Wright scene', () => {
    const graph = structuredClone(wrightToPascal(scene))
    const item = Object.values(graph.nodes).find((node) => node.type === 'item') as AnyNode & {
      position: [number, number, number]
      rotation: [number, number, number]
    }
    graph.nodes[item.id as AnyNodeId] = {
      ...item,
      position: [5.25, 0.2, -1.75],
      rotation: [0, wrightHeadingToPascal(225), 0],
    } as AnyNode

    const restored = pascalToWright(graph)
    expect(restored.items[0]?.position).toEqual([5.25, 1.75])
    expect(restored.items[0]?.elevation).toBe(0.2)
    expect(restored.items[0]?.rotation).toBeCloseTo(225, 8)
  })
})
