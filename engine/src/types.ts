import { z } from 'zod'
import { Household } from './taste/household'
import { Profile } from './taste/profile'

/** Plan coordinates in metres: x east, y north. */
export const Vec2 = z.tuple([z.number(), z.number()])
export type Vec2 = z.infer<typeof Vec2>

// ─── Grades ────────────────────────────────────────────────────────────────

/** The Egyptian finishing market's own tiers. No economy tier for this segment. */
export const GRADES = ['lux', 'super_lux', 'ultra_super_lux'] as const
export const Grade = z.enum(GRADES)
export type Grade = z.infer<typeof Grade>
export const GRADE_LABEL: Record<Grade, string> = {
  lux: 'Lux',
  super_lux: 'Super Lux',
  ultra_super_lux: 'Ultra Super Lux',
}

// ─── Rooms, surfaces, slots ────────────────────────────────────────────────

export const ROOM_TYPES = [
  'reception', 'living', 'kitchen', 'master', 'bedroom', 'bath', 'guest_wc',
  'entrance', 'corridor', 'utility',
] as const
export const RoomType = z.enum(ROOM_TYPES)
export type RoomType = z.infer<typeof RoomType>

/** Rooms with no furniture slots of their own. */
export const CIRCULATION: readonly RoomType[] = ['entrance', 'corridor', 'utility']
export const WET_ROOMS: readonly RoomType[] = ['bath', 'guest_wc']
export const BEDROOMS: readonly RoomType[] = ['master', 'bedroom']

/** Finish surfaces a look defines. Each maps to rooms in `surfaceRooms`. */
export const SURFACES = [
  'floor', 'bedroom_floor', 'walls', 'ceiling',
  'bath_walls', 'bath_floor', 'bath_fittings',
  'kitchen_fronts', 'kitchen_counter', 'kitchen_backsplash',
  'doors',
] as const
export const Surface = z.enum(SURFACES)
export type Surface = z.infer<typeof Surface>

export const SURFACE_LABEL: Record<Surface, string> = {
  floor: 'Floor',
  bedroom_floor: 'Bedroom floor',
  walls: 'Walls',
  ceiling: 'Ceiling',
  bath_walls: 'Bathroom walls',
  bath_floor: 'Bathroom floor',
  bath_fittings: 'Bathroom fittings',
  kitchen_fronts: 'Kitchen fronts',
  kitchen_counter: 'Counter',
  kitchen_backsplash: 'Backsplash',
  doors: 'Doors',
}

/** Furniture slots per room type (docs/archive/LOOKS.md cross-look rules). */
export const ROOM_SLOTS = {
  reception: ['sofa', 'lounge_chair', 'coffee_table', 'side_table', 'rug', 'dining_table', 'dining_chair', 'sideboard', 'pendant', 'wall_art'],
  living: ['sofa', 'armchair', 'rug', 'media_unit', 'coffee_table', 'floor_lamp'],
  master: ['bed', 'nightstand', 'wardrobe', 'rug', 'dresser', 'pendant'],
  bedroom: ['bed', 'desk', 'wardrobe', 'rug'],
  bath: ['vanity', 'bath_mirror'],
  guest_wc: ['vanity', 'bath_mirror'],
  kitchen: [],
  entrance: ['console'],
  corridor: [],
  utility: [],
} as const satisfies Record<RoomType, readonly string[]>

/** Extra slots a concept's programme (taste/concept.ts) or the designer agent may add to a room. */
export const PROGRAM_SLOTS: Partial<Record<RoomType, readonly (typeof SLOTS)[number][]>> = {
  reception: ['armchair', 'floor_lamp', 'console'],
  living: ['sideboard', 'floor_lamp', 'side_table', 'wall_art', 'lounge_chair'],
  master: ['armchair', 'floor_lamp', 'desk', 'wall_art', 'console'],
  bedroom: ['armchair', 'nightstand', 'floor_lamp', 'wall_art', 'dresser'],
  entrance: ['wall_art'],
}

export const SLOTS = [
  'sofa', 'lounge_chair', 'armchair', 'coffee_table', 'side_table', 'rug', 'dining_table',
  'dining_chair', 'sideboard', 'pendant', 'wall_art', 'media_unit', 'floor_lamp', 'bed',
  'nightstand', 'wardrobe', 'dresser', 'desk', 'vanity', 'bath_mirror', 'console',
] as const
export const Slot = z.enum(SLOTS)
export type Slot = z.infer<typeof Slot>

