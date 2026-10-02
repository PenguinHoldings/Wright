/**
 * Engine SceneModel → Pascal scene graph.
 *
 * Plan space is x east / y north (metres). Pascal world is x east / z south, so plan (x, y)
 * maps to Pascal (x, -y). Item headings: 0 = front faces north; Pascal rotationY = 180° − heading.
 */
import {
  BuildingNode,
  CeilingNode,
  DoorNode,
  ItemNode,
  LevelNode,
  SiteNode,
  SlabNode,
  WallNode,
  WindowNode,
  ZoneNode,
  type AnyNode,
  type AnyNodeId,
  type SceneGraph,
} from '@pascal-app/core'
import { ProceduralItemNode } from '@pascal-app/core/procedural-items'
import { libraryModel, RECIPES, entry, type SceneDecor, type SceneFixture, type SceneItem, type SceneModel } from '@wright/engine'
import { itemNodeId, safeId as safe } from './ids'
import { dropCeilingNodes } from './ceiling'
import { kitchenNodes } from './kitchen'
import { doorProps, windowProps } from './openings'
import { materialBundle, type MaterialBundle } from './materials'

export const toPascal = ([x, y]: [number, number]): [number, number] => [x, -y]
export const headingToRotationY = (heading: number) => ((180 - heading) * Math.PI) / 180

/** What a Pascal node id stands for in Wright terms — the tap-to-choose lookup. */
export type NodeTarget =
  | { kind: 'item'; itemId: string; roomId: string; slot: string }
  | { kind: 'fixture'; roomId: string; surface: 'kitchen_fronts' | 'kitchen_counter' | 'kitchen_backsplash' }
  | { kind: 'floor'; roomId: string }
  | { kind: 'ceiling'; roomId: string }
  | { kind: 'wall'; wallId: string; front: string | null; back: string | null }
  | { kind: 'door' }

export interface PascalScene {
  graph: SceneGraph
  targets: Map<string, NodeTarget>
  /** Room id → node ids that belong to it (for isolation / focus). */
  roomNodes: Map<string, string[]>
  itemNodeIds: Map<string, string>
  library: MaterialBundle['library']
  levelId: string
}

/** Visual-only wall trims per look (skirting everywhere; crown mouldings for Neo-Classic). */
const TRIMS: Record<string, { skirting?: Record<string, unknown>; crown?: Record<string, unknown> }> = {
  'neo-classic': {
    skirting: { enabled: true, sides: 'both', height: 0.14, proud: 0.018, profile: 'base-colonial' },
    crown: { enabled: true, sides: 'both', height: 0.16, proud: 0.06, profile: 'crown-ogee' },
  },
  'quiet-luxury': { skirting: { enabled: true, sides: 'both', height: 0.08, proud: 0.01, profile: 'flat' } },
  'sand-linen': { skirting: { enabled: true, sides: 'both', height: 0.09, proud: 0.012, profile: 'base-modern' } },
  boho: { skirting: { enabled: true, sides: 'both', height: 0.1, proud: 0.012, profile: 'bullnose' } },
}


function meta(extra: Record<string, unknown>) {
  return JSON.parse(JSON.stringify({ wright: extra })) as Record<string, unknown>
}

export interface PascalOptions {
  /** Dollhouse: walls cut to 1.9 m; door leaves, windows and pendants hidden. */
  overview?: boolean
}

export const OVERVIEW_WALL_HEIGHT = 1.9

/** Two wall finishes that would look different side by side. */
const differs = (a: { color: string; texture?: string | null }, b: { color: string; texture?: string | null }) => a.color.toLowerCase() !== b.color.toLowerCase() || (a.texture ?? '') !== (b.texture ?? '')

