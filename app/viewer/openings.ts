/**
 * Doors and windows with real construction: panelled or flush leaves in the design's door
 * finish, architraves, hardware, and window frames with glazing bars and sills — per look.
 * The engine decides where openings are and which door finish is chosen; this is how they look.
 */
import type { MaterialBundle } from './materials'

interface DoorStyle { segments: { type: 'panel'; heightRatio: number; panelInset: number; panelDepth: number }[]; hardware: string }
interface WindowStyle { windowType: 'sliding' | 'casement'; columns: number[]; rows: number[]; frame: string }

const PANEL = (heightRatio: number, inset = 0.07) => ({ type: 'panel' as const, heightRatio, panelInset: inset, panelDepth: 0.012 })
const FLUSH = [{ type: 'panel' as const, heightRatio: 1, panelInset: 0, panelDepth: 0 }]

const DOOR: Record<string, DoorStyle> = {
  'sand-linen': { segments: FLUSH, hardware: 'library:metal-brass' },
  'quiet-luxury': { segments: FLUSH, hardware: 'library:metal-copper' },
  'neo-classic': { segments: [PANEL(0.62), PANEL(0.38)], hardware: 'library:preset-gold' },
  boho: { segments: [PANEL(0.5, 0.09), PANEL(0.5, 0.09)], hardware: 'library:metal-brass' },
}

/** Egyptian apartments mostly have aluminium sliders; Neo-Classic gets divided-lite casements. */
const WINDOW: Record<string, WindowStyle> = {
  'sand-linen': { windowType: 'sliding', columns: [0.5, 0.5], rows: [1], frame: '#d8d1c4' },
  'quiet-luxury': { windowType: 'sliding', columns: [0.5, 0.5], rows: [1], frame: '#3b332c' },
  'neo-classic': { windowType: 'casement', columns: [0.5, 0.5], rows: [0.28, 0.72], frame: '#f3efe8' },
  boho: { windowType: 'sliding', columns: [0.5, 0.5], rows: [1], frame: '#a67c52' },
}

export function doorProps(lookId: string, finish: { material: Parameters<MaterialBundle['refFor']>[0] } | null, mats: MaterialBundle) {
  const s = DOOR[lookId] ?? DOOR['sand-linen']!
  const leaf = finish ? mats.refFor(finish.material) : undefined
  return {
    segments: s.segments,
    frameThickness: 0.07, frameDepth: 0.14,
    ...(leaf ? { slots: { panel: leaf, frame: leaf, hardware: s.hardware } } : { slots: { hardware: s.hardware } }),
  }
}

export function windowProps(lookId: string, mats: MaterialBundle) {
  const s = WINDOW[lookId] ?? WINDOW['sand-linen']!
  const frame = mats.refFor({ color: s.frame, roughness: 0.45, metalness: s.frame === '#a67c52' ? 0 : 0.35 })
  return {
    windowType: s.windowType, columnRatios: s.columns, rowRatios: s.rows,
    frameThickness: 0.055, frameDepth: 0.09, columnDividerThickness: 0.035, rowDividerThickness: 0.03,
    sillDepth: 0.06, sillThickness: 0.03,
    slots: { frame },
  }
}
