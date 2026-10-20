/**
 * The app's short path (branch `app`): from a few swiped rooms straight to the designer at work on
 * the reception — no interview, rounds, brief, concepts or budget step in between. The full taste
 * flow is still in the code; this is only how the app enters and leaves it.
 */
import { compile, plan as getPlan, tasteDesign, type Profile } from '@wright/engine'
import { track } from './analytics'
import { useDesign } from './design-store'
import { forgetCurrentProject } from './projects'

/** Swipes before the designer can start: enough for a direction, few enough for a phone. */
export const QUICK_SWIPES = 6

/** Open a designer-led home from the profile and start the designer on its reception. */
export function startDesigning(planId: string, profile: Profile): void {
  const d = { ...tasteDesign(planId, profile, 'super_lux'), designer: true }
  forgetCurrentProject()
  const s = useDesign.getState()
  s.open(d)
  const first = getPlan(planId).rooms.find((r) => r.type === 'reception')
  if (first) s.setView({ kind: 'room', roomId: first.id })
  track('design_built', { plan: planId, look: d.look, taste: true, household: null, grade: d.grade, mode: 'quick', total: Math.round(compile(d).bom.total) })
  if (first) void s.designRoom(first.id)
}
