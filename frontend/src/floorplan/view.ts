/** What part of the plan is on screen, and what is picked in it. */
import { boundsOf, type Plan } from './plan'

export type Selection = { kind: 'room' | 'wall' | 'opening'; id: string } | null

export interface View { x: number; y: number; w: number; h: number }

/** A view of the whole plan with a margin. SVG's y runs down, so the plan is drawn at -y. */
export function viewOf(plan: Plan, margin = 0.9): View {
  const pts = [...plan.rooms.flatMap((r) => r.polygon), ...plan.walls.flatMap((w) => [w.a, w.b])]
  if (!pts.length) return { x: -1, y: -7, w: 10, h: 8 }
  const [x0, y0, x1, y1] = boundsOf(pts)
  return { x: x0 - margin, y: -y1 - margin, w: x1 - x0 + margin * 2, h: y1 - y0 + margin * 2 }
}

// 16px text on phones: anything smaller and iOS zooms the page when the field is focused.
export const INPUT = 'h-10 w-full rounded-lg border border-hairline bg-panel px-3 text-[16px] text-ink outline-none focus:border-brass md:text-[13px]'