export function modelToPascal(model: SceneModel, options: PascalOptions = {}): PascalScene {
  const cut = !!options.overview
  const mats = materialBundle()
  const nodes: Record<string, AnyNode> = {}
  const targets = new Map<string, NodeTarget>()
  const roomNodes = new Map<string, string[]>()
  const itemNodeIds = new Map<string, string>()
  const levelId = `level_${safe(model.planId)}`
  const buildingId = `building_${safe(model.planId)}`
  const siteId = `site_${safe(model.planId)}`
  const children: string[] = []
  const inRoom = (roomId: string, id: string) => roomNodes.set(roomId, [...(roomNodes.get(roomId) ?? []), id])
  const trims = TRIMS[model.lookId] ?? {}

  const wallIds = new Map<string, string>()
  for (const w of model.walls) {
    const id = `wall_${safe(model.planId)}-${w.id}`
    wallIds.set(w.id, id)
    // Plan y is flipped into Pascal's z, so Pascal's "front" face looks into the room on the plan's
    // RIGHT of start→end and its "back" face into the room on the left (checked in the viewer with
    // a sage room beside a cream corridor).
    const front = w.right?.material
    const back = w.left?.material
    const facade = { color: '#e6e1d8', roughness: 0.9, metalness: 0 }
    // Two rooms finished differently (sage salon, cream corridor): the back face takes the second
    // slot, so each room sees its own walls. A face with no room is the facade.
    const split = !!(front && back && differs(front, back))
    const openingChildren = model.openings.filter((o) => o.wallId === w.id).map((o) => `${o.type}_${safe(model.planId)}-${safe(o.id)}`)
    nodes[id] = WallNode.parse({
      id, name: w.id, parentId: levelId, children: openingChildren,
      start: toPascal(w.start), end: toPascal(w.end),
      height: cut ? OVERVIEW_WALL_HEIGHT : w.height, thickness: w.thickness,
      frontSide: front ? 'interior' : 'exterior',
      backSide: back && !split ? 'interior' : 'exterior',
      slots: {
        interior: mats.refFor(front ?? back ?? { color: '#efeae2', roughness: 0.9, metalness: 0 }),
        exterior: mats.refFor(split ? back! : facade),
      },
      ...(w.exterior ? {} : trims),
      metadata: meta({ wallId: w.id, rooms: w.rooms }),
    }) as AnyNode
    targets.set(id, { kind: 'wall', wallId: w.id, front: w.left?.roomId ?? null, back: w.right?.roomId ?? null })
    children.push(id)
    for (const r of w.rooms) inRoom(r, id)
  }

  for (const o of model.openings) {
    const wallId = wallIds.get(o.wallId)
    if (!wallId) continue
    const wall = model.walls.find((w) => w.id === o.wallId)!
    const id = `${o.type}_${safe(model.planId)}-${safe(o.id)}`
    const y = o.type === 'window' ? o.sill + o.height / 2 : o.height / 2
    // Offsets run from wall start; Pascal measures along the same direction (start → end).
    const common = {
      id, name: o.id, parentId: wallId, wallId,
      position: [o.offset, y, 0], rotation: [0, 0, 0], width: o.width, height: o.height,
      visible: !cut,
      metadata: meta({ openingId: o.id }),
    }
    nodes[id] = (o.type === 'door'
      ? DoorNode.parse({ ...common, ...doorProps(model.lookId, o.finish, mats) })
      : WindowNode.parse({ ...common, ...windowProps(model.lookId, mats) })) as AnyNode
    targets.set(id, { kind: 'door' })
    for (const r of wall.rooms) inRoom(r, id)
  }

  for (const z of model.zones) {
    const zoneId = `zone_${safe(model.planId)}-${safe(z.roomId)}`
    const slabId = `slab_${safe(model.planId)}-${safe(z.roomId)}`
    const ceilingId = `ceiling_${safe(model.planId)}-${safe(z.roomId)}`
    const polygon = z.polygon.map(toPascal)
    nodes[zoneId] = ZoneNode.parse({
      id: zoneId, name: z.name, parentId: levelId, polygon, color: '#9aa393', spaceRole: 'room',
      ceilingHeight: z.ceilingHeight, metadata: meta({ roomId: z.roomId }),
    }) as AnyNode
    nodes[slabId] = SlabNode.parse({
      id: slabId, name: `${z.name} floor`, parentId: levelId, polygon, holes: [],
      elevation: 0.02, thickness: 0.02, slots: { surface: mats.refFor(z.floor.material) },
      metadata: meta({ roomId: z.roomId, surface: 'floor' }),
    }) as AnyNode
    nodes[ceilingId] = CeilingNode.parse({
      id: ceilingId, name: `${z.name} ceiling`, parentId: levelId, polygon, holes: [],
      height: z.ceilingHeight, slots: { surface: mats.refFor(z.ceiling.material) },
      metadata: meta({ roomId: z.roomId, surface: 'ceiling' }),
    }) as AnyNode
    targets.set(slabId, { kind: 'floor', roomId: z.roomId })
    targets.set(ceilingId, { kind: 'ceiling', roomId: z.roomId })
    children.push(zoneId, slabId, ceilingId)
    for (const id of [zoneId, slabId, ceilingId]) inRoom(z.roomId, id)
    const drop = dropCeilingNodes(z, model.planId, levelId, mats, !cut)
    if (drop) {
      Object.assign(nodes, drop.nodes)
      for (const id of drop.ids) {
        targets.set(id, { kind: 'ceiling', roomId: z.roomId })
        children.push(id)
        inRoom(z.roomId, id)
      }
    }
  }

  for (const item of model.items) {
    const id = itemNodeId(model.planId, item)
    const node = item.asset ? assetItemNode(id, levelId, item) : itemNode(id, levelId, item, mats)
    nodes[id] = { ...node, visible: !(cut && item.slot === 'pendant') } as AnyNode
    targets.set(id, { kind: 'item', itemId: item.id, roomId: item.roomId, slot: item.slot })
    itemNodeIds.set(item.id, id)
    children.push(id)
    inRoom(item.roomId, id)
  }

  // Styling: shown in rooms, never a tap target. Curtains would poke above the dollhouse's cut walls.
  for (const d of model.decor ?? []) {
    const id = `${d.asset ? 'item' : 'procedural-item'}_${safe(model.planId)}-decor-${safe(d.id)}`
    const node = d.asset ? decorAssetNode(id, levelId, d) : decorNode(id, levelId, d, mats)
    // The view out (roomId 'outside') is for room views only; the dollhouse stays clean.
    nodes[id] = { ...node, visible: !(cut && (d.kind === 'curtain' || d.roomId === 'outside')) } as AnyNode
    children.push(id)
    inRoom(d.roomId, id)
  }

  // Base and wall units are Pascal's native cabinets; the backsplash stays a panel.
  const kitchen = kitchenNodes(model, levelId, mats)
  Object.assign(nodes, kitchen.nodes)
  for (const run of kitchen.runs) {
    for (const id of run.ids) targets.set(id, { kind: 'fixture', roomId: run.roomId, surface: 'kitchen_fronts' })
    children.push(run.ids[0]!, ...run.ids.slice(1).filter((id) => id.startsWith('cabinet_')))
    for (const id of run.ids) inRoom(run.roomId, id)
  }
  for (const f of model.fixtures.filter((x) => x.kind === 'backsplash')) {
    const id = `procedural-item_${safe(model.planId)}-${safe(f.id)}`
    nodes[id] = fixtureNode(id, levelId, f, mats) as AnyNode
    targets.set(id, { kind: 'fixture', roomId: f.roomId, surface: 'kitchen_backsplash' })
    children.push(id)
    inRoom(f.roomId, id)
  }

  const xs = model.zones.flatMap((z) => z.polygon.map((p) => p[0]))
  const ys = model.zones.flatMap((z) => z.polygon.map((p) => p[1]))
  const [minX, maxX, minY, maxY] = [Math.min(...xs) - 3, Math.max(...xs) + 3, Math.min(...ys) - 3, Math.max(...ys) + 3]

  nodes[levelId] = LevelNode.parse({ id: levelId, name: 'Apartment', parentId: buildingId, level: 0, height: model.wallHeight, children }) as AnyNode
  nodes[buildingId] = BuildingNode.parse({ id: buildingId, name: 'Apartment', parentId: siteId, children: [levelId] }) as AnyNode
  nodes[siteId] = SiteNode.parse({
    id: siteId, name: 'Site', parentId: null, children: [buildingId],
    polygon: { type: 'polygon', points: [[minX, -minY], [maxX, -minY], [maxX, -maxY], [minX, -maxY]] },
  }) as AnyNode

  return {
    graph: {
      nodes: nodes as Record<AnyNodeId, AnyNode>,
      rootNodeIds: [siteId as AnyNodeId],
      collections: {},
      materials: mats.sceneMaterials,
      installedPlugins: [],
    },
    targets,
    roomNodes,
    itemNodeIds,
    library: mats.library,
    levelId,
  }
}

