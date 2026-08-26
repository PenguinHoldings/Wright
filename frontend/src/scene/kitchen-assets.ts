/**
 * Kitchen assets (pillar C) — cabinets and appliances as first-class, placeable, movable ITEMS,
 * so a kitchen is something you lay out and edit, not a fixture baked into the room.
 *
 * These are PARAMETRIC: no GLB. An item whose asset lives here renders through CabinetUnit
 * (render3d/cabinet.tsx) instead of a plraceholder box, so a placed base cabinet reads as a
 * cabinet — carcass, door, brass pull, stone counter. Dimensions are real (metres) so placement,
 * collision, waypoints and the bill all reason about them like any other piece.
 *
 * Prices are rough Cairo estimates for now (marked estimate) purely so the bill treats them as
 * priced rather than fuzzy-matching a cabinet to a random sofa listing. Pillar B replaces them
 * with real, linked products.
 */
import type { Asset } from './asset-catalog'

export const KITCHEN_CATEGORIES = ['cabinet', 'appliance'] as const
export function isKitchenCategory(category: string | undefined): boolean {
  return category === 'cabinet' || category === 'appliance'
}

/** True for a parametric kitchen item, by asset-key prefix. Pure (no r3f) so scene modules can
 *  use it without pulling in the renderer. */
export function isCabinetItem(assetKey: string): boolean {
  return assetKey.startsWith('cabinet.') || assetKey.startsWith('appliance.')
}

/** width = along the wall, depth = into the room, height = up (metres). */
export const KITCHEN_ASSETS: Asset[] = [
  {
    key: 'cabinet.base', name: 'Base cabinet', category: 'cabinet', profile_tags: ['kitchen'],
    glb_url: '', dimensions: { width: 0.6, depth: 0.6, height: 0.9 },
    description: 'A 60 cm base unit with a stone counter — the building block of the run.',
    price_egp: 3500, retailer: 'estimate',
  },
  {
    key: 'cabinet.sink', name: 'Sink base', category: 'cabinet', profile_tags: ['kitchen'],
    glb_url: '', dimensions: { width: 0.8, depth: 0.6, height: 0.9 },
    description: 'A base unit with an inset sink and mixer tap.',
    price_egp: 5200, retailer: 'estimate',
  },
  {
    key: 'cabinet.wall', name: 'Wall cabinet', category: 'cabinet', profile_tags: ['kitchen'],
    glb_url: '', dimensions: { width: 0.6, depth: 0.35, height: 0.7 },
    description: 'A 60 cm upper cabinet, hung above the counter.',
    price_egp: 2200, retailer: 'estimate',
  },
  {
    key: 'cabinet.tall', name: 'Tall unit', category: 'cabinet', profile_tags: ['kitchen'],
    glb_url: '', dimensions: { width: 0.6, depth: 0.6, height: 2.1 },
    description: 'A full-height larder / oven-housing unit.',
    price_egp: 6800, retailer: 'estimate',
  },
  {
    key: 'cabinet.island', name: 'Kitchen island', category: 'cabinet', profile_tags: ['kitchen'],
    glb_url: '', dimensions: { width: 1.2, depth: 0.9, height: 0.9 },
    description: 'A free-standing island with a stone top.',
    price_egp: 9500, retailer: 'estimate',
  },
  {
    key: 'appliance.fridge', name: 'Fridge', category: 'appliance', profile_tags: ['kitchen'],
    glb_url: '', dimensions: { width: 0.7, depth: 0.7, height: 1.8 },
    description: 'A free-standing fridge-freezer.',
    price_egp: 18000, retailer: 'estimate',
  },
  {
    key: 'appliance.cooker', name: 'Cooker', category: 'appliance', profile_tags: ['kitchen'],
    glb_url: '', dimensions: { width: 0.6, depth: 0.6, height: 0.9 },
    description: 'A free-standing cooker with a glass hob.',
    price_egp: 12000, retailer: 'estimate',
  },
  {
    key: 'appliance.dishwasher', name: 'Dishwasher', category: 'appliance', profile_tags: ['kitchen'],
    glb_url: '', dimensions: { width: 0.6, depth: 0.6, height: 0.9 },
    description: 'An under-counter dishwasher.',
    price_egp: 14000, retailer: 'estimate',
  },
]

export const kitchenAssetKeys = KITCHEN_ASSETS.map((a) => a.key)
