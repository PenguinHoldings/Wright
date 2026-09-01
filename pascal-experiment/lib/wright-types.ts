export type Vec2 = [number, number]

export interface BoundProduct {
  title: string
  price_egp: number | null
  url: string
  retailer: string
  image?: string | null
  unit?: string
}

export interface Material {
  name: string
  color: string
  texture?: string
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
  semantic?: string
}

export interface ZoneNode {
  id: string
  type: 'zone'
  name: string
  category: string
  polygon: Vec2[]
  floorMaterial: Material
  ceiling?: Material
}

export interface SlabNode {
  id: string
  type: 'slab'
  name: string
  polygon: Vec2[]
  holes?: Vec2[][]
  elevation: number
  thickness: number
  material: Material
  zoneId?: string
}

export interface CeilingNode {
  id: string
  type: 'ceiling'
  name: string
  polygon: Vec2[]
  holes?: Vec2[][]
  height?: number
  material: Material
  zoneId?: string
}

export interface OpeningNode {
  id: string
  type: 'door' | 'window'
  wallId: string
  width: number
  height: number
  position: number
  sill?: number
}

export interface ItemNode {
  id: string
  type: 'item'
  assetKey: string
  position: Vec2
  rotation: number
  elevation?: number
  dimensions: { width: number; depth: number; height: number }
  color?: string
  placedBy?: 'user' | 'wright_ai'
  /** A homeowner decision: automated and bulk edits must leave this exact placed item untouched. */
  retained?: boolean
  product?: BoundProduct
}

export type AnnotationKind =
  | 'remove_wall' | 'add_outlet' | 'add_switch' | 'light_point'
  | 'ac_unit' | 'drainage_point' | 'plumbing_point'

export interface AnnotationNode {
  id: string
  type: 'annotation'
  kind: AnnotationKind
  position: Vec2
  wallId?: string
  height?: number
  note?: string
}

export type LightingPreset = 'golden_hour' | 'midday' | 'evening' | 'soft_diffuse'

export interface WrightScene {
  id: string
  name: string
  walls: WallNode[]
  zones: ZoneNode[]
  slabs?: SlabNode[]
  ceilings?: CeilingNode[]
  openings: OpeningNode[]
  items: ItemNode[]
  annotations?: AnnotationNode[]
  lighting: LightingPreset
  lightingIntensity?: number
  timeOfDay?: number
}

export interface WrightAsset {
  key: string
  name: string
  category: string
  profile_tags?: string[]
  glb_url: string
  dimensions: { width: number; depth: number; height: number }
  description?: string
  transform?: { rotationY?: number; liftY?: number }
  price_egp?: number
  retailer?: string
  product_url?: string
  attribution?: string
}
