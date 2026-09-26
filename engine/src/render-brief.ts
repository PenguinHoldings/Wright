/**
 * A faithful, compact description of one room for the photoreal render — built from the
 * resolved design, so the render prompt always names the specified finishes and products.
 */
import { resolveDesign } from './resolve'
import { GRADE_LABEL, SLOT_LABEL, SURFACE_LABEL, type Design } from './types'

export interface RenderBrief {
  lookId: string
  roomId: string
  description: string
  style: string
}

export function renderBrief(design: Design, roomId: string): RenderBrief {
  const r = resolveDesign(design)
  const x = r.rooms.find((y) => y.room.id === roomId)
  if (!x) throw new Error(`Unknown room ${roomId}`)
  const finishes = Object.entries(x.finishes)
    .filter(([s]) => s !== 'bath_fittings')
    .map(([s, e]) => `${SURFACE_LABEL[s as keyof typeof SURFACE_LABEL]}: ${e!.name.toLowerCase()}`)
  const pieces = Object.entries(x.furniture).map(([s, e]) => `${SLOT_LABEL[s as keyof typeof SLOT_LABEL].toLowerCase()} (${e!.name})`)
  const palette = r.look.palette.map((p) => p.name.toLowerCase()).join(', ')
  const description = [
    `The ${x.room.name.toLowerCase()} of an upscale ${r.plan.name.toLowerCase()} in Cairo, finished in the ${r.look.name} look (${GRADE_LABEL[x.grade]}).`,
    finishes.length ? `${finishes.join('; ')}.` : '',
    pieces.length ? `Furniture: ${pieces.join(', ')}.` : '',
    `Palette: ${palette}.`,
  ].filter(Boolean).join(' ')
  return { lookId: r.look.id, roomId, description: description.slice(0, 3800), style: r.look.render_style }
}
