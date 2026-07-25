/**
 * Live resolver probe for annotate_construction (W7).
 *
 * Not a unit test — it calls the real backend and the real model, so it is skipped unless
 * PROBE=1 is set. It exists because W7 shipped without ever being driven end-to-end: the
 * session that built it had a stale backend, so nobody has seen the resolver actually emit
 * an annotation call against a real waypoint registry. The deterministic half is covered by
 * construction.test.ts; this covers the half that talks to a model.
 *
 *   PROBE=1 npx vitest run src/scene/construction-live.test.ts
 */
import { describe, it, expect } from 'vitest'
import { TEMPLATE_SCENE } from './template'
import { sceneSummary } from './serialize'
import { buildWaypoints } from './waypoints'
import { isAnnotationKind } from './construction'

const BACKEND = 'http://localhost:8000'

// Each prompt names a different annotation kind and a different `at` form, so a pass means
// the model can hit both the wall-waypoint and region-waypoint paths.
const PROMPTS = [
  'Knock down the wall between the living room and the kitchen.',
  'Add power outlets on the living room back wall.',
  'Put an AC unit in the master bedroom.',
  'Add a drainage point in the kitchen for the sink.',
]

describe.skipIf(!process.env.PROBE)('annotate_construction — live resolver', () => {
  for (const prompt of PROMPTS) {
    it(`emits a valid annotation for: "${prompt}"`, async () => {
      const res = await fetch(`${BACKEND}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [{ role: 'user', content: prompt }],
          // Explicit, because DEFAULT_PROVIDER falls back to whatever LLM_PROVIDER says and
          // only OpenRouter is exercised in practice — Gemini rejects the scheme tools'
          // schemas outright (`additionalProperties` is not in its function-calling subset).
          provider: 'openrouter',
          scene: sceneSummary(TEMPLATE_SCENE),
          waypoints: buildWaypoints(TEMPLATE_SCENE),
        }),
      })

      expect(res.ok, `backend returned ${res.status}`).toBe(true)
      const body = await res.json()
      const calls: Array<{ name: string; arguments: Record<string, unknown> }> = body.tool_calls ?? []

      console.log(`\n"${prompt}"\n  ->`, JSON.stringify(calls, null, 2), '\n  say:', body.message)

      const ann = calls.find((c) => c.name === 'annotate_construction')
      expect(ann, `no annotate_construction call; got ${calls.map((c) => c.name).join(', ') || 'none'}`).toBeTruthy()
      expect(isAnnotationKind(ann!.arguments.kind as string)).toBe(true)
      expect(ann!.arguments.at, 'annotation has no `at`').toBeTruthy()
    }, 90_000)
  }
})
