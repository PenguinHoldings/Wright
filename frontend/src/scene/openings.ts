/**
 * Openings — the geometry + validation for doors and windows, so they become things the user
 * places and moves rather than fixtures baked in at generation time (build-rooms).
 *
 * An opening lives on a wall at a fractional centre `position` (0..1) and spans `width` metres
 * along it. Everything here is pure and unit-tested; the store methods, the chat mutators, and
 * the viewport gizmo all reason through these functions so "does it fit?" is answered one way.
 */
import type { OpeningNode, WallNode } from './types'

/** Minimum solid wall (metres) left at each wall end and between two openings — the pier. A
 *  door or window flush to a corner or kissing its neighbour reads as a modelling error. */
export const PIER = 0.08

/** Sensible default sizes (metres) when the user just says "add a door/window". */
export const DEFAULT_DOOR = { width: 0.9, height: 2.1 }
export const DEFAULT_WINDOW = { width: 1.2, height: 1.4, sill: 0.9 }

export function wallLength(w: WallNode): number {
  return Math.hypot(w.end[0] - w.start[0], w.end[1] - w.start[1]) || 0
}

/** Openings on a given wall, optionally filtered to a type, in left-to-right order along it. */
export function openingsOnWall(openings: OpeningNode[], wallId: string, type?: 'door' | 'window'): OpeningNode[] {
  return openings
    .filter((o) => o.wallId === wallId && (!type || o.type === type))
    .sort((a, b) => a.position - b.position)
}

/** The [start, end] the opening occupies along the wall, in metres from the wall's start. */
function span(position: number, width: number, L: number): [number, number] {
  const c = position * L
  return [c - width / 2, c + width / 2]
}

/** Does a candidate opening (position + width) sit fully on `wall`, clear of the piers and of
 *  every other opening already on that wall? `ignoreId` excludes an opening being edited. */
export function openingFits(
  wall: WallNode,
  existing: OpeningNode[],
  cand: { position: number; width: number },
  ignoreId?: string,
): boolean {
  const L = wallLength(wall)
  if (L <= 0 || cand.width <= 0) return false
  const [s, e] = span(cand.position, cand.width, L)
  if (s < PIER || e > L - PIER) return false
  for (const o of existing) {
    if (o.wallId !== wall.id || (ignoreId && o.id === ignoreId)) continue
    const [os, oe] = span(o.position, o.width, L)
    // Overlap if the spans (grown by a pier) intersect.
    if (s < oe + PIER && os < e + PIER) return false
  }
  return true
}

/** Clamp a fractional position so an opening of `width` stays fully on the wall (piers included).
 *  Does not resolve overlaps with siblings — use `openingFits` for that. */
export function clampOpeningPosition(wall: WallNode, width: number, position: number): number {
  const L = wallLength(wall)
  if (L <= 0) return position
  const halfFrac = (width / 2 + PIER) / L
  if (halfFrac >= 0.5) return 0.5 // wall too short to hold it anywhere but the middle
  return Math.max(halfFrac, Math.min(1 - halfFrac, position))
}

/** Find a free fractional position for a new opening of `width`, or null if the wall can't hold
 *  it. Tries the wall centre first, then walks outward in small steps so an added opening lands
 *  next to (not on top of) what's already there. */
export function findOpeningSlot(wall: WallNode, existing: OpeningNode[], width: number): number | null {
  const L = wallLength(wall)
  if (L < width + 2 * PIER) return null
  // Scan at ~10 cm resolution, trying positions closest to the wall centre first so a new
  // opening lands centred when it can, and tucks in beside its neighbours when it can't.
  const steps = Math.max(20, Math.ceil(L / 0.1))
  const cands: number[] = []
  for (let i = 0; i <= steps; i++) cands.push(i / steps)
  cands.sort((a, b) => Math.abs(a - 0.5) - Math.abs(b - 0.5))
  for (const p of cands) {
    if (openingFits(wall, existing, { position: p, width })) return p
  }
  return null
}

let openingSeq = 0
function uid(): string {
  return `opening_${Date.now().toString(36)}_${(openingSeq++).toString(36)}`
}

/** Build a default door/window sitting in the first free slot on `wall`, or null if it can't fit. */
export function makeOpening(
  type: 'door' | 'window',
  wall: WallNode,
  existing: OpeningNode[],
  overrides?: { width?: number; height?: number; sill?: number; position?: number },
): OpeningNode | null {
  const base = type === 'door' ? DEFAULT_DOOR : DEFAULT_WINDOW
  const width = overrides?.width ?? base.width
  const height = overrides?.height ?? base.height
  const position = overrides?.position ?? findOpeningSlot(wall, existing, width)
  if (position == null) return null
  if (!openingFits(wall, existing, { position, width })) return null
  const node: OpeningNode = { id: uid(), type, wallId: wall.id, width, height, position }
  if (type === 'window') node.sill = overrides?.sill ?? DEFAULT_WINDOW.sill
  return node
}