/**
 * Slots whose products are sold in sizes or modules (bed widths, rug sizes, wardrobe modules,
 * vanity widths). They are sized to the placement envelope at compile time, with the price
 * scaled to the size actually ordered.
 */
export const SIZED_SLOTS: readonly Slot[] = ['bed', 'rug', 'wardrobe', 'vanity']

/** Pieces that legitimately overlap in plan (chairs tuck under tables, rugs lie under). */
export const TUCKS: readonly [Slot, Slot][] = [['dining_chair', 'dining_table']]

export const SLOT_LABEL: Record<Slot, string> = {
  sofa: 'Sofa', lounge_chair: 'Lounge chair', armchair: 'Armchair', coffee_table: 'Coffee table',
  side_table: 'Side table', rug: 'Rug', dining_table: 'Dining table', dining_chair: 'Dining chair',
  sideboard: 'Sideboard', pendant: 'Pendant', wall_art: 'Mirror or art', media_unit: 'Media unit',
  floor_lamp: 'Floor lamp', bed: 'Bed', nightstand: 'Nightstand', wardrobe: 'Wardrobe',
  dresser: 'Dresser', desk: 'Desk', vanity: 'Vanity', bath_mirror: 'Mirror', console: 'Console',
}

// ─── Catalog ───────────────────────────────────────────────────────────────

export const Dims = z.object({ w: z.number().positive(), d: z.number().positive(), h: z.number().positive() })
export type Dims = z.infer<typeof Dims>

