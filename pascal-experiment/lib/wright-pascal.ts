import {
  BuildingNode as PascalBuilding,
  CeilingNode as PascalCeiling,
  ConstructionDimensionNode as PascalDimension,
  DoorNode as PascalDoor,
  ItemNode as PascalItem,
  LevelNode as PascalLevel,
  SiteNode as PascalSite,
  SlabNode as PascalSlab,
  WallNode as PascalWall,
  WindowNode as PascalWindow,
  ZoneNode as PascalZone,
  useScene,
  type AnyNode,
  type AnyNodeId,
  type SceneMaterialId,
  type SceneGraph,
} from '@pascal-app/core'
import { wrightMaterialRef, wrightSceneMaterial } from './pascal-material'
import { isWrightLibraryMaterial } from './wright-material-library'
import type {
  AnnotationNode,
  Material,
  OpeningNode,
  WrightAsset,
  WrightScene,
} from './wright-types'

const DEFAULT_MATERIAL: Material = { name: 'white plaster', color: '#eeeae2' }
const DEFAULT_FLOOR: Material = { name: 'warm oak', color: '#b18a62' }

type JsonRecord = Record<string, unknown>

function record(value: unknown): JsonRecord {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as JsonRecord : {}
}

function safePart(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'node'
}

function id(prefix: string, source: string): string {
  return source.startsWith(`${prefix}_`) ? source : `${prefix}_${safePart(source)}`
}

function meta(sourceId: string, kind: string, extra: JsonRecord = {}): JsonRecord {
  // Pascal metadata is JSON, not a loose JavaScript object. Remove optional
  // `undefined` leaves before Zod validates it or persistence serializes it.
  return JSON.parse(JSON.stringify({ wright: { sourceId, kind, ...extra } })) as JsonRecord
}

function wrightMeta(node: { metadata?: unknown }): JsonRecord {
  return record(record(node.metadata).wright)
}

function asMaterial(value: unknown, fallback: Material): Material {
  const v = record(value)
  return {
    name: typeof v.name === 'string' ? v.name : fallback.name,
    color: typeof v.color === 'string' ? v.color : fallback.color,
    ...(typeof v.texture === 'string' ? { texture: v.texture } : {}),
    ...(v.product && typeof v.product === 'object' ? { product: v.product as Material['product'] } : {}),
  }
}

function materialFromNode(node: JsonRecord, key: string, fallback: Material): Material {
  const wright = wrightMeta(node as { metadata?: unknown })
  const base = asMaterial(wright[key], fallback)
  const slots = record(node.slots)
  const slot = slots.surface ?? slots.interior
  return typeof slot === 'string' && slot.startsWith('#') ? { ...base, color: slot } : base
}

function boundsOf(scene: WrightScene): [[number, number], [number, number]] {
  const points = [
    ...scene.walls.flatMap((wall) => [wall.start, wall.end]),
    ...scene.zones.flatMap((zone) => zone.polygon),
    ...(scene.slabs ?? []).flatMap((slab) => slab.polygon),
    ...(scene.ceilings ?? []).flatMap((ceiling) => ceiling.polygon),
  ]
  if (!points.length) return [[-5, -5], [5, 5]]
  const xs = points.map((point) => point[0])
  const ys = points.map((point) => point[1])
  return [[Math.min(...xs) - 2, Math.min(...ys) - 2], [Math.max(...xs) + 2, Math.max(...ys) + 2]]
}

function parseNode<T>(schema: { parse: (value: unknown) => T }, value: unknown): T {
  return schema.parse(value)
}

/** Wright uses +Y north in plan; Pascal uses +Z south in world, hence plan [x,-y]. */
export const toPascalPlan = ([x, y]: [number, number]): [number, number] => [x, -y]
export const toWrightPlan = ([x, z]: [number, number]): [number, number] => [x, -z]

export function wrightHeadingToPascal(heading: number): number {
  return ((180 - heading) * Math.PI) / 180
}

