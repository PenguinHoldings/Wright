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
      const real = scene.items.filter((i) => i.asset)
      const backsplash = scene.fixtures.filter((f) => f.kind === 'backsplash')
      expect(real.length).toBeGreaterThan(10)
      const fascia = nodes.filter((n) => n.type === 'procedural-item' && n.name === 'gypsum fascia')
      expect(fascia.length).toBeGreaterThan(0)
      expect(nodes.filter((n) => n.type === 'procedural-item')).toHaveLength(scene.items.length - real.length + backsplash.length + fascia.length + scene.decor.filter((d) => !d.asset).length)
      // Dry rooms get a gypsum drop band; wet rooms keep a flat ceiling.
      const drops = nodes.filter((n) => n.type === 'ceiling' && String(n.id).endsWith('-drop'))
      expect(drops.length).toBeGreaterThan(3)
      expect(drops.some((n) => /bath|wc/.test(String(n.id)))).toBe(false)
      const items = nodes.filter((n) => n.type === 'item') as unknown as { asset: { src: string } }[]
      // Real models: IKEA products, and library scans (stand-ins and styling), all same-origin.
      expect(items).toHaveLength(real.length + scene.decor.filter((d) => d.asset).length)
      for (const it of items) expect(it.asset.src).toMatch(/\/api\/models\/(ikea\/\d{8}|library\/[A-Za-z0-9_]+)\.glb$/)
      expect(scene.decor.some((d) => d.asset?.kind === 'library')).toBe(true)
      // Every kitchen run is a native cabinet with modules (sink, hob, fridge column …).
      const runs = nodes.filter((n) => n.type === 'cabinet') as unknown as { children: string[] }[]
      expect(runs.length).toBeGreaterThanOrEqual(scene.fixtures.length - backsplash.length)
      for (const r of runs) expect(r.children.length).toBeGreaterThan(0)
      const stacks = JSON.stringify(nodes.filter((n) => n.type === 'cabinet-module'))
      for (const part of ['"sink"', '"cooktop-gas"', '"dishwasher"']) expect(stacks).toContain(part)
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
