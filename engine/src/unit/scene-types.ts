/**
 * The room's 3D, drawn from the plan the page priced (docs/goal-unit-3d.md §2). Pure and free of
 * the catalogue, so the browser can apply a swap at once: the server sends the room's scene and one
 * look per option of every decision; `applyChoices` puts the chosen ones on.
 */
import type { MaterialSpec, Vec2 } from '../types'
import type { SceneDecor } from '../decor'
import type { SceneItem, SceneLight, SceneModel } from '../scene'
import type { Choices } from './book-types'

export type CeilingStyle = 'slab' | 'flat' | 'cove' | 'stepped'
export type SpotStyle = 'down' | 'frame1' | 'frame2'

/** What one option of one decision does to the room's 3D. */
export type OptionLook =
  | { kind: 'items'; slot: string; items: SceneItem[]; decor: SceneDecor[] }
  | { kind: 'floor'; material: MaterialSpec; tile: { w: number; h: number } }
  | { kind: 'paint'; roughness: number }
  | { kind: 'colour'; color: string }
  | { kind: 'feature'; on: boolean }
  | { kind: 'accent'; color: string }
  | { kind: 'ceiling'; style: CeilingStyle }
  | { kind: 'spots'; style: SpotStyle; at: Vec2[] }
  | { kind: 'ac'; units: { at: Vec2; rot: number; w: number }[] }
  | { kind: 'curtains'; color: string; sheer: boolean }
  | { kind: 'door'; color: string }
  | { kind: 'plants'; at: Vec2[] }
  /** Drawn by another decision (skirting follows the floor), or not drawn (switches, labour). */
  | { kind: 'none' }

/** A face of a wall: the wall and its side (scene.ts SceneWall left / right). */
export interface WallFace { wallId: string; side: 'left' | 'right' }

/** Unit-page extras the light viewer draws on top of the shell (all in plan metres, y north). */
export interface UnitDress {
  roomId: string
  ceiling: CeilingStyle
  ceilingHeight: number
  /** The room's outline (x, y, w, h), for the ceiling and the spots. */
  box: { x: number; y: number; w: number; h: number }
  spots: { at: Vec2; style: SpotStyle }[]
  ac: { at: Vec2; rot: number; w: number }[]
  /** The leaf in the bedroom's door opening, closed, in the door's colour. */
  door: { at: Vec2; rot: number; w: number; h: number; color: string } | null
  /** Skirting runs along the wall faces, cut at doors, in the floor's tile. */
  skirting: { a: Vec2; b: Vec2 }[]
  floor: { material: MaterialSpec; tile: { w: number; h: number } }
}

export interface RoomScene {
  roomId: string
  /** The apartment's shell with the other rooms dressed as chosen; this room bare, its things in `looks`. */
  base: SceneModel
  /** Decision key → the look of each of its options, in the book's option order. */
  looks: Record<string, OptionLook[]>
  /** Decision key → the book's default option. */
  defaults: Record<string, number>
  /** This room's wall faces (paint), and the long wall that takes the feature paint. */
  faces: WallFace[]
  feature: WallFace[]
  /** Fixed geometry the looks colour. */
  curtains: SceneDecor[]
  door: { at: Vec2; rot: number; w: number; h: number } | null
  skirting: { a: Vec2; b: Vec2 }[]
  box: { x: number; y: number; w: number; h: number }
}

/** The room's scene with the chosen options on: what the light viewer draws. */
export function applyChoices(rs: RoomScene, choices: Choices = {}): SceneModel {
  const look = <K extends OptionLook['kind']>(kind: K): Extract<OptionLook, { kind: K }>[] =>
    Object.entries(rs.looks).map(([key, ls]) => ls[choices[key] ?? rs.defaults[key] ?? 0] ?? ls[rs.defaults[key] ?? 0])
      .filter((l): l is Extract<OptionLook, { kind: K }> => !!l && l.kind === kind)
  const one = <K extends OptionLook['kind']>(kind: K) => look(kind)[0]

  const floor = one('floor')
  const colour = one('colour')?.color
  const roughness = one('paint')?.roughness
  const feature = one('feature')?.on ? one('accent')?.color ?? null : null
  const featureKey = new Set(rs.feature.map((f) => `${f.wallId}|${f.side}`))
  const faceKey = new Set(rs.faces.map((f) => `${f.wallId}|${f.side}`))
  const paint = (ref: SceneModel['walls'][number]['left'], key: string) => {
    if (!ref || !faceKey.has(key)) return ref
    const color = feature && featureKey.has(key) ? feature : colour ?? ref.material.color
    return { ...ref, material: { ...ref.material, color, ...(roughness !== undefined ? { roughness } : {}) } }
  }
  const walls = rs.base.walls.map((w) => ({ ...w, left: paint(w.left, `${w.id}|left`), right: paint(w.right, `${w.id}|right`) }))

  const ceiling = one('ceiling')?.style ?? 'slab'
  const ceilingHeight = ceiling === 'slab' ? rs.base.wallHeight : rs.base.wallHeight - 0.1
  const zones = rs.base.zones.map((z) => (z.roomId !== rs.roomId ? z : {
    ...z, ceilingHeight, ...(floor ? { floor: { ...z.floor, material: floor.material } } : {}),
  }))

  const items = look('items').flatMap((l) => l.items)
  const curtains = one('curtains')
  const plants = one('plants')?.at ?? []
  const decor: SceneDecor[] = [
    ...look('items').flatMap((l) => l.decor),
    ...(curtains ? rs.curtains.map((c) => ({ ...c, model: { ...c.model, colors: { ...c.model.colors, fabric: curtains.color } }, ...(curtains.sheer ? { sheer: true } : {}) })) : []),
    ...plants.map((at, i): SceneDecor => ({
      id: `${rs.roomId}.plant.${i + 1}`, roomId: rs.roomId, kind: 'plant', at, rot: (i * 70) % 360, elevation: 0,
      model: { recipe: 'plant', params: { width: 0.6, depth: 0.6, height: 1.5 + (i % 2) * 0.2 }, colors: { pot: '#b9b2a6', leaves: '#56663f' } },
    })),
  ]
  const spots = one('spots')
  const lightAt = ceiling === 'slab' ? rs.base.wallHeight - 0.05 : ceilingHeight - 0.05
  const lights: SceneLight[] = (spots?.at ?? []).map((at) => ({ roomId: rs.roomId, at, height: lightAt, kind: 'ceiling' }))
  const door = one('door')
  const unit: UnitDress = {
    roomId: rs.roomId, ceiling, ceilingHeight, box: rs.box,
    spots: (spots?.at ?? []).map((at) => ({ at, style: spots!.style })),
    ac: one('ac')?.units ?? [],
    door: rs.door && door ? { ...rs.door, color: door.color } : null,
    skirting: rs.skirting,
    floor: floor ? { material: floor.material, tile: floor.tile } : { material: zones.find((z) => z.roomId === rs.roomId)!.floor.material, tile: { w: 0.6, h: 0.6 } },
  }
  return { ...rs.base, walls, zones, items, decor, lights, unit }
}

/** The footprints the 2D plan draws for the chosen options: the same placements and sizes as the 3D. */
export function chosenFootprints(rs: RoomScene, choices: Choices = {}): { slot: string; at: Vec2; rot: number; w: number; d: number }[] {
  return applyChoices(rs, choices).items.map((i) => ({ slot: i.slot, at: i.at, rot: i.rot, w: i.dims.w, d: i.dims.d }))
}
