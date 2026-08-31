import { describe, expect, it } from 'vitest'
import { DEFAULT_SCENE } from './default-scene'
import { buildIssuePackage, ISSUE_PACKAGE_FORMAT } from './issue-package'
import type { WrightScene } from './wright-types'

const roles = ['sofa', 'armchair', 'rug', 'table', 'console', 'floor_lamps']

describe('issue package', () => {
  it('exports one consistent schematic snapshot with bill and room readiness', () => {
    const scene: WrightScene = {
      ...structuredClone(DEFAULT_SCENE),
      items: roles.map((category, index) => ({
        id: `item_${index}`,
        type: 'item' as const,
        assetKey: `${category}.test`,
        position: [1 + index * 0.5, 2] as [number, number],
        rotation: 0,
        dimensions: { width: 0.5, depth: 0.5, height: 0.5 },
        product: { title: `Test ${category}`, price_egp: 1_000 + index, retailer: 'Test maker', url: `https://example.test/${category}` },
        placedBy: 'wright_ai' as const,
      })),
    }

    const output = buildIssuePackage(scene, null, '2026-08-31T12:00:00.000Z')

    expect(output.format).toBe(ISSUE_PACKAGE_FORMAT)
    expect(output.issuedAt).toBe('2026-08-31T12:00:00.000Z')
    expect(output.scene.items).toHaveLength(6)
    expect(output.bill.total).toBe(6_015)
    expect(output.bill.unpriced).toBe(2)
    expect(output.roomReadiness.find((room) => room.category === 'living')?.complete).toBe(true)
    expect(output.roomReadiness.find((room) => room.category === 'kitchen')?.complete).toBe(false)
    expect(output.status).toContain('professional review required')
  })
})
