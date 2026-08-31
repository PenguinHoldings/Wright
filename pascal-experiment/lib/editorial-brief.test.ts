import { describe, expect, it } from 'vitest'
import { buildEditorialBrief } from './editorial-brief'
import type { WrightAsset } from './wright-types'

const asset = (key: string, name: string, category: string): WrightAsset => ({
  key, name, category, glb_url: `/assets/${key}.glb`, dimensions: { width: 1, depth: 1, height: 1 },
  price_egp: 1000, retailer: 'IKEA Egypt',
})

describe('editorial preference brief', () => {
  it('infers a correctable collection and only recommends placement-ready anchors', () => {
    const brief = buildEditorialBrief({
      expression: 'quiet', warmth: 'warm_earthy', light: 'light_airy', decoration: 'clean_lined',
      tactility: 'natural_tactile', locality: 'rooted_local',
    }, [
      asset('sofa.warm', 'beige natural sofa', 'sofa'), asset('armchair.rattan', 'rattan armchair', 'armchair'),
      asset('rug.wool', 'natural wool rug', 'rug'), asset('table.oak', 'oak coffee table', 'table'),
      asset('console.oak', 'oak console', 'console'), asset('lamp.warm', 'warm floor lamp', 'floor_lamps'),
      { ...asset('rug.catalog_only', 'catalog rug', 'rug'), glb_url: '' },
    ])
    expect(['Warm Modern', 'Mediterranean Modern', 'Quiet Natural']).toContain(brief.collectionName)
    expect(brief.anchorKeys).toEqual(['sofa.warm', 'armchair.rattan', 'rug.wool'])
    expect(brief.supportingKeys).toEqual(['table.oak', 'console.oak', 'lamp.warm'])
    expect(brief.referenceLabels).toHaveLength(6)
    expect(brief.provenance.kind).toBe('wright_generated_study')
  })
})
