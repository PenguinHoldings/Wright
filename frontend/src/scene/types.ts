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

export interface ItemNode {
  id: string
  type: 'item'
  assetKey: string
  /** floor-plan position [x, y] in metres */
  position: Vec2
  /** rotation about the up axis, degrees (0 = facing north / +Y) */
  rotation: number
  dimensions: { width: number; depth: number; height: number }
  color?: string
  placedBy?: 'user' | 'wright_ai'
}

export type SceneNode = WallNode | ZoneNode | OpeningNode | ItemNode

export type LightingPreset = 'golden_hour' | 'midday' | 'evening' | 'soft_diffuse'

export interface Scene {
  id: string
  name: string
  walls: WallNode[]
  zones: ZoneNode[]
  openings: OpeningNode[]
  items: ItemNode[]
  lighting: LightingPreset
  /** Multiplier on the preset's sun + env intensity, 0..1. Undefined = full (1). */
  lightingIntensity?: number
  /** Hour of day 0..24 driving the sun's azimuth/elevation + warmth. Undefined = use the
   *  lighting preset's fixed sun. Set by set_time_of_day; read by the renderer. */
  timeOfDay?: number
}
