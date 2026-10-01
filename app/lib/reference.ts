/**
 * A curated reference laid into an apartment, instantly and without a model: the plan's first room
 * of the reference's type that's big enough gets its pieces, palette and moves (see
 * engine/src/agent/reference.ts). Keeps the person's taste and grade when there's a design already.
 */
import { plan as getPlan, type Design } from '@wright/engine'
import { applyToDesign, draftFromReference, newSession, referencesFor, worldFor, type Reference } from '@wright/engine/agent'
import { emptyProfile, tasteDesign } from '@wright/engine/taste'

export function fromReference(planId: string, ref: Reference, base?: Design): { design: Design; roomId: string } | null {
  const plan = getPlan(planId)
  const room = plan.rooms.find((r) => r.type === ref.room && referencesFor(r.type, r).some((x) => x.id === ref.id))
  if (!room) return null
  const profile = base?.taste ?? emptyProfile()
  const grade = base?.grade ?? 'super_lux'
  const s = newSession(worldFor(plan, room), grade, profile)
  draftFromReference(s, ref)
  return { design: applyToDesign(s, base?.plan === planId ? base : tasteDesign(planId, profile, grade)), roomId: room.id }
}