export function pascalHeadingToWright(rotationY: number): number {
  return ((180 - (rotationY * 180) / Math.PI) % 360 + 360) % 360
}

export function wrightToPascal(scene: WrightScene, assets: WrightAsset[] = []): SceneGraph {
  const siteId = id('site', scene.id)
  const buildingId = id('building', scene.id)
  const levelId = id('level', scene.id)
  const nodes: Record<AnyNodeId, AnyNode> = {}
  const materials: SceneGraph['materials'] = {}
  const levelChildren: string[] = []
  const assetByKey = new Map(assets.map((asset) => [asset.key, asset]))
  const [[minX, minY], [maxX, maxY]] = boundsOf(scene)
  const materialRef = (material: Material): string => {
    if (!isWrightLibraryMaterial(material)) {
      const sceneMaterial = wrightSceneMaterial(material)
      materials[sceneMaterial.id as SceneMaterialId] = sceneMaterial
    }
    return wrightMaterialRef(material)
  }

  const wallIds = new Map(scene.walls.map((wall) => [wall.id, id('wall', wall.id)]))

  for (const wall of scene.walls) {
    const nodeId = wallIds.get(wall.id)!
    const children = scene.openings.filter((opening) => opening.wallId === wall.id).map((opening) => id(opening.type, opening.id))
    nodes[nodeId as AnyNodeId] = parseNode(PascalWall, {
      id: nodeId,
      name: wall.semantic?.replaceAll('_', ' ') ?? wall.id,
      parentId: levelId,
      children,
      start: toPascalPlan(wall.start),
      end: toPascalPlan(wall.end),
      height: wall.height,
      thickness: wall.exterior ? 0.25 : 0.15,
      frontSide: 'interior',
      backSide: wall.exterior ? 'exterior' : 'interior',
      slots: { interior: materialRef(wall.material), exterior: materialRef(wall.material) },
      metadata: meta(wall.id, 'wall', { exterior: wall.exterior, semantic: wall.semantic, material: wall.material }),
    }) as AnyNode
    levelChildren.push(nodeId)
  }

  for (const opening of scene.openings) {
    const sourceWall = scene.walls.find((wall) => wall.id === opening.wallId)
    const wallId = wallIds.get(opening.wallId)
    if (!sourceWall || !wallId) continue
    const length = Math.hypot(sourceWall.end[0] - sourceWall.start[0], sourceWall.end[1] - sourceWall.start[1])
    const localX = Math.max(opening.width / 2, Math.min(length - opening.width / 2, opening.position * length))
    const nodeId = id(opening.type, opening.id)
    const common = {
      id: nodeId,
      name: `${opening.type} ${opening.id}`,
      parentId: wallId,
      wallId,
      position: [localX, opening.type === 'window' ? (opening.sill ?? 0.9) + opening.height / 2 : opening.height / 2, 0],
      rotation: [0, 0, 0],
      width: opening.width,
      height: opening.height,
      metadata: meta(opening.id, opening.type, { sill: opening.sill }),
    }
    nodes[nodeId as AnyNodeId] = (opening.type === 'door'
      ? parseNode(PascalDoor, common)
      : parseNode(PascalWindow, common)) as AnyNode
  }

  for (const zone of scene.zones) {
    const zoneId = id('zone', zone.id)
    const authoredSlab = scene.slabs?.find((slab) => slab.zoneId === zone.id)
    const authoredCeiling = scene.ceilings?.find((ceiling) => ceiling.zoneId === zone.id)
    const slabId = id('slab', authoredSlab?.id ?? zone.id)
    const ceilingId = id('ceiling', authoredCeiling?.id ?? zone.id)
    const polygon = zone.polygon.map(toPascalPlan)
    nodes[zoneId as AnyNodeId] = parseNode(PascalZone, {
      id: zoneId,
      name: zone.name,
      parentId: levelId,
      polygon,
      color: '#7d8b73',
      spaceRole: 'room',
      ceilingHeight: Math.max(...scene.walls.map((wall) => wall.height), 2.7),
      floorFinish: zone.floorMaterial.name,
      ceilingFinish: zone.ceiling?.name ?? 'white plaster',
      metadata: meta(zone.id, 'zone', { category: zone.category, floorMaterial: zone.floorMaterial, ceiling: zone.ceiling }),
    }) as AnyNode
    nodes[slabId as AnyNodeId] = parseNode(PascalSlab, {
      id: slabId,
      name: authoredSlab?.name ?? `${zone.name} floor`,
      parentId: levelId,
      polygon: (authoredSlab?.polygon ?? zone.polygon).map(toPascalPlan),
      holes: (authoredSlab?.holes ?? []).map((hole) => hole.map(toPascalPlan)),
      elevation: authoredSlab?.elevation ?? 0.05,
      thickness: authoredSlab?.thickness ?? 0.05,
      slots: { surface: materialRef(authoredSlab?.material ?? zone.floorMaterial) },
      metadata: meta(authoredSlab?.id ?? zone.id, 'floor', { zoneId: zone.id, material: authoredSlab?.material ?? zone.floorMaterial }),
    }) as AnyNode
    nodes[ceilingId as AnyNodeId] = parseNode(PascalCeiling, {
      id: ceilingId,
      name: authoredCeiling?.name ?? `${zone.name} ceiling`,
      parentId: levelId,
      polygon: (authoredCeiling?.polygon ?? zone.polygon).map(toPascalPlan),
      holes: (authoredCeiling?.holes ?? []).map((hole) => hole.map(toPascalPlan)),
      height: authoredCeiling?.height ?? Math.max(...scene.walls.map((wall) => wall.height), 2.7),
      slots: { surface: materialRef(authoredCeiling?.material ?? zone.ceiling ?? DEFAULT_MATERIAL) },
      metadata: meta(authoredCeiling?.id ?? zone.id, 'ceiling', { zoneId: zone.id, material: authoredCeiling?.material ?? zone.ceiling ?? DEFAULT_MATERIAL }),
    }) as AnyNode
    levelChildren.push(zoneId, slabId, ceilingId)
  }

  for (const slab of (scene.slabs ?? []).filter((candidate) => !candidate.zoneId || !scene.zones.some((zone) => zone.id === candidate.zoneId))) {
    const slabId = id('slab', slab.id)
    nodes[slabId as AnyNodeId] = parseNode(PascalSlab, {
      id: slabId, name: slab.name, parentId: levelId,
      polygon: slab.polygon.map(toPascalPlan), holes: (slab.holes ?? []).map((hole) => hole.map(toPascalPlan)),
      elevation: slab.elevation, thickness: slab.thickness,
      slots: { surface: materialRef(slab.material) },
      metadata: meta(slab.id, 'slab', { material: slab.material }),
    }) as AnyNode
    levelChildren.push(slabId)
  }

  for (const ceiling of (scene.ceilings ?? []).filter((candidate) => !candidate.zoneId || !scene.zones.some((zone) => zone.id === candidate.zoneId))) {
    const ceilingId = id('ceiling', ceiling.id)
    nodes[ceilingId as AnyNodeId] = parseNode(PascalCeiling, {
      id: ceilingId, name: ceiling.name, parentId: levelId,
      polygon: ceiling.polygon.map(toPascalPlan), holes: (ceiling.holes ?? []).map((hole) => hole.map(toPascalPlan)),
      ...(ceiling.height != null ? { height: ceiling.height } : {}),
      slots: { surface: materialRef(ceiling.material) },
      metadata: meta(ceiling.id, 'ceiling', { material: ceiling.material }),
    }) as AnyNode
    levelChildren.push(ceilingId)
  }

  for (const item of scene.items) {
    const asset = assetByKey.get(item.assetKey)
    const nodeId = id('item', item.id)
    const dimensions: [number, number, number] = [item.dimensions.width, item.dimensions.height, item.dimensions.depth]
    const src = asset?.glb_url || '/api/pascal/placeholder.glb'
    nodes[nodeId as AnyNodeId] = parseNode(PascalItem, {
      id: nodeId,
      name: asset?.name ?? item.assetKey.replaceAll('_', ' '),
      parentId: levelId,
      position: [item.position[0], item.elevation ?? asset?.transform?.liftY ?? 0, -item.position[1]],
      rotation: [0, wrightHeadingToPascal(item.rotation), 0],
      scale: [1, 1, 1],
      children: [],
      asset: {
        id: item.assetKey,
        name: asset?.name ?? item.assetKey,
        category: asset?.category ?? item.assetKey.split('.')[0] ?? 'item',
        thumbnail: '',
        src,
        dimensions,
        offset: [0, 0, 0],
        rotation: [0, ((asset?.transform?.rotationY ?? 0) * Math.PI) / 180, 0],
        scale: [1, 1, 1],
        tags: asset?.profile_tags ?? [],
      },
      metadata: meta(item.id, 'item', {
        assetKey: item.assetKey,
        color: item.color,
        placedBy: item.placedBy,
        retained: item.retained,
        product: item.product ?? (asset?.price_egp != null ? {
          title: asset.name,
          price_egp: asset.price_egp,
          url: asset.product_url ?? '',
          retailer: asset.retailer ?? '',
        } : undefined),
      }),
    }) as AnyNode
    levelChildren.push(nodeId)
  }

  for (const annotation of scene.annotations ?? []) {
    const nodeId = id('construction-dimension', annotation.id)
    const point = toPascalPlan(annotation.position)
    const wall = annotation.wallId ? scene.walls.find((candidate) => candidate.id === annotation.wallId) : undefined
    const other = wall ? toPascalPlan(wall.end) : [point[0] + 0.5, point[1]] as [number, number]
    nodes[nodeId as AnyNodeId] = parseNode(PascalDimension, {
      id: nodeId,
      name: annotation.kind.replaceAll('_', ' '),
      parentId: levelId,
      anchors: [[point[0], annotation.height ?? 0, point[1]], [other[0], annotation.height ?? 0, other[1]]],
      textOverride: annotation.note || annotation.kind.replaceAll('_', ' '),
      metadata: meta(annotation.id, 'annotation', { annotation }),
    }) as AnyNode
    levelChildren.push(nodeId)
  }

  nodes[levelId as AnyNodeId] = parseNode(PascalLevel, {
    id: levelId,
    name: 'Wright apartment',
    parentId: buildingId,
    level: 0,
    height: Math.max(...scene.walls.map((wall) => wall.height), 2.7),
    children: levelChildren,
    metadata: meta(scene.id, 'level'),
  }) as AnyNode
  nodes[buildingId as AnyNodeId] = parseNode(PascalBuilding, {
    id: buildingId,
    name: scene.name,
    parentId: siteId,
    children: [levelId],
    metadata: meta(scene.id, 'building'),
  }) as AnyNode
  nodes[siteId as AnyNodeId] = parseNode(PascalSite, {
    id: siteId,
    name: scene.name,
    parentId: null,
    children: [buildingId],
    polygon: { type: 'polygon', points: [[minX, -minY], [maxX, -minY], [maxX, -maxY], [minX, -maxY]] },
    metadata: meta(scene.id, 'scene', {
      scene: { id: scene.id, name: scene.name, lighting: scene.lighting, lightingIntensity: scene.lightingIntensity, timeOfDay: scene.timeOfDay },
    }),
  }) as AnyNode

  return { nodes, rootNodeIds: [siteId as AnyNodeId], collections: {}, materials, installedPlugins: [] }
}

