import { compile, defaultDesign, GRADES, LOOKS, PLANS } from '@wright/engine'
import { describe, expect, it } from 'vitest'
import { modelToPascal } from './to-pascal'

describe('SceneModel → Pascal graph', () => {
  it.each(LOOKS.flatMap((l) => PLANS.map((p) => [l.id, p.id] as const)))('%s · %s converts and validates', (lookId, planId) => {
    for (const grade of GRADES) {
      const { scene } = compile(defaultDesign(planId, lookId, grade))
      const out = modelToPascal(scene)
      const nodes = Object.values(out.graph.nodes)
      expect(nodes.filter((n) => n.type === 'wall')).toHaveLength(scene.walls.length)
      expect(nodes.filter((n) => n.type === 'procedural-item')).toHaveLength(scene.items.length + scene.fixtures.length)
      // Every child reference resolves.
      for (const n of nodes) for (const c of ((n as { children?: string[] }).children ?? [])) expect(out.graph.nodes[c as keyof typeof out.graph.nodes]).toBeTruthy()
      // Every tappable item maps back to the engine.
      for (const item of scene.items) expect(out.targets.get(out.itemNodeIds.get(item.id)!)).toMatchObject({ kind: 'item', itemId: item.id })
    }
  })

  it('maps plan north to Pascal -z and headings to rotations', () => {
    const { scene } = compile(defaultDesign('compound-3br-165', 'sand-linen', 'lux'))
    const out = modelToPascal(scene)
    const sofaId = out.itemNodeIds.get('reception.sofa.0')!
    const sofa = out.graph.nodes[sofaId as keyof typeof out.graph.nodes] as unknown as { position: number[]; rotation: number[] }
    expect(sofa.position[2]).toBeCloseTo(-5.45)
    // Heading 180 (faces south) → rotationY 0 (Pascal +z = south).
    expect(sofa.rotation[1]).toBeCloseTo(0)
  })
})