export function itemNode(id: string, levelId: string, item: SceneItem, mats: MaterialBundle) {
  const recipe = RECIPES[item.model.recipe as keyof typeof RECIPES]
  const slots: Record<string, string> = {}
  const mirror = item.slot === 'bath_mirror' || /mirror/i.test(item.name)
  for (const [slot, hex] of Object.entries(item.model.colors)) {
    const def = recipe.slots.find((s) => s.id === slot)
    slots[slot] = def ? mats.slotRef(def, hex, { mirror, material: item.material }) : hex
  }
  // Artwork, not a blank canvas: a print chosen by the piece's look.
  if (item.model.recipe === 'wall_panel' && !mirror) {
    const { width = 1.2, height = 0.9, frame = 0.03 } = item.model.params
    // A made-to-measure piece has no look of its own: the print its words ask for — an oil
    // landscape for a classic salon, a woven piece for boho — else a tonal abstract for any palette.
    const look = item.catalogId.split('.')[0] ?? ''
    const words = item.material.toLowerCase()
    const print = look !== 'custom' ? look : /landscape|oil|painting|seascape|classical|nile|oasis/.test(words) ? 'neo-classic' : /textile|woven|kilim|tribal/.test(words) ? 'boho' : 'tonal'
    const art = mats.artRef(print, width - 2 * frame, height - 2 * frame)
    if (art) slots.panel = art
  }
  return ProceduralItemNode.parse({
    id, name: item.name, parentId: levelId, recipe,
    parameters: item.model.params,
    slots,
    position: [item.at[0], item.elevation, -item.at[1]],
    rotation: [0, headingToRotationY(item.rot), 0],
    metadata: meta({ itemId: item.id, catalogId: item.catalogId, roomId: item.roomId, slot: item.slot }),
  })
}