/** A procedural stand-in model: a Pascal procedural recipe id + parameters + slot colours. */
export const ModelSpec = z.object({
  recipe: z.string(),
  params: z.record(z.string(), z.number()),
  colors: z.record(z.string(), z.string().regex(/^#[0-9a-fA-F]{6}$/)),
})
export type ModelSpec = z.infer<typeof ModelSpec>

/** How a finish looks in the viewport. `texture` is a texture-set id in app/public/textures. */
export const MaterialSpec = z.object({
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  texture: z.string().optional(),
  roughness: z.number().min(0).max(1),
  metalness: z.number().min(0).max(1).default(0),
  /** Real-world repeat of the texture in metres. */
  tile: z.number().positive().optional(),
})
export type MaterialSpec = z.infer<typeof MaterialSpec>

export const Unit = z.enum(['piece', 'm2', 'lm', 'set', 'door'])
export type Unit = z.infer<typeof Unit>

/** A real 3D model of the product (today: IKEA's own model, served via /api/models). */
/** A real 3D model: IKEA's own product model, or a CC0 library scan (engine/src/library.ts). */
export const AssetRef = z.union([
  z.object({ kind: z.literal('ikea'), id: z.string().regex(/^\d{8}$/) }),
  z.object({ kind: z.literal('library'), id: z.string().regex(/^[A-Za-z0-9_]{2,64}$/) }),
])
export type AssetRef = z.infer<typeof AssetRef>

export const CatalogEntry = z.object({
  id: z.string().regex(/^[a-z0-9_.-]+$/),
  kind: z.enum(['furniture', 'finish']),
  /** A Slot for furniture, a Surface for finishes. */
  category: z.string(),
  name: z.string(),
  description: z.string(),
  brand: z.string().nullable(),
  retailer: z.string().nullable(),
  url: z.string().nullable(),
  image: z.string().nullable(),
  price_egp: z.number().nonnegative(),
  unit: Unit,
  grade: Grade,
  /** True when no real SKU backs this option yet — the price is an estimate. */
  unbound: z.boolean(),
  /** Where the price came from; `checked` is the day it was read (YYYY-MM-DD). */
  source: z.object({ retailer: z.string(), sku: z.string(), checked: z.string().optional() }).nullable(),
  dims: Dims.nullable(),
  model: ModelSpec.nullable(),
  /** When set, the viewer shows this model; `model` (a recipe) is the fallback. */
  asset: AssetRef.nullable().default(null),
  material: MaterialSpec.nullable(),
  /**
   * The sizes it is sold in, smallest first (a rug in four): each with its own price. A placed piece
   * is priced by the largest size that fits its place, never by the smallest sample.
   */
  sizes: z.array(z.object({ label: z.string(), w: z.number().positive(), d: z.number().positive(), price: z.number().positive() })).optional(),
})
export type CatalogEntry = z.infer<typeof CatalogEntry>

// ─── Looks ─────────────────────────────────────────────────────────────────

export const PaletteColor = z.object({ role: z.string(), name: z.string(), hex: z.string().regex(/^#[0-9a-fA-F]{6}$/) })

const ByGrade = z.object({ lux: z.array(z.string()).min(1), super_lux: z.array(z.string()).min(1), ultra_super_lux: z.array(z.string()).min(1) })
export type ByGrade = z.infer<typeof ByGrade>

export const Look = z.object({
  id: z.string(),
  name: z.string(),
  subtitle: z.string(),
  story: z.string(),
  audience: z.string(),
  palette: z.array(PaletteColor).min(4),
  finishes: z.record(Surface, ByGrade),
  furniture: z.record(Slot, ByGrade),
  rules: z.array(z.string()),
  references: z.array(z.string()),
  render_style: z.string(),
})
export type Look = z.infer<typeof Look>

// ─── Plans ─────────────────────────────────────────────────────────────────

export const Room = z.object({
  id: z.string(),
  name: z.string(),
  type: RoomType,
  /** Axis-aligned rectangle: SW corner + size. */
  x: z.number(), y: z.number(), w: z.number().positive(), h: z.number().positive(),
})
export type Room = z.infer<typeof Room>

export const Opening = z.object({
  id: z.string(),
  type: z.enum(['door', 'window']),
  /** A point on the wall line where the opening is centred. */
  at: Vec2,
  width: z.number().positive(),
  height: z.number().positive(),
  sill: z.number().nonnegative().default(0),
})
export type Opening = z.infer<typeof Opening>

export const SlotPlacement = z.object({
  slot: Slot,
  /** Centre of the footprint in plan metres. */
  at: Vec2,
  /** Heading in degrees, 0 = the item's front faces north (+y). */
  rot: z.number(),
  /** The largest footprint this placement accepts (w along the item's width axis). */
  envelope: z.object({ w: z.number().positive(), d: z.number().positive() }),
  /** Height above floor for wall/ceiling-mounted items. */
  elevation: z.number().default(0),
  /** This piece's own product (an arrangement by the designer agent); else the room's pick for the slot. */
  entry: z.string().optional(),
  /** The designer's name for the piece in an arrangement ("chair_l"), so review pins survive a save. */
  id: z.string().max(40).optional(),
})
export type SlotPlacement = z.infer<typeof SlotPlacement>

export const CameraPreset = z.object({
  id: z.string(),
  label: z.string(),
  /** Plan position + eye height. */
  eye: z.tuple([z.number(), z.number(), z.number()]),
  target: z.tuple([z.number(), z.number(), z.number()]),
  fov: z.number().default(55),
})
export type CameraPreset = z.infer<typeof CameraPreset>

/** Built-in joinery the look finishes (kitchen runs). Width runs along the item's x axis. */
export const Fixture = z.object({
  kind: z.enum(['kitchen_base', 'kitchen_upper']),
  at: Vec2,
  rot: z.number(),
  w: z.number().positive(),
  d: z.number().positive(),
  h: z.number().positive(),
  elevation: z.number().default(0),
})
export type Fixture = z.infer<typeof Fixture>

export const LayoutVariant = z.object({
  id: z.string(),
  name: z.string(),
  placements: z.array(SlotPlacement),
  fixtures: z.array(Fixture).default([]),
  cameras: z.array(CameraPreset).min(1),
})
export type LayoutVariant = z.infer<typeof LayoutVariant>

export const Plan = z.object({
  id: z.string(),
  name: z.string(),
  summary: z.string(),
  bedrooms: z.number().int(),
  wallHeight: z.number().positive(),
  rooms: z.array(Room).min(1),
  openings: z.array(Opening),
  /** Layout variants per room id. The first is the default. */
  layouts: z.record(z.string(), z.array(LayoutVariant).min(1)),
})
export type Plan = z.infer<typeof Plan>

/**
 * A plan someone drew (docs/archive/REWORK.md §4): rooms and openings only. `layout/draft.planFromDraft`
 * expands it into a full Plan with auto-furnished layouts.
 */
export const PlanDraft = z.object({
  name: z.string().min(1).max(60).default('My apartment'),
  wallHeight: z.number().min(2.4).max(4).default(2.9),
  rooms: z.array(Room).min(1).max(30),
  openings: z.array(Opening).max(80).default([]),
})
export type PlanDraft = z.infer<typeof PlanDraft>

// ─── Design (the only thing users and the agent edit) ─────────────────────

export const RoomChoice = z.object({
  layout: z.string().optional(),
  /** Per-room grade override. */
  grade: Grade.optional(),
  /** Surface → catalog id overrides for this room. */
  finishes: z.partialRecord(Surface, z.string()).default({}),
  /** Slot → catalog id overrides for this room. */
  furniture: z.partialRecord(Slot, z.string()).default({}),
  /**
   * The room arranged piece by piece by the designer agent (engine/src/agent): every placement
   * with its own product or custom piece. Replaces the room's layout; kitchens keep their runs.
   */
  arrangement: z.object({
    placements: z.array(SlotPlacement).max(40),
    note: z.string().max(600).optional(),
    /** Styling the designer placed (a tall olive tree by the window, a bowl on the table); replaces the automatic plants. */
    styling: z.array(z.object({ kind: z.enum(['floor_plant', 'table_plant', 'vase', 'bowl', 'books', 'table_lamp', 'throw', 'flowers']), at: Vec2, rot: z.number().default(0), elevation: z.number().default(0), height: z.number().positive().max(2.4).optional() })).max(20).optional(),
    /** The walls' paint colour, over the wall finish (sage over a moulding scheme). */
    paint: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
    /** Soft goods the designer chose: the sofa's cushions left to right, the curtains' fabric. */
    soft: z.object({ cushions: z.array(z.string().regex(/^#[0-9a-fA-F]{6}$/)).min(1).max(6).optional(), curtain: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional() }).optional(),
    /**
     * The designer's spec for the room (engine/src/agent/spec.ts DesignSpec): the choices the
     * placements were solved from — so a swap re-solves the room with the new piece, never jams it in.
     */
    spec: z.record(z.string(), z.unknown()).optional(),
  }).optional(),
})
export type RoomChoice = z.infer<typeof RoomChoice>

/**
 * A piece made to measure by a Cairo workshop (the designer agent's `custom` tool): a slot, a size
 * and colours. Shown with the slot's parametric model, priced as an estimate from the catalog.
 */
export const CustomPiece = z.object({
  id: z.string().regex(/^custom\.[a-z0-9-]{1,40}$/),
  slot: Slot,
  name: z.string().max(60),
  grade: Grade,
  dims: Dims,
  /** Recipe colour slot → hex (upholstery, legs, top, body, fronts…). */
  colors: z.record(z.string(), z.string().regex(/^#[0-9a-fA-F]{6}$/)),
  /** Softer, rounder corners (a curved sofa, a pebble table). */
  curved: z.boolean().default(false),
  material: z.string().max(80).default(''),
  /** The client already owns it (Teta's sideboard): drawn to its size, costs nothing, exempt from the palette. */
  owned: z.boolean().default(false),
})
export type CustomPiece = z.infer<typeof CustomPiece>

export const Design = z.object({
  version: z.literal(1),
  plan: z.string(),
  look: z.string(),
  grade: Grade,
  budget_egp: z.number().positive().nullable().default(null),
  /** Whole-home surface overrides (apply to every room using that surface). */
  finishes: z.partialRecord(Surface, z.string()).default({}),
  rooms: z.record(z.string(), RoomChoice).default({}),
  /**
   * A taste profile (docs/archive/taste-design.md). When set, every slot and surface defaults to the
   * style compiler's pick from the whole pool instead of the look's first option, and any pool
   * option that fits may be chosen; `look` is then the nearest look (name, render style).
   */
  taste: Profile.optional(),
  /** Two people's tastes and how they were resolved (blend / by room / tie-break). */
  household: Household.optional(),
  /** A drawn plan (then `plan` is its generated `custom-…` id). */
  customPlan: PlanDraft.optional(),
  /** Made-to-measure pieces the designer agent specified (referenced by placements' `entry`). */
  custom: z.array(CustomPiece).max(40).optional(),
  /**
   * Designed room by room by the designer (engine/src/agent/designer.ts): a living room or bedroom
   * the designer hasn't done yet stands empty, as the unit was bought — never furnished by the look.
   */
  designer: z.boolean().optional(),
})
export type Design = z.infer<typeof Design>

/** The room types the designer furnishes; kitchens, bathrooms and the rest stay as built for now. */
export const DESIGNED_ROOMS: readonly RoomType[] = ['reception', 'living', 'master', 'bedroom']
