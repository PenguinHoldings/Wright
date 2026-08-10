/**
 * Emit the developer marketing plan for the demo flat. Harness, not a test:
 *   EMIT=1 npx vitest run src/drawings/emit-marketing.test.ts
 * Writes drawing-samples/unit-402-plan.svg — the plan the demo "imports".
 */
import { describe, it, expect } from 'vitest'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { DEMO_SCENE } from '../scene/demo-template'
import { renderMarketingPlan } from './marketing-plan'

describe.skipIf(!process.env.EMIT)('marketing plan', () => {
  it('renders the demo flat as a developer sales plan', () => {
    const svg = renderMarketingPlan(DEMO_SCENE, { title: 'Unit 402', subtitle: '2 Bedroom · 88 m² · New Cairo' })
    const out = resolve('drawing-samples')
    mkdirSync(out, { recursive: true })
    writeFileSync(resolve(out, 'unit-402-plan.svg'), svg, 'utf8')
    expect(svg.startsWith('<svg')).toBe(true)
    expect(svg).not.toMatch(/NaN|undefined/)
  })
})