export function decorNode(id: string, levelId: string, d: SceneDecor, mats?: MaterialBundle) {
  const recipe = RECIPES[d.kind]
  const slots: Record<string, string> = {}
  for (const [slot, hex] of Object.entries(d.model.colors)) {
    const def = recipe.slots.find((s) => s.id === slot)
    slots[slot] = def && mats ? mats.slotRef(def, hex) : hex
  }
  if (d.kind === 'backplate' && mats) {
    const { plate = 0, width = 30, height = 20 } = d.model.params
    slots.view = mats.backplateRef(plate, width, height)
  }
  return ProceduralItemNode.parse({
    id, name: d.kind, parentId: levelId, recipe,
    parameters: d.model.params,
    slots,
    position: [d.at[0], d.elevation, -d.at[1]],
    rotation: [0, headingToRotationY(d.rot), 0],
    metadata: meta({ decorId: d.id, roomId: d.roomId }),
  })
}

/**
 * How to scale a real model to the size the design needs. IKEA models are the product: stretch
 * to its exact dimensions. Library scans are only illustrative: scale uniformly to fit inside the
 * box, so a chair never gets squashed into a sofa.
 */
export function assetScale(asset: NonNullable<SceneItem['asset']>, dims: SceneItem['dims'], real: SceneItem['dims']): [number, number, number] {
  if (asset.kind === 'library') {
    const lib = libraryModel(asset.id)
    const m = lib?.dims ?? dims
    // Our own made-to-measure models are built to the order; scans keep their proportions.
    if (lib?.stretch) return [dims.w / m.w, dims.h / m.h, dims.d / m.d]
    const s = Math.min(dims.w / m.w, dims.d / m.d, dims.h / m.h)
    return [s, s, s]
  }
  return [dims.w / real.w, dims.h / real.h, dims.d / real.d]
}

/** A styling piece shown as a real scan (engine/src/library.ts). */
export function decorAssetNode(id: string, levelId: string, d: SceneDecor) {
  const asset = d.asset!
  const dims = d.dims!
  const node = ItemNode.parse({
    id, name: d.kind, parentId: levelId,
    position: [d.at[0], d.elevation, -d.at[1]],
    rotation: [0, headingToRotationY(d.rot), 0],
    asset: {
      id: `${asset.kind}-${asset.id}`, category: d.kind, name: d.kind, thumbnail: '',
      src: 'https://wright.local/model.glb',
      dimensions: [dims.w, dims.h, dims.d],
      scale: assetScale(asset, dims, dims),
    },
    metadata: meta({ decorId: d.id, roomId: d.roomId }),
  })
  return { ...node, asset: { ...node.asset, src: assetUrl(asset) } }
}

