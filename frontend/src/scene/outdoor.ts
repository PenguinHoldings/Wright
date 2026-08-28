/**
 * Outdoor spaces (gardens) — a zone whose category marks it as open-air. These render with a
 * ground material (grass/paving/decking) instead of an interior floor, get NO ceiling/roof (open
 * to the sky), and switch the scene to daylight-with-sky lighting. Everything else — walls,
 * openings, furniture, the bill — works exactly as it does indoors, so a garden is an additive
 * zone type, not a separate mode.
 */
import type { ZoneNode, Material } from './types'

export const OUTDOOR_CATEGORIES = ['garden', 'outdoor', 'yard', 'terrace', 'patio', 'balcony', 'courtyard']

export const isOutdoorZone = (z: Pick<ZoneNode, 'category'>): boolean =>
  OUTDOOR_CATEGORIES.includes((z.category || '').toLowerCase())

export const hasOutdoor = (zones: Pick<ZoneNode, 'category'>[]): boolean => zones.some(isOutdoorZone)

/** Default ground for a fresh garden — a grass lawn (the `grass` texture set; the green colour is
 *  the procedural fallback if the texture is still loading). */
export const DEFAULT_GARDEN_FLOOR: Material = { name: 'grass lawn', color: '#5b7d3f', texture: 'grass' }