function sourceId(node: AnyNode): string {
  return typeof wrightMeta(node).sourceId === 'string' ? String(wrightMeta(node).sourceId) : node.id
}

export function pascalToWright(graph: SceneGraph): WrightScene {
  const values = Object.values(graph.nodes)
  const sceneNode = values.find((node) => node.type === 'site')
  const sceneInfo = record(wrightMeta(sceneNode ?? { metadata: {} } as AnyNode).scene)
  const walls = values.filter((node) => node.type === 'wall').map((node) => {
    const wall = node as AnyNode & { start: [number, number]; end: [number, number]; height?: number; backSide?: string }
    const metadata = wrightMeta(node)
    return {
      id: sourceId(node), type: 'wall' as const,
      start: toWrightPlan(wall.start), end: toWrightPlan(wall.end), height: wall.height ?? 2.7,
      exterior: metadata.exterior === true || wall.backSide === 'exterior',
      material: materialFromNode(node as unknown as JsonRecord, 'material', DEFAULT_MATERIAL),
      ...(typeof metadata.semantic === 'string' ? { semantic: metadata.semantic } : {}),
    }
  })
  const wallByPascalId = new Map<string, string>(values.filter((node) => node.type === 'wall').map((node) => [node.id, sourceId(node)]))
  const openings: OpeningNode[] = values.filter((node) => node.type === 'door' || node.type === 'window').flatMap((node) => {
    const opening = node as AnyNode & { wallId?: string; parentId?: string | null; position: [number, number, number]; width: number; height: number }
    const hostId = opening.wallId ?? opening.parentId ?? ''
    const wall = graph.nodes[hostId as AnyNodeId] as (AnyNode & { start: [number, number]; end: [number, number] }) | undefined
    const wallId = wallByPascalId.get(hostId)
    if (!wall || !wallId) return []
    const length = Math.hypot(wall.end[0] - wall.start[0], wall.end[1] - wall.start[1]) || 1
    const metadata = wrightMeta(node)
    return [{
      id: sourceId(node), type: node.type as 'door' | 'window', wallId,
      width: opening.width, height: opening.height,
      position: Math.max(0, Math.min(1, opening.position[0] / length)),
      ...(node.type === 'window' ? { sill: typeof metadata.sill === 'number' ? metadata.sill : Math.max(0, opening.position[1] - opening.height / 2) } : {}),
    }]
  })
  const slabNodes = values.filter((node) => node.type === 'slab')
  const ceilingNodes = values.filter((node) => node.type === 'ceiling')
  const slabsByZone = new Map(slabNodes.map((node) => [String(wrightMeta(node).zoneId ?? wrightMeta(node).sourceId), node]))
  const ceilingsByZone = new Map(ceilingNodes.map((node) => [String(wrightMeta(node).zoneId ?? wrightMeta(node).sourceId), node]))
  const zones = values.filter((node) => node.type === 'zone').map((node) => {
    const zone = node as AnyNode & { name: string; polygon: [number, number][] }
    const metadata = wrightMeta(node)
    const source = sourceId(node)
    const slab = slabsByZone.get(source)
    const ceiling = ceilingsByZone.get(source)
    return {
      id: source, type: 'zone' as const, name: zone.name,
      category: typeof metadata.category === 'string' ? metadata.category : 'living',
      polygon: zone.polygon.map(toWrightPlan),
      floorMaterial: slab ? materialFromNode(slab as unknown as JsonRecord, 'material', DEFAULT_FLOOR) : asMaterial(metadata.floorMaterial, DEFAULT_FLOOR),
      ...(ceiling ? { ceiling: materialFromNode(ceiling as unknown as JsonRecord, 'material', DEFAULT_MATERIAL) } : {}),
    }
  })
  const slabs: NonNullable<WrightScene['slabs']> = slabNodes.map((node) => {
    const slab = node as AnyNode & { name?: string; polygon: [number, number][]; holes?: [number, number][][]; elevation?: number; thickness?: number }
    const metadata = wrightMeta(node)
    return {
      id: sourceId(node), type: 'slab' as const, name: slab.name ?? 'Slab',
      polygon: slab.polygon.map(toWrightPlan), holes: (slab.holes ?? []).map((hole) => hole.map(toWrightPlan)),
      elevation: slab.elevation ?? 0.05, thickness: slab.thickness ?? 0.05,
      material: materialFromNode(node as unknown as JsonRecord, 'material', DEFAULT_FLOOR),
      ...(typeof metadata.zoneId === 'string' ? { zoneId: metadata.zoneId } : {}),
    }
  })
  const ceilings: NonNullable<WrightScene['ceilings']> = ceilingNodes.map((node) => {
    const ceiling = node as AnyNode & { name?: string; polygon: [number, number][]; holes?: [number, number][][]; height?: number }
    const metadata = wrightMeta(node)
    return {
      id: sourceId(node), type: 'ceiling' as const, name: ceiling.name ?? 'Ceiling',
      polygon: ceiling.polygon.map(toWrightPlan), holes: (ceiling.holes ?? []).map((hole) => hole.map(toWrightPlan)),
      ...(ceiling.height != null ? { height: ceiling.height } : {}),
      material: materialFromNode(node as unknown as JsonRecord, 'material', DEFAULT_MATERIAL),
      ...(typeof metadata.zoneId === 'string' ? { zoneId: metadata.zoneId } : {}),
    }
  })
  const items: WrightScene['items'] = values.filter((node) => node.type === 'item').map((node) => {
    const item = node as AnyNode & {
      position: [number, number, number]
      rotation: [number, number, number]
      scale: [number, number, number]
      asset: { id: string; dimensions: [number, number, number] }
    }
    const metadata = wrightMeta(node)
    return {
      id: sourceId(node), type: 'item' as const,
      assetKey: typeof metadata.assetKey === 'string' ? metadata.assetKey : item.asset.id,
      position: [item.position[0], -item.position[2]] as [number, number],
      rotation: pascalHeadingToWright(item.rotation[1]), elevation: item.position[1],
      dimensions: {
        width: item.asset.dimensions[0] * item.scale[0],
        height: item.asset.dimensions[1] * item.scale[1],
        depth: item.asset.dimensions[2] * item.scale[2],
      },
      ...(typeof metadata.color === 'string' ? { color: metadata.color } : {}),
      ...(metadata.placedBy === 'user' || metadata.placedBy === 'wright_ai' ? { placedBy: metadata.placedBy as 'user' | 'wright_ai' } : {}),
      ...(metadata.retained === true ? { retained: true } : {}),
      ...(metadata.product && typeof metadata.product === 'object' ? { product: metadata.product as never } : {}),
    }
  })
  const annotations: AnnotationNode[] = values.filter((node) => wrightMeta(node).kind === 'annotation').flatMap((node) => {
    const saved = record(wrightMeta(node).annotation)
    if (typeof saved.kind !== 'string' || !Array.isArray(saved.position)) return []
    return [{ ...saved, id: sourceId(node), type: 'annotation' } as AnnotationNode]
  })
  return {
    id: typeof sceneInfo.id === 'string' ? sceneInfo.id : sceneNode ? sourceId(sceneNode) : values[0] ? sourceId(values[0]) : 'wright-pascal-scene',
    name: typeof sceneInfo.name === 'string' ? sceneInfo.name : sceneNode?.name ?? 'Wright Pascal experiment',
    walls, zones, slabs, ceilings, openings, items, annotations,
    lighting: ['golden_hour', 'midday', 'evening', 'soft_diffuse'].includes(String(sceneInfo.lighting)) ? sceneInfo.lighting as WrightScene['lighting'] : 'soft_diffuse',
    ...(typeof sceneInfo.lightingIntensity === 'number' ? { lightingIntensity: sceneInfo.lightingIntensity } : {}),
    ...(typeof sceneInfo.timeOfDay === 'number' ? { timeOfDay: sceneInfo.timeOfDay } : {}),
  }
}

export function sceneGraphSnapshot(): SceneGraph {
  const state = useScene.getState()
  return {
    nodes: structuredClone(state.nodes), rootNodeIds: [...state.rootNodeIds],
    collections: structuredClone(state.collections), materials: structuredClone(state.materials),
    installedPlugins: [...state.installedPlugins],
  }
}