/** Where the app serves a product's real model (backend/routes/models.py, same origin). */
export function assetUrl(asset: NonNullable<SceneItem['asset']>): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://wright.local'
  return `${origin}/api/models/${asset.kind}/${asset.id}.glb`
}

/**
 * A real product model (IKEA's own GLB: origin on the floor at the centre, width along x, front
 * facing +z — the recipe convention, so the heading maths is shared). Sized slots (beds, rugs,
 * wardrobes) are scaled from the product's real size to the size actually ordered.
 */
export function assetItemNode(id: string, levelId: string, item: SceneItem) {
  const asset = item.asset!
  let scale = assetScale(asset, item.dims, entry(item.catalogId).dims ?? item.dims)
  let turn = 0
  // A rug made from its photograph is woven to the size ordered: it fills its place, laid the long
  // way along the place's long side (its model is long along x).
  const made = item.slot === 'rug' && asset.kind === 'library' ? libraryModel(asset.id)?.dims : undefined
  if (made) {
    turn = (item.dims.w >= item.dims.d) === (made.w >= made.d) ? 0 : 90
    scale = turn ? [item.dims.d / made.w, 1, item.dims.w / made.d] : [item.dims.w / made.w, 1, item.dims.d / made.d]
  }
  // A rug is a few millimetres thick and the floor finish stands 2 cm proud: lay it on the finish,
  // or it lies under it and is never seen.
  const lift = item.slot === 'rug' ? 0.021 : 0
  const node = ItemNode.parse({
    id, name: item.name, parentId: levelId,
    position: [item.at[0], item.elevation + lift, -item.at[1]],
    rotation: [0, headingToRotationY(item.rot + turn), 0],
    asset: {
      id: `${asset.kind}-${asset.id}`, category: item.slot, name: item.name, thumbnail: '',
      // Validated as https; the real (same-origin, possibly http in dev) URL is set below.
      src: 'https://wright.local/model.glb',
      dimensions: [item.dims.w, item.dims.h, item.dims.d],
      scale,
    },
    metadata: meta({ itemId: item.id, catalogId: item.catalogId, roomId: item.roomId, slot: item.slot }),
  })
  return { ...node, asset: { ...node.asset, src: assetUrl(asset) } }
}

export function fixtureNode(id: string, levelId: string, f: SceneFixture, mats: MaterialBundle) {
  const front = mats.refFor(f.fronts.material)
  if (f.kind === 'backsplash') {
    return ProceduralItemNode.parse({
      id, name: 'backsplash', parentId: levelId, recipe: RECIPES.wall_panel,
      parameters: { width: f.w, depth: 0.02, height: f.h, frame: 0.005 },
      slots: { frame: front, panel: front },
      position: [f.at[0], f.elevation, -f.at[1]],
      rotation: [0, headingToRotationY(f.rot), 0],
      metadata: meta({ fixtureId: f.id, roomId: f.roomId }),
    })
  }
  const recipe = RECIPES.cabinet
  const doors = Math.max(1, Math.min(6, Math.round(f.w / 0.6)))
  const top = f.top ? mats.refFor(f.top.material) : front
  return ProceduralItemNode.parse({
    id, name: f.kind, parentId: levelId, recipe,
    parameters: {
      width: f.w, depth: Math.max(0.3, f.d), height: Math.max(0.4, f.h),
      plinth: f.kind === 'kitchen_base' ? 0.1 : 0.02, top: f.kind === 'kitchen_base' ? 0.03 : 0.01, doors,
    },
    slots: { body: front, fronts: front, top, plinth: '#3b3833' },
    position: [f.at[0], f.elevation, -f.at[1]],
    rotation: [0, headingToRotationY(f.rot), 0],
    metadata: meta({ fixtureId: f.id, roomId: f.roomId }),
  })
}
