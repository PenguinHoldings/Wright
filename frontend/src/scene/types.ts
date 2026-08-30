/**
 * Scene IR — the structured intermediate representation of a design.
 *
 * This is Wright's source of truth (Stage 3 in the compiler). The Resolver reads a
 * snapshot of it, the Mutator edits it deterministically, and the Render projects it to
 * pixels. It is intentionally flat and render-friendly — one level (a single floor),
 * geometry in metres, origin at the south-west corner, +X east, +Y north, up = +Z(world Y).
 */

export type Vec2 = [number, number]
export type Vec3 = [number, number, number]

/** A surface/object finish. `color` drives the 3D view; `texture` conditions the render. */
export interface Material {
  name: string
  color: string
  texture?: string
  /** Real buyable product bound to this finish (pillar B.3) — a scraped tile/paint/covering.
   *  When set, the Bill prices this surface EXACTLY (area × the product's per-unit price) instead
   *  of the graded market estimate. The rendered look stays the texture/color; only the commerce
   *  facts are bound, exactly as ItemNode.product does for furniture. */
  product?: BoundProduct
}

export interface WallNode {
  id: string
  type: 'wall'
  start: Vec2
  end: Vec2
  height: number
  exterior: boolean
  material: Material
  /** stable semantic tag, e.g. "back_wall", "living_kitchen_divider" */
  semantic?: string
}

export interface ZoneNode {
  id: string
  type: 'zone'
  name: string
  /** room category: living | kitchen | bedroom | bathroom | hallway */
  category: string
  polygon: Vec2[]
  floorMaterial: Material
  /** Ceiling finish. Undefined = white plaster (the renderer's default). */
  ceiling?: Material
}

export interface OpeningNode {
  id: string
  type: 'door' | 'window'
  wallId: string
  width: number
  height: number
  /** fractional position along the wall, 0..1 */
  position: number
  /** sill height for windows (metres) */
  sill?: number
}

/**
 * A real, buyable product bound to a placed item (pillar B). This is the explicit link that
 * makes the bill exact BY CONSTRUCTION — the price/URL come from a specific scraped retailer
 * product the user or AI chose, never a fuzzy guess. The 3D in the viewport stays a proxy; only
 * the commerce facts are bound here.
 */
export interface BoundProduct {
  title: string
  /** Exact retail price in EGP, or null when the listing had no price. For furniture this is a
   *  per-item price; for a finish (B.3) it is per `unit` (e.g. per m² of tile, per litre of paint). */
  price_egp: number | null
  url: string
  retailer: string
  image?: string | null
  /** Price basis for a finish binding: 'm²' | 'L' | 'each'. Absent = 'each' (furniture). The Bill
   *  multiplies a finish line's measured quantity by this per-unit price. */
  unit?: string
}

export interface ItemNode {
  id: string
  type: 'item'
  assetKey: string
  /** floor-plan position [x, y] in metres */
  position: Vec2
  /** rotation about the up axis, degrees (0 = facing north / +Y) */
  rotation: number
  /** metres from the floor to the piece's BASE. Absent/0 = standing on the floor. Set when a
   *  piece sits on another (a lamp on a console), so height is part of a placement rather than
   *  a separate concept. */
  elevation?: number
  dimensions: { width: number; depth: number; height: number }
  color?: string
  placedBy?: 'user' | 'wright_ai'
  /** The real product this item is bought as (pillar B). When set, the bill prices it exactly. */
  product?: BoundProduct
}

/**
 * Construction-intent annotation (W7) — the entities that make the scene *buildable*, not
 * just furnished. These carry no photoreal geometry; they are a markup layer over the IR
 * (wall removals, electrical/water/AC points) that (a) renders as a professional overlay,
 * (b) contributes quantities to the Bill, and (c) becomes line items in the scope of work a
 * contractor quotes against. "Wright quantifies and specifies; humans certify" — a
 * remove_wall is ALWAYS flagged structural-verification-required, never a stamped drawing.
 */
export type AnnotationKind =
  | 'remove_wall'
  | 'add_outlet'
  | 'add_switch'
  | 'light_point'
  | 'ac_unit'
  | 'drainage_point'
  | 'plumbing_point'

export interface AnnotationNode {
  id: string
  type: 'annotation'
  kind: AnnotationKind
  /** Floor-plan position [x, y] in metres. For remove_wall this is the wall midpoint. */
  position: Vec2
  /** The wall this annotation attaches to, when it has one (always for remove_wall; set for
   *  wall-mounted points like outlets/switches). */
  wallId?: string
  /** Height up the wall in metres for wall-mounted points (outlet ~0.3, switch ~1.1). */
  height?: number
  /** Free-text spec, e.g. "double socket", "split AC 1.5HP", "load-bearing?". */
  note?: string
}

export type SceneNode = WallNode | ZoneNode | OpeningNode | ItemNode | AnnotationNode

export type LightingPreset = 'golden_hour' | 'midday' | 'evening' | 'soft_diffuse'

export interface Scene {
  id: string
  name: string
  walls: WallNode[]
  zones: ZoneNode[]
  openings: OpeningNode[]
  items: ItemNode[]
  /** Construction-intent markup (W7). Optional so older persisted scenes load unchanged. */
  annotations?: AnnotationNode[]
  lighting: LightingPreset
  /** Multiplier on the preset's sun + env intensity, 0..1. Undefined = full (1). */
  lightingIntensity?: number
  /** Hour of day 0..24 driving the sun's azimuth/elevation + warmth. Undefined = use the
   *  lighting preset's fixed sun. Set by set_time_of_day; read by the renderer. */
  timeOfDay?: number
}
