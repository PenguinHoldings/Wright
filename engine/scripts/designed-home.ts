/**
 * A designer-led home with its living rooms and bedrooms designed by the plain stand-in (no model
 * call), as a Design JSON — for measuring and looking at designed rooms without waiting for the designer.
 * Usage: npx tsx engine/scripts/designed-home.ts out.json [plan]
 */
import { writeFileSync } from 'node:fs'
import { designable, designRoom } from '../src/agent'
import { maybeEntry, plan as getPlan } from '../src/data'
import { profileFromEvidence, tasteDesign } from '../src/taste'

const [out, planId = 'compound-3br-165'] = process.argv.slice(2)
if (!out) throw new Error('usage: designed-home.ts out.json [plan]')
let design = { ...tasteDesign(planId, profileFromEvidence([], {}), 'super_lux'), designer: true }
for (const room of getPlan(planId).rooms.filter((r) => designable(r.type))) {
  design = (await designRoom(design, room.id, async () => undefined)).design as typeof design
}
const entries = Object.values(design.rooms).flatMap((r) => r.arrangement?.placements ?? []).map((p) => p.entry).filter(Boolean) as string[]
const kinds = new Map<string, number>()
for (const id of new Set(entries)) { const k = maybeEntry(id)?.asset?.kind ?? 'recipe'; kinds.set(k, (kinds.get(k) ?? 0) + 1) }
writeFileSync(out, JSON.stringify(design))
console.log(`${Object.values(design.rooms).filter((r) => r.arrangement).length} rooms designed, ${new Set(entries).size} products:`, Object.fromEntries(kinds))
