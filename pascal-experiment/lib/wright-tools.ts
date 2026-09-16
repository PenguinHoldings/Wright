import {
  CeilingNode as PascalCeiling,
  ConstructionDimensionNode as PascalDimension,
  DoorNode as PascalDoor,
  ItemNode as PascalItem,
  SlabNode as PascalSlab,
  WallNode as PascalWall,
  WindowNode as PascalWindow,
  ZoneNode as PascalZone,
  generateId,
  useScene,
  type AnyNode,
  type AnyNodeId,
  type SceneGraph,
} from '@pascal-app/core'
import { ensureWrightSceneMaterial } from './pascal-material'
import { hasApprovedDirection } from './direction-status'
import { assessProtectedChange, type ProposedOp, type ProtectedInputs } from './protected-decisions'
import { buildWaypoints, queryRegion, resolveAnchor, resolveRegion, resolveWall, resolveAgainst, resolveAt, type WallRelation, type AtSpec } from './spatial'
import { describeScene, polygonArea } from './wright-scene'
import { pascalHeadingToWright, pascalToWright, sceneGraphSnapshot, toPascalPlan, wrightHeadingToPascal } from './wright-pascal'
import type { AnnotationKind, AnnotationNode, Material, OpeningNode, Vec2, WallNode, WrightAsset, WrightScene } from './wright-types'

export interface ToolCall { name: string; arguments: Record<string, unknown> }
export interface DispatchResult {
  tool: string
  ok: boolean
  detail?: string
  error?: string
  renderViewWaypoint?: string | null
  lookedAtZone?: string
}

export interface ToolCallbacks {
  onRender?: (waypoint?: string | null) => void
  onLook?: (zoneId: string, zoneName: string) => void
  onBudget?: (amount: number | null) => void
  /** Used by the proposal runner to defer non-graph side effects until Apply succeeds. */
  onProfile?: (profileId: string) => void
  onCheckpoint?: (name: string, graph: SceneGraph) => void
  /** Set only by a direct customer action, never by the resolver/chat dispatch path. */
  protectedDecisionApproval?: boolean
}

let catalog: WrightAsset[] = []
const assets = () => new Map(catalog.map((asset) => [asset.key, asset]))
export const setToolCatalog = (next: WrightAsset[]) => { catalog = next }

const annotationHeights: Record<AnnotationKind, number> = {
  remove_wall: 1.4, add_outlet: 0.3, add_switch: 1.1, light_point: 2.7,
  ac_unit: 2.2, drainage_point: 0, plumbing_point: 0.55,
}

function servicesFor(category: string, area: number, hasExteriorWall: boolean): { kind: AnnotationKind; count: number; why: string }[] {
  const wet = category === 'kitchen' || category === 'bathroom'
  const habitable = category === 'living' || category === 'bedroom'
  const outletCount = category === 'bathroom' ? 1 : category === 'kitchen' ? Math.min(6, Math.max(4, Math.round(area / 4))) : category === 'hallway' ? 1 : Math.min(8, Math.max(category === 'living' ? 4 : 3, Math.round(area / 6)))
  return [
    { kind: 'add_outlet' as const, count: outletCount, why: `${outletCount} power points for a ${Math.round(area)} m² ${category}` },
    { kind: 'add_switch' as const, count: category === 'hallway' ? 2 : 1, why: category === 'hallway' ? 'two-way switching' : 'switched at the door' },
    { kind: 'light_point' as const, count: Math.max(1, Math.round(area / 14)), why: `ceiling lighting for ${Math.round(area)} m²` },
    ...(habitable && hasExteriorWall ? [{ kind: 'ac_unit' as const, count: 1, why: 'split AC on an exterior wall for Cairo cooling' }] : []),
    ...(wet ? [{ kind: 'plumbing_point' as const, count: category === 'bathroom' ? 2 : 1, why: 'water supply point' }, { kind: 'drainage_point' as const, count: category === 'bathroom' ? 2 : 1, why: 'fixture drainage point' }] : []),
  ]
}

const record = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
const cleanJson = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T
const wrightMeta = (node: AnyNode): Record<string, unknown> => record(record(node.metadata).wright)
const mergeMeta = (node: AnyNode, patch: Record<string, unknown>) => cleanJson({ ...record(node.metadata), wright: { ...wrightMeta(node), ...patch } })
const sourceId = (node: AnyNode): string => typeof wrightMeta(node).sourceId === 'string' ? String(wrightMeta(node).sourceId) : node.id
const isRetained = (node: AnyNode): boolean => wrightMeta(node).retained === true
const retainedError = (node: AnyNode): string => `${node.name ?? sourceId(node)} is marked Keep. Unmark it before changing or removing it.`

/**
 * Live protections for the pre-dispatch gate: every retained item id (node id and
 * source id, since tool refs may use either) plus whether a direction is approved.
 * Recomputed per tool call so a turn that releases Keep first still applies (one
 * undoable checkpoint), and so nested dispatch rounds see the latest state.
 */
export function collectProtections(): ProtectedInputs {
  const retainedItemIds: string[] = []
  for (const node of Object.values(useScene.getState().nodes)) {
    if (node.type === 'item' && isRetained(node)) retainedItemIds.push(node.id, sourceId(node))
  }
  return { retainedItemIds, hasApprovedDirection: hasApprovedDirection() }
}

const ITEM_REF_KEYS = ['item_ref', 'item_id', 'target'] as const

function resolveOpTargets(call: ToolCall): AnyNode[] {
  const a = call.arguments ?? {}
  if (call.name === 'move_group') {
    const refs = Array.isArray(a.item_refs) ? a.item_refs.map(String) : []
    return refs.map(findItem).filter((node): node is AnyNode => node?.type === 'item')
  }
  for (const key of ITEM_REF_KEYS) {
    if (typeof a[key] === 'string' && a[key].trim()) {
      const target = findItem(a[key])
      return target && target.type === 'item' ? [target] : []
    }
  }
  return []
}

/** Map one tool call to protected-decision ops. Null = exempt (reads, Keep management,
 *  region clears that already skip kept items, and architecture CRUD which touches no
 *  protected element kind). History restore and Keep release are checked separately. */
function opsForCall(call: ToolCall): ProposedOp[] | null {
  switch (call.name) {
    case 'delete_object': return resolveOpTargets(call).map((target) => ({ op: 'remove-item', itemId: target.id }))
    case 'swap_object': return resolveOpTargets(call).map((target) => ({ op: 'replace-item', itemId: target.id }))
    case 'move_object':
    case 'rotate_object':
    case 'scale_object':
    case 'move_group': return resolveOpTargets(call).map((target) => ({ op: 'move-item', itemId: target.id }))
    case 'place_object':
    case 'duplicate_object':
    case 'layout_kitchen': return [{ op: 'place-item' }]
    case 'furnish_room':
    case 'design_apartment': return [{ op: 'change-direction' }]
    case 'set_wall_material':
    case 'set_floor_material':
    case 'set_ceiling_material':
    case 'set_room_type': return [{ op: 'set-surface', scope: call.name }]
    case 'apply_style_profile': return [{ op: 'change-direction' }]
    default: return null
  }
}

function refusalMessage(call: ToolCall, protections: ProtectedInputs, ops: ProposedOp[]): string | null {
  const result = assessProtectedChange(protections, ops)
  if (result.autoApplicable) return null
  const violation = result.violations[0]!
  if (violation.kind === 'approved-direction') {
    return 'A direction is already approved and its anchors are protected. Changing it starts a new proposal you must approve — update the Direction stage instead.'
  }
  const target = resolveOpTargets(call)[0]
  const label = target ? (target.name ?? sourceId(target)) : violation.ref
  if (violation.severity === 'block') return retainedError(target ?? { id: violation.ref } as AnyNode)
  return `${label} is marked Keep. Changing it needs your explicit approval — approve the proposal or unmark Keep first.`
}

/**
 * Pre-dispatch protection gate (HANDOFF step 5). Runs `assessProtectedChange` before any
 * mutation in the AI dispatch path — which the manual sidebar path reuses — so a refused
 * turn names the exact node/decision and mutates nothing. Returns the refusal error, or
 * null when the call may proceed.
 */
export function protectionRefusal(call: ToolCall, approvedByCustomer = false): string | null {
  if (call.name === 'set_item_retained' && call.arguments?.retained === false) {
    const target = resolveOpTargets(call)[0]
    if (target && isRetained(target) && !approvedByCustomer) {
      return `${target.name ?? sourceId(target)} is marked Keep. Only a direct customer action can release it.`
    }
  }
  if (['undo', 'redo', 'restore_state'].includes(call.name) && collectProtections().retainedItemIds.length && !approvedByCustomer) {
    return 'History restore is blocked while items are marked Keep. Use the visible editor controls or release Keep directly first.'
  }
  const ops = opsForCall(call)
  // Null = exempt tool. Empty = unresolvable ref; the case handler reports 'not found'.
  if (!ops?.length) return null
  const refusal = refusalMessage(call, collectProtections(), ops)
  if (refusal && approvedByCustomer && !refusal.includes('Unmark it before')) return null
  return refusal
}

function graph(): SceneGraph { return sceneGraphSnapshot() }
function scene(): WrightScene { return pascalToWright(graph()) }
function levelId(): AnyNodeId | null { return Object.values(useScene.getState().nodes).find((node) => node.type === 'level')?.id ?? null }
function nodeForSource(source: string, type?: string): AnyNode | undefined {
  return Object.values(useScene.getState().nodes).find((node) => (!type || node.type === type) && (node.id === source || sourceId(node) === source))
}
function findItem(ref: string): AnyNode | undefined {
  const needle = ref.toLowerCase().replace(/\s+/g, '_')
  const items = Object.values(useScene.getState().nodes).filter((node) => node.type === 'item')
  return items.find((node) => node.id === ref || sourceId(node) === ref)
    ?? items.find((node) => String(wrightMeta(node).assetKey ?? '').toLowerCase() === needle)
    ?? items.find((node) => `${node.name ?? ''} ${wrightMeta(node).assetKey ?? ''}`.toLowerCase().includes(needle))
}
function material(value: unknown): Material {
  const candidate = record(value)
  return {
    name: typeof candidate.name === 'string' ? candidate.name : 'custom finish',
    color: typeof candidate.color === 'string' ? candidate.color : '#d9d4ca',
    ...(typeof candidate.texture === 'string' ? { texture: candidate.texture } : {}),
    ...(candidate.product && typeof candidate.product === 'object' ? { product: candidate.product as Material['product'] } : {}),
  }
}
function zoneContains(zone: WrightScene['zones'][number], point: Vec2): boolean {
  let inside = false
  for (let i = 0, j = zone.polygon.length - 1; i < zone.polygon.length; j = i++) {
    const [xi, yi] = zone.polygon[i]!, [xj, yj] = zone.polygon[j]!
    if (yi > point[1] !== yj > point[1] && point[0] < ((xj - xi) * (point[1] - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

const OPENING_CLEARANCE = 0.1
function wallLength(wall: WallNode): number {
  return Math.hypot(wall.end[0] - wall.start[0], wall.end[1] - wall.start[1])
}
function openingFits(wall: WallNode, openings: OpeningNode[], candidate: { width: number; position: number }, ignoreId?: string): boolean {
  const length = wallLength(wall)
  if (!Number.isFinite(candidate.width) || !Number.isFinite(candidate.position) || candidate.width < 0.3 || candidate.width > length - OPENING_CLEARANCE * 2) return false
  const centre = candidate.position * length
  const left = centre - candidate.width / 2
  const right = centre + candidate.width / 2
  if (left < OPENING_CLEARANCE - 1e-6 || right > length - OPENING_CLEARANCE + 1e-6) return false
  return openings.filter((opening) => opening.wallId === wall.id && opening.id !== ignoreId).every((opening) => {
    const otherCentre = opening.position * length
    const otherLeft = otherCentre - opening.width / 2
    const otherRight = otherCentre + opening.width / 2
    return right + OPENING_CLEARANCE <= otherLeft + 1e-6 || left >= otherRight + OPENING_CLEARANCE - 1e-6
  })
}
function freeOpeningPosition(wall: WallNode, openings: OpeningNode[], width: number): number | null {
  const length = wallLength(wall)
  const occupied = openings.filter((opening) => opening.wallId === wall.id).map((opening) => {
    const centre = opening.position * length
    return [Math.max(OPENING_CLEARANCE, centre - opening.width / 2 - OPENING_CLEARANCE), Math.min(length - OPENING_CLEARANCE, centre + opening.width / 2 + OPENING_CLEARANCE)] as [number, number]
  }).sort((a, b) => a[0] - b[0])
  const gaps: [number, number][] = []
  let cursor = OPENING_CLEARANCE
  for (const [start, end] of occupied) {
    if (start > cursor) gaps.push([cursor, start])
    cursor = Math.max(cursor, end)
  }
  if (cursor < length - OPENING_CLEARANCE) gaps.push([cursor, length - OPENING_CLEARANCE])
  const candidates = gaps.filter(([start, end]) => end - start >= width).map(([start, end]) => {
    const ideal = length / 2
    const centre = Math.max(start + width / 2, Math.min(end - width / 2, ideal))
    return { position: centre / length, distance: Math.abs(centre - ideal) }
  }).sort((a, b) => a.distance - b.distance)
  return candidates[0]?.position ?? null
}
function uniqueId(prefix: string): string { return generateId(prefix) }

function planPolygon(value: unknown, minArea = 0.1): Vec2[] | null {
  if (!Array.isArray(value) || value.length < 3) return null
  const polygon = value.map((point) => Array.isArray(point) && point.length === 2 ? [Number(point[0]), Number(point[1])] as Vec2 : null)
  if (polygon.some((point) => !point || point.some((coordinate) => !Number.isFinite(coordinate)))) return null
  const clean = polygon as Vec2[]
  return polygonArea(clean) >= minArea ? clean : null
}

function planHoles(value: unknown): Vec2[][] | null {
  if (value == null) return []
  if (!Array.isArray(value)) return null
  const holes = value.map((hole) => planPolygon(hole, 0.001))
  return holes.some((hole) => !hole) ? null : holes as Vec2[][]
}

function findSurface(ref: string, type: 'slab' | 'ceiling'): AnyNode | undefined {
  const needle = ref.toLowerCase().replace(/^surface:/, '').replace(/\s+/g, '_')
  const candidates = Object.values(useScene.getState().nodes).filter((node) => node.type === type)
  return candidates.find((node) => node.id === ref || sourceId(node) === ref)
    ?? candidates.find((node) => String(node.name ?? '').toLowerCase().replace(/\s+/g, '_') === needle)
    ?? candidates.find((node) => String(node.name ?? '').toLowerCase().includes(needle.replaceAll('_', ' ')))
}

function zoneSurfaces(zoneSourceId: string): { slab?: AnyNode; ceiling?: AnyNode } {
  const nodes = Object.values(useScene.getState().nodes)
  return {
    slab: nodes.find((node) => node.type === 'slab' && wrightMeta(node).zoneId === zoneSourceId),
    ceiling: nodes.find((node) => node.type === 'ceiling' && wrightMeta(node).zoneId === zoneSourceId),
  }
}

function createItem(asset: WrightAsset, position: Vec2, heading: number, elevation = 0, source?: AnyNode): AnyNode {
  const nodeId = uniqueId('item')
  const existing = source && source.type === 'item' ? source as AnyNode & { scale?: [number, number, number] } : null
  const product = asset.price_egp != null ? {
    title: asset.name, price_egp: asset.price_egp, url: asset.product_url ?? '', retailer: asset.retailer ?? '',
  } : undefined
  return PascalItem.parse({
    id: nodeId,
    name: asset.name,
    parentId: levelId(),
    position: [position[0], elevation + (asset.transform?.liftY ?? 0), -position[1]],
    rotation: [0, wrightHeadingToPascal(heading), 0],
    scale: existing?.scale ?? [1, 1, 1],
    children: [],
    asset: {
      id: asset.key, category: asset.category, name: asset.name, thumbnail: '', src: asset.glb_url,
      dimensions: [asset.dimensions.width, asset.dimensions.height, asset.dimensions.depth],
      offset: [0, 0, 0], rotation: [0, ((asset.transform?.rotationY ?? 0) * Math.PI) / 180, 0], scale: [1, 1, 1],
      tags: asset.profile_tags ?? [],
    },
    metadata: cleanJson({
      wright: {
        sourceId: nodeId, kind: 'item', assetKey: asset.key, placedBy: 'wright_ai', product,
        ...(source ? { duplicatedFrom: sourceId(source) } : {}),
      },
    }),
  }) as AnyNode
}

function setSceneMetadata(patch: Record<string, unknown>): void {
  const site = Object.values(useScene.getState().nodes).find((node) => node.type === 'site')
  if (!site) return
  const current = record(wrightMeta(site).scene)
  useScene.getState().updateNode(site.id, { metadata: mergeMeta(site, { scene: { ...current, ...patch } }) } as Partial<AnyNode>)
}

function pointForRef(ref: string, current: WrightScene, registry: ReturnType<typeof buildWaypoints>): Vec2 | null {
  const item = current.items.find((candidate) => candidate.id === ref || candidate.assetKey.includes(ref))
  if (item) return item.position
  const region = registry.regions[ref]
  if (region) return [(region.bounds[0][0] + region.bounds[1][0]) / 2, (region.bounds[0][1] + region.bounds[1][1]) / 2]
  const surface = registry.surfaces[ref]
  if (surface) return surface.center
  const anchor = registry.anchors[ref]
  return anchor?.position ?? null
}

function createAnnotation(annotation: AnnotationNode): AnyNode | null {
  const parent = levelId()
  if (!parent) return null
  const wall = annotation.wallId ? scene().walls.find((candidate) => candidate.id === annotation.wallId) : undefined
  const point = toPascalPlan(annotation.position)
  const other = wall ? toPascalPlan(wall.end) : [point[0] + 0.4, point[1]] as [number, number]
  return PascalDimension.parse({
    id: uniqueId('construction-dimension'), parentId: parent,
    name: annotation.kind.replaceAll('_', ' '),
    anchors: [[point[0], annotation.height ?? 0, point[1]], [other[0], annotation.height ?? 0, other[1]]],
    textOverride: annotation.note || annotation.kind.replaceAll('_', ' '),
    metadata: { wright: { sourceId: annotation.id, kind: 'annotation', annotation } },
  }) as AnyNode
}

function annotationAt(kind: AnnotationKind, at: unknown, note?: string): AnnotationNode | null {
  const current = scene()
  const registry = buildWaypoints(current)
  const spec = typeof at === 'string' ? { ref: at } : record(at)
  const ref = typeof spec.ref === 'string' ? spec.ref : ''
  const relation = typeof spec.relation === 'string' ? spec.relation as WallRelation : undefined
  const relativeTo = typeof spec.relative_to === 'string' ? spec.relative_to : undefined
  const onWall = ['remove_wall', 'add_outlet', 'add_switch', 'ac_unit'].includes(kind) || ref.startsWith('wall:')
  let wallId: string | undefined
  let position: Vec2 | null = null
  if (onWall) {
    wallId = resolveWall(registry, relation && relativeTo ? { relation, relativeTo } : { name: ref }) ?? undefined
    if (!wallId && ref.startsWith('region:')) {
      const zoneId = resolveRegion(registry, ref)
      const zone = current.zones.find((candidate) => candidate.id === zoneId)
      const candidates = zone ? current.walls.filter((wall) => zone.polygon.some((point) => Math.hypot(point[0] - wall.start[0], point[1] - wall.start[1]) < 0.08)) : []
      wallId = (kind === 'ac_unit' ? candidates.find((wall) => wall.exterior) : candidates[0])?.id
    }
    const wall = current.walls.find((candidate) => candidate.id === wallId)
    if (!wall) return null
    const align = spec.align === 'left' ? 0.2 : spec.align === 'right' ? 0.8 : typeof spec.align === 'number' ? Math.max(0.1, Math.min(0.9, spec.align)) : 0.5
    position = [wall.start[0] + (wall.end[0] - wall.start[0]) * align, wall.start[1] + (wall.end[1] - wall.start[1]) * align]
  } else {
    const zoneId = resolveRegion(registry, ref)
    const zone = current.zones.find((candidate) => candidate.id === zoneId)
    if (!zone) return null
    position = [zone.polygon.reduce((sum, point) => sum + point[0], 0) / zone.polygon.length, zone.polygon.reduce((sum, point) => sum + point[1], 0) / zone.polygon.length]
  }
  return { id: uniqueId('ann'), type: 'annotation', kind, position, wallId, height: annotationHeights[kind], note }
}

function parsePose(a: Record<string, unknown>, itemWidth: number, itemDepth: number, registry: ReturnType<typeof buildWaypoints>): { position: Vec2; heading: number; label: string } | { error: string } {
  const at = record(a.at)
  if (typeof at.x === 'number' && typeof at.y === 'number') return { position: [at.x, at.y], heading: typeof at.rotation === 'number' ? at.rotation : Number(a.orientation ?? 0), label: 'at coordinates' }
  if (a.at != null) {
    const normalized = typeof a.at === 'object' && !Array.isArray(a.at) && typeof at.ref !== 'string' && typeof at.position === 'undefined'
      ? { ...at, position: typeof at.x === 'number' && typeof at.y === 'number' ? [at.x, at.y] : undefined }
      : a.at
    const resolved = resolveAt(registry, { width: itemWidth, depth: itemDepth }, normalized as string | AtSpec)
    return 'error' in resolved ? resolved : { position: resolved.pose.position, heading: Number(a.orientation ?? resolved.pose.rotation), label: resolved.label }
  }
  if (typeof a.against === 'string') {
    const resolved = resolveAgainst(registry, { width: itemWidth, depth: itemDepth }, { against: a.against, align: a.align as 'left' | 'center' | 'right' | number | undefined, clearance: typeof a.clearance === 'number' ? a.clearance : undefined })
    return resolved ? { position: resolved.position, heading: Number(a.orientation ?? resolved.rotation), label: `against ${a.against}` } : { error: `cannot place against ${a.against}` }
  }
  if (typeof a.anchor_waypoint === 'string') {
    const anchor = resolveAnchor(registry, a.anchor_waypoint)
    return anchor ? { position: anchor.position, heading: Number(a.orientation ?? anchor.rotation), label: a.anchor_waypoint } : { error: `unknown anchor ${a.anchor_waypoint}` }
  }
  return { error: 'an at waypoint or coordinates are required' }
}

function furnishGroups(region: string, groups: unknown[], callbacks: ToolCallbacks = {}): DispatchResult[] {
  const roleCategory: Record<string, string> = {
    sofa: 'sofa', rug: 'rug', coffee_table: 'table', side_table: 'table', chair: 'chair', lamp: 'floor_lamps', plant: 'plant',
    bed: 'bed', nightstand: 'nightstand', wardrobe: 'wardrobe', table: 'dining_table', dining_chair: 'dining_chair',
  }
  const results: DispatchResult[] = []
  for (const rawGroup of groups) {
    const group = record(rawGroup)
    const picks = record(group.assets)
    const current = scene()
    const zoneId = resolveRegion(buildWaypoints(current), region)
    const zone = current.zones.find((candidate) => candidate.id === zoneId)
    const xs = zone?.polygon.map((point) => point[0]) ?? []
    const ys = zone?.polygon.map((point) => point[1]) ?? []
    const bounds = zone && xs.length && ys.length
      ? { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) }
      : null
    const center = bounds ? { x: (bounds.minX + bounds.maxX) / 2, y: (bounds.minY + bounds.maxY) / 2 } : null
    const sofaKey = typeof picks.sofa === 'string' ? picks.sofa : ''
    const sofaAsset = assets().get(sofaKey)
    const seatingX = bounds ? Math.min(bounds.maxX - 1.2, bounds.minX + (sofaAsset?.dimensions.depth ?? 0.9) + 1.1) : 0
    const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))
    const seatingPose = (role: string, asset: WrightAsset, itemIndex: number, count: number) => {
      if (!bounds || !center || String(group.template ?? '') !== 'seating_group') return null
      const halfW = asset.dimensions.width / 2
      const halfD = asset.dimensions.depth / 2
      if (role === 'sofa') return { x: bounds.minX + halfD + 0.18, y: clamp(center.y, bounds.minY + halfW + 0.12, bounds.maxY - halfW - 0.12), rotation: 90 }
      if (role === 'rug') return { x: seatingX, y: center.y, rotation: 0 }
      if (role === 'coffee_table' || role === 'table') return { x: seatingX, y: center.y, rotation: 0 }
      if (role === 'armchair' || role === 'chair') {
        const spacing = Math.max(0.8, asset.dimensions.width + 0.12)
        const y = center.y + (itemIndex - (count - 1) / 2) * spacing
        return { x: clamp(seatingX + 1.35, bounds.minX + halfD + 0.12, bounds.maxX - halfD - 0.12), y: clamp(y, bounds.minY + halfW + 0.12, bounds.maxY - halfW - 0.12), rotation: 270 }
      }
      if (role === 'storage' || role === 'console') return { x: bounds.maxX - halfD - 0.18, y: clamp(center.y, bounds.minY + halfW + 0.12, bounds.maxY - halfW - 0.12), rotation: 270 }
      if (role === 'lamp' || role === 'lighting') return { x: bounds.minX + halfW + 0.18, y: bounds.maxY - halfD - 0.18, rotation: 135 }
      if (role === 'plant') return { x: bounds.minX + halfW + 0.18, y: bounds.minY + halfD + 0.18, rotation: 45 }
      return null
    }
    const roles = Object.keys(picks).length ? Object.entries(picks) : Object.entries(roleCategory).filter(([role]) => {
      const template = String(group.template ?? '')
      return template === 'seating_group' ? ['sofa', 'rug', 'coffee_table', 'chair', 'lamp', 'plant'].includes(role)
        : template === 'bed_wall' ? ['bed', 'nightstand', 'wardrobe'].includes(role)
        : template === 'dining_set' ? ['table', 'dining_chair'].includes(role)
        : ['lamp', 'plant'].includes(role)
    }).map(([role, category]) => [role, catalog.find((asset) => asset.category === category)?.key ?? ''])
    let index = 0
    for (const [role, key] of roles) {
      if (!key) continue
      const count = role === 'chair' || role === 'dining_chair' ? Math.min(6, Number(group.seats ?? 4)) : role === 'nightstand' ? 2 : 1
      for (let itemIndex = 0; itemIndex < count; itemIndex += 1) {
        const angle = (index / Math.max(1, roles.length)) * Math.PI * 2
        const asset = assets().get(String(key))
        const measured = asset ? seatingPose(role, asset, itemIndex, count) : null
        const calls = dispatchTools([{ name: 'place_object', arguments: {
          asset_key: key,
          at: measured ?? { ref: region, ...(index ? { x: undefined } : {}) },
          orientation: measured?.rotation ?? (angle * 180) / Math.PI + 180,
        } }], callbacks)
        results.push(...calls)
        index += 1
      }
    }
  }
  return results
}

export function dispatchTools(calls: ToolCall[], callbacks: ToolCallbacks = {}): DispatchResult[] {
  const results: DispatchResult[] = []
  for (const call of calls) {
    const a = call.arguments ?? {}
    try {
      const refusal = protectionRefusal(call, callbacks.protectedDecisionApproval === true)
      if (refusal) { results.push({ tool: call.name, ok: false, error: refusal }); continue }
      const current = scene()
      const registry = buildWaypoints(current)
      switch (call.name) {
        case 'set_wall_material': {
          const relation = typeof a.relation === 'string' ? a.relation as WallRelation : undefined
          const relativeTo = typeof a.relative_to === 'string' ? a.relative_to : undefined
          const wallId = resolveWall(registry, relation && relativeTo ? { relation, relativeTo } : { name: String(a.wall_waypoint ?? '') })
          const node = wallId ? nodeForSource(wallId, 'wall') : undefined
          if (!node) { results.push({ tool: call.name, ok: false, error: 'wall could not be resolved' }); break }
          const next = material(a.material_spec)
          const materialRef = ensureWrightSceneMaterial(next)
          useScene.getState().updateNode(node.id, { slots: { ...record((node as AnyNode & { slots?: unknown }).slots), interior: materialRef, exterior: materialRef }, metadata: mergeMeta(node, { material: next }) } as Partial<AnyNode>)
          results.push({ tool: call.name, ok: true, detail: `${node.name ?? wallId} → ${next.name}` })
          break
        }
        case 'set_floor_material': {
          const zoneId = resolveRegion(registry, String(a.zone_waypoint ?? ''))
          const slab = Object.values(useScene.getState().nodes).find((node) => node.type === 'slab' && String(wrightMeta(node).zoneId ?? wrightMeta(node).sourceId) === zoneId)
          if (!slab) { results.push({ tool: call.name, ok: false, error: 'room could not be resolved' }); break }
          const next = material(a.material_spec)
          useScene.getState().updateNode(slab.id, { slots: { surface: ensureWrightSceneMaterial(next) }, metadata: mergeMeta(slab, { material: next }) } as Partial<AnyNode>)
          results.push({ tool: call.name, ok: true, detail: `${zoneId} → ${next.name}` })
          break
        }
        case 'set_ceiling_material': {
          const zoneId = resolveRegion(registry, String(a.zone_waypoint ?? ''))
          const ceiling = Object.values(useScene.getState().nodes).find((node) => node.type === 'ceiling' && String(wrightMeta(node).zoneId ?? wrightMeta(node).sourceId) === zoneId)
          if (!ceiling) { results.push({ tool: call.name, ok: false, error: 'room ceiling could not be resolved' }); break }
          const next = material(a.material_spec)
          useScene.getState().updateNode(ceiling.id, { slots: { surface: ensureWrightSceneMaterial(next) }, metadata: mergeMeta(ceiling, { material: next }) } as Partial<AnyNode>)
          results.push({ tool: call.name, ok: true, detail: `${zoneId} ceiling → ${next.name}` })
          break
        }
        case 'set_room_type': {
          const zoneId = resolveRegion(registry, String(a.zone_waypoint ?? ''))
          const node = zoneId ? nodeForSource(zoneId, 'zone') : undefined
          if (!node) { results.push({ tool: call.name, ok: false, error: 'room could not be resolved' }); break }
          useScene.getState().updateNode(node.id, { metadata: mergeMeta(node, { category: String(a.type ?? 'living') }) } as Partial<AnyNode>)
          results.push({ tool: call.name, ok: true, detail: `${node.name} → ${a.type}` })
          break
        }
        case 'create_zone': {
          const polygon = planPolygon(a.polygon)
          const holes = planHoles(a.holes)
          const parent = levelId()
          if (!polygon || holes == null || !parent) { results.push({ tool: call.name, ok: false, error: 'a valid polygon with at least 0.1 m² and an active level are required' }); break }
          const name = typeof a.name === 'string' && a.name.trim() ? a.name.trim() : 'New room'
          const category = typeof a.category === 'string' && a.category.trim() ? a.category.trim() : 'living'
          const floor = material(a.floor_material)
          const ceilingFinish = material(a.ceiling_material)
          const ceilingHeight = typeof a.ceiling_height === 'number' && Number.isFinite(a.ceiling_height) ? Math.max(0.2, a.ceiling_height) : 2.7
          const zoneId = uniqueId('zone')
          const slabId = uniqueId('slab')
          const ceilingId = uniqueId('ceiling')
          const pascalPolygon = polygon.map(toPascalPlan)
          const zone = PascalZone.parse({
            id: zoneId, name, parentId: parent, polygon: pascalPolygon,
            spaceRole: 'room', ceilingHeight, floorFinish: floor.name, ceilingFinish: ceilingFinish.name,
            metadata: cleanJson({ wright: { sourceId: zoneId, kind: 'zone', category, floorMaterial: floor, ceiling: ceilingFinish } }),
          }) as AnyNode
          const slab = PascalSlab.parse({
            id: slabId, name: `${name} floor`, parentId: parent, polygon: pascalPolygon,
            holes: holes.map((hole) => hole.map(toPascalPlan)), elevation: 0.05, thickness: 0.05,
            slots: { surface: ensureWrightSceneMaterial(floor) },
            metadata: cleanJson({ wright: { sourceId: slabId, kind: 'floor', zoneId, material: floor } }),
          }) as AnyNode
          const ceiling = PascalCeiling.parse({
            id: ceilingId, name: `${name} ceiling`, parentId: parent, polygon: pascalPolygon,
            holes: holes.map((hole) => hole.map(toPascalPlan)), height: ceilingHeight,
            slots: { surface: ensureWrightSceneMaterial(ceilingFinish) },
            metadata: cleanJson({ wright: { sourceId: ceilingId, kind: 'ceiling', zoneId, material: ceilingFinish } }),
          }) as AnyNode
          useScene.getState().createNode(zone, parent)
          useScene.getState().createNode(slab, parent)
          useScene.getState().createNode(ceiling, parent)
          results.push({ tool: call.name, ok: true, detail: `${name} · ${polygonArea(polygon).toFixed(1)} m² with floor and ceiling` })
          break
        }
        case 'update_zone': {
          const zoneId = resolveRegion(registry, String(a.zone_waypoint ?? ''))
          const zone = zoneId ? nodeForSource(zoneId, 'zone') : undefined
          const polygon = a.polygon == null ? null : planPolygon(a.polygon)
          const holes = a.holes == null ? null : planHoles(a.holes)
          if (!zone || (a.polygon != null && !polygon) || (a.holes != null && holes == null)) {
            results.push({ tool: call.name, ok: false, error: 'room or replacement polygon/holes could not be resolved' }); break
          }
          const source = sourceId(zone)
          const surfaces = zoneSurfaces(source)
          const patch: Record<string, unknown> = {}
          if (typeof a.name === 'string' && a.name.trim()) patch.name = a.name.trim()
          if (polygon) patch.polygon = polygon.map(toPascalPlan)
          if (typeof a.ceiling_height === 'number' && Number.isFinite(a.ceiling_height)) patch.ceilingHeight = Math.max(0.2, a.ceiling_height)
          const metadataPatch = typeof a.category === 'string' && a.category.trim() ? { category: a.category.trim() } : {}
          patch.metadata = mergeMeta(zone, metadataPatch)
          useScene.getState().updateNode(zone.id, patch as Partial<AnyNode>)
          for (const surface of [surfaces.slab, surfaces.ceiling].filter(Boolean) as AnyNode[]) {
            const surfacePatch: Record<string, unknown> = {}
            if (polygon) surfacePatch.polygon = polygon.map(toPascalPlan)
            if (holes) surfacePatch.holes = holes.map((hole) => hole.map(toPascalPlan))
            if (surface.type === 'ceiling' && typeof a.ceiling_height === 'number' && Number.isFinite(a.ceiling_height)) surfacePatch.height = Math.max(0.2, a.ceiling_height)
            if (typeof patch.name === 'string') surfacePatch.name = `${patch.name} ${surface.type === 'slab' ? 'floor' : 'ceiling'}`
            useScene.getState().updateNode(surface.id, surfacePatch as Partial<AnyNode>)
          }
          results.push({ tool: call.name, ok: true, detail: `updated ${String(patch.name ?? zone.name ?? source)}` })
          break
        }
        case 'delete_zone': {
          const zoneId = resolveRegion(registry, String(a.zone_waypoint ?? ''))
          const zone = zoneId ? nodeForSource(zoneId, 'zone') : undefined
          if (!zone) { results.push({ tool: call.name, ok: false, error: 'room could not be resolved' }); break }
          const surfaces = zoneSurfaces(sourceId(zone))
          const ids = [zone.id, surfaces.slab?.id, surfaces.ceiling?.id].filter(Boolean) as AnyNodeId[]
          useScene.getState().deleteNodes(ids)
          results.push({ tool: call.name, ok: true, detail: `removed ${zone.name ?? sourceId(zone)} room envelope; walls and placed items were preserved` })
          break
        }
        case 'create_slab': {
          const polygon = planPolygon(a.polygon)
          const holes = planHoles(a.holes)
          const parent = levelId()
          if (!polygon || holes == null || !parent) { results.push({ tool: call.name, ok: false, error: 'a valid slab polygon and active level are required' }); break }
          const finish = material(a.material_spec)
          const nodeId = uniqueId('slab')
          const node = PascalSlab.parse({
            id: nodeId, name: typeof a.name === 'string' && a.name.trim() ? a.name.trim() : 'New slab', parentId: parent,
            polygon: polygon.map(toPascalPlan), holes: holes.map((hole) => hole.map(toPascalPlan)),
            elevation: typeof a.elevation === 'number' && Number.isFinite(a.elevation) ? a.elevation : 0.05,
            thickness: typeof a.thickness === 'number' && Number.isFinite(a.thickness) ? Math.max(0.02, a.thickness) : 0.15,
            slots: { surface: ensureWrightSceneMaterial(finish) },
            metadata: cleanJson({ wright: { sourceId: nodeId, kind: 'slab', material: finish } }),
          }) as AnyNode
          useScene.getState().createNode(node, parent)
          results.push({ tool: call.name, ok: true, detail: `${node.name} · ${polygonArea(polygon).toFixed(1)} m²` })
          break
        }
        case 'update_slab': {
          const node = findSurface(String(a.slab_ref ?? ''), 'slab')
          const polygon = a.polygon == null ? null : planPolygon(a.polygon)
          const holes = a.holes == null ? null : planHoles(a.holes)
          if (!node || (a.polygon != null && !polygon) || (a.holes != null && holes == null)) { results.push({ tool: call.name, ok: false, error: 'slab or replacement geometry could not be resolved' }); break }
          const patch: Record<string, unknown> = {}
          if (polygon) patch.polygon = polygon.map(toPascalPlan)
          if (holes) patch.holes = holes.map((hole) => hole.map(toPascalPlan))
          if (typeof a.elevation === 'number' && Number.isFinite(a.elevation)) patch.elevation = a.elevation
          if (typeof a.thickness === 'number' && Number.isFinite(a.thickness)) patch.thickness = Math.max(0.02, a.thickness)
          if (a.material_spec != null) { const finish = material(a.material_spec); patch.slots = { surface: ensureWrightSceneMaterial(finish) }; patch.metadata = mergeMeta(node, { material: finish }) }
          if (typeof a.name === 'string' && a.name.trim()) patch.name = a.name.trim()
          useScene.getState().updateNode(node.id, patch as Partial<AnyNode>)
          results.push({ tool: call.name, ok: true, detail: `updated ${String(patch.name ?? node.name ?? sourceId(node))}` })
          break
        }
        case 'delete_slab': {
          const node = findSurface(String(a.slab_ref ?? ''), 'slab')
          if (!node) { results.push({ tool: call.name, ok: false, error: 'slab could not be resolved' }); break }
          useScene.getState().deleteNode(node.id)
          results.push({ tool: call.name, ok: true, detail: `removed ${node.name ?? sourceId(node)}` })
          break
        }
        case 'create_ceiling': {
          const polygon = planPolygon(a.polygon)
          const holes = planHoles(a.holes)
          const parent = levelId()
          if (!polygon || holes == null || !parent) { results.push({ tool: call.name, ok: false, error: 'a valid ceiling polygon and active level are required' }); break }
          const finish = material(a.material_spec)
          const nodeId = uniqueId('ceiling')
          const node = PascalCeiling.parse({
            id: nodeId, name: typeof a.name === 'string' && a.name.trim() ? a.name.trim() : 'New ceiling', parentId: parent,
            polygon: polygon.map(toPascalPlan), holes: holes.map((hole) => hole.map(toPascalPlan)),
            ...(typeof a.height === 'number' && Number.isFinite(a.height) ? { height: Math.max(0.2, a.height) } : {}),
            slots: { surface: ensureWrightSceneMaterial(finish) },
            metadata: cleanJson({ wright: { sourceId: nodeId, kind: 'ceiling', material: finish } }),
          }) as AnyNode
          useScene.getState().createNode(node, parent)
          results.push({ tool: call.name, ok: true, detail: `${node.name} · ${polygonArea(polygon).toFixed(1)} m²` })
          break
        }
        case 'update_ceiling': {
          const node = findSurface(String(a.ceiling_ref ?? ''), 'ceiling')
          const polygon = a.polygon == null ? null : planPolygon(a.polygon)
          const holes = a.holes == null ? null : planHoles(a.holes)
          if (!node || (a.polygon != null && !polygon) || (a.holes != null && holes == null)) { results.push({ tool: call.name, ok: false, error: 'ceiling or replacement geometry could not be resolved' }); break }
          const patch: Record<string, unknown> = {}
          if (polygon) patch.polygon = polygon.map(toPascalPlan)
          if (holes) patch.holes = holes.map((hole) => hole.map(toPascalPlan))
          if (typeof a.height === 'number' && Number.isFinite(a.height)) patch.height = Math.max(0.2, a.height)
          if (a.material_spec != null) { const finish = material(a.material_spec); patch.slots = { surface: ensureWrightSceneMaterial(finish) }; patch.metadata = mergeMeta(node, { material: finish }) }
          if (typeof a.name === 'string' && a.name.trim()) patch.name = a.name.trim()
          useScene.getState().updateNode(node.id, patch as Partial<AnyNode>)
          results.push({ tool: call.name, ok: true, detail: `updated ${String(patch.name ?? node.name ?? sourceId(node))}` })
          break
        }
        case 'delete_ceiling': {
          const node = findSurface(String(a.ceiling_ref ?? ''), 'ceiling')
          if (!node) { results.push({ tool: call.name, ok: false, error: 'ceiling could not be resolved' }); break }
          useScene.getState().deleteNode(node.id)
          results.push({ tool: call.name, ok: true, detail: `removed ${node.name ?? sourceId(node)}` })
          break
        }
        case 'create_wall': {
          const start = Array.isArray(a.start) && a.start.length === 2 ? a.start.map(Number) as Vec2 : null
          const end = Array.isArray(a.end) && a.end.length === 2 ? a.end.map(Number) as Vec2 : null
          if (!start || !end || [...start, ...end].some((value) => !Number.isFinite(value)) || Math.hypot(end[0] - start[0], end[1] - start[1]) < 0.1) {
            results.push({ tool: call.name, ok: false, error: 'start and end must be distinct finite [x,y] metre coordinates' }); break
          }
          const parent = levelId()
          if (!parent) { results.push({ tool: call.name, ok: false, error: 'scene has no active level' }); break }
          const nodeId = uniqueId('wall')
          const exterior = a.exterior === true
          const height = Number.isFinite(Number(a.height)) ? Math.max(0.2, Number(a.height)) : 2.7
          const thickness = Number.isFinite(Number(a.thickness)) ? Math.max(0.05, Number(a.thickness)) : exterior ? 0.25 : 0.15
          const finish: Material = { name: 'white plaster', color: '#eeeae2' }
          const node = PascalWall.parse({
            id: nodeId,
            name: typeof a.name === 'string' && a.name.trim() ? a.name.trim() : 'New wall',
            parentId: parent,
            children: [],
            start: toPascalPlan(start),
            end: toPascalPlan(end),
            height,
            thickness,
            frontSide: 'interior',
            backSide: exterior ? 'exterior' : 'interior',
            slots: { interior: ensureWrightSceneMaterial(finish), exterior: ensureWrightSceneMaterial(finish) },
            metadata: cleanJson({
              wright: {
                sourceId: nodeId,
                kind: 'wall',
                exterior,
                ...(typeof a.name === 'string' && a.name.trim() ? { semantic: a.name.trim() } : {}),
                material: finish,
              },
            }),
          }) as AnyNode
          useScene.getState().createNode(node, parent)
          results.push({ tool: call.name, ok: true, detail: `${node.name} · ${Math.hypot(end[0] - start[0], end[1] - start[1]).toFixed(2)} m` })
          break
        }
        case 'move_wall': {
          const wallId = resolveWall(registry, { name: String(a.wall_waypoint ?? '') })
          const node = wallId ? nodeForSource(wallId, 'wall') : undefined
          const by = Array.isArray(a.by) && a.by.length === 2 ? a.by.map(Number) as Vec2 : null
          if (!node || node.type !== 'wall' || !by || by.some((value) => !Number.isFinite(value))) {
            results.push({ tool: call.name, ok: false, error: 'wall and finite [dx,dy] offset are required' }); break
          }
          const wall = node as AnyNode & { start: Vec2; end: Vec2 }
          const delta = toPascalPlan(by)
          useScene.getState().updateNode(node.id, {
            start: [wall.start[0] + delta[0], wall.start[1] + delta[1]],
            end: [wall.end[0] + delta[0], wall.end[1] + delta[1]],
          } as Partial<AnyNode>)
          results.push({ tool: call.name, ok: true, detail: `moved ${node.name ?? wallId} by ${by.join(',')} m` })
          break
        }
        case 'resize_wall': {
          const wallId = resolveWall(registry, { name: String(a.wall_waypoint ?? '') })
          const node = wallId ? nodeForSource(wallId, 'wall') : undefined
          if (!node || node.type !== 'wall') { results.push({ tool: call.name, ok: false, error: 'wall could not be resolved' }); break }
          const wall = node as AnyNode & { start: Vec2; end: Vec2; height?: number; thickness?: number }
          const start = Array.isArray(a.start) && a.start.length === 2 ? toPascalPlan(a.start.map(Number) as Vec2) : wall.start
          const end = Array.isArray(a.end) && a.end.length === 2 ? toPascalPlan(a.end.map(Number) as Vec2) : wall.end
          if ([...start, ...end].some((value) => !Number.isFinite(value)) || Math.hypot(end[0] - start[0], end[1] - start[1]) < 0.1) {
            results.push({ tool: call.name, ok: false, error: 'resized wall must retain a finite length of at least 0.1 m' }); break
          }
          const patch: Record<string, unknown> = { start, end }
          if (a.height != null) patch.height = Math.max(0.2, Number(a.height))
          if (a.thickness != null) patch.thickness = Math.max(0.05, Number(a.thickness))
          useScene.getState().updateNode(node.id, patch as Partial<AnyNode>)
          const length = Math.hypot(end[0] - start[0], end[1] - start[1])
          for (const child of Object.values(useScene.getState().nodes)) {
            if ((child.type !== 'door' && child.type !== 'window') || child.parentId !== node.id) continue
            const opening = child as AnyNode & { position: [number, number, number]; width: number }
            useScene.getState().updateNode(child.id, { position: [Math.max(opening.width / 2, Math.min(length - opening.width / 2, opening.position[0])), opening.position[1], opening.position[2]] } as Partial<AnyNode>)
          }
          results.push({ tool: call.name, ok: true, detail: `resized ${node.name ?? wallId} to ${length.toFixed(2)} m` })
          break
        }
        case 'join_walls': {
          const firstId = resolveWall(registry, { name: String(a.wall_a ?? '') })
          const secondId = resolveWall(registry, { name: String(a.wall_b ?? '') })
          const first = firstId ? nodeForSource(firstId, 'wall') : undefined
          const second = secondId ? nodeForSource(secondId, 'wall') : undefined
          if (!first || first.type !== 'wall' || !second || second.type !== 'wall' || first.id === second.id) {
            results.push({ tool: call.name, ok: false, error: 'two distinct walls must resolve' }); break
          }
          const firstWall = first as AnyNode & { start: Vec2; end: Vec2 }
          const secondWall = second as AnyNode & { start: Vec2; end: Vec2 }
          const endpointA = a.endpoint_a === 'start' ? 'start' : 'end'
          const endpointB = a.endpoint_b === 'start' ? 'start' : 'end'
          const target = secondWall[endpointB]
          const other = endpointA === 'start' ? firstWall.end : firstWall.start
          if (Math.hypot(target[0] - other[0], target[1] - other[1]) < 0.1) {
            results.push({ tool: call.name, ok: false, error: 'joining would collapse the first wall' }); break
          }
          useScene.getState().updateNode(first.id, { [endpointA]: [...target] } as Partial<AnyNode>)
          results.push({ tool: call.name, ok: true, detail: `joined ${first.name ?? firstId} ${endpointA} to ${second.name ?? secondId} ${endpointB}` })
          break
        }
        case 'delete_wall': {
          const wallId = resolveWall(registry, { name: String(a.wall_waypoint ?? '') })
          const node = wallId ? nodeForSource(wallId, 'wall') : undefined
          if (!node) { results.push({ tool: call.name, ok: false, error: 'wall could not be resolved' }); break }
          useScene.getState().deleteNode(node.id)
          results.push({ tool: call.name, ok: true, detail: `removed ${node.name ?? wallId} and hosted openings` })
          break
        }
        case 'add_opening': {
          const wallId = resolveWall(registry, { name: String(a.wall_waypoint ?? '') })
            ?? (a.relation && a.relative_to ? resolveWall(registry, { relation: String(a.relation) as WallRelation, relativeTo: String(a.relative_to) }) : null)
          const wallNode = wallId ? nodeForSource(wallId, 'wall') : undefined
          const wall = current.walls.find((candidate) => candidate.id === wallId)
          if (!wallNode || !wall) { results.push({ tool: call.name, ok: false, error: 'wall could not be resolved' }); break }
          const type = a.type === 'door' ? 'door' : 'window'
          const width = typeof a.width === 'number' ? a.width : type === 'door' ? 0.9 : 1.2
          const height = typeof a.height === 'number' ? a.height : type === 'door' ? 2.1 : 1.4
          const sill = type === 'window' ? Number(a.sill ?? 0.9) : 0
          const length = wallLength(wall)
          const t = typeof a.position === 'number' ? a.position : freeOpeningPosition(wall, current.openings, width)
          if (t == null || !Number.isFinite(height) || !Number.isFinite(sill) || height < 0.3 || sill < 0 || sill + height > wall.height || !openingFits(wall, current.openings, { width, position: t })) {
            results.push({ tool: call.name, ok: false, error: `the ${type} does not fit this wall clear of its ends and other openings` }); break
          }
          const nodeId = uniqueId(type)
          const common = {
            id: nodeId, parentId: wallNode.id, wallId: wallNode.id, width, height,
            position: [t * length, type === 'window' ? sill + height / 2 : height / 2, 0],
            rotation: [0, 0, 0], metadata: cleanJson({ wright: { sourceId: nodeId, kind: type, ...(type === 'window' ? { sill } : {}) } }),
          }
          const node = (type === 'door' ? PascalDoor.parse(common) : PascalWindow.parse(common)) as AnyNode
          useScene.getState().createNode(node, wallNode.id)
          results.push({ tool: call.name, ok: true, detail: `added ${type}` })
          break
        }
        case 'move_opening':
        case 'resize_opening':
        case 'remove_opening': {
          const wallId = resolveWall(registry, { name: String(a.wall_waypoint ?? '') })
            ?? (a.relation && a.relative_to ? resolveWall(registry, { relation: String(a.relation) as WallRelation, relativeTo: String(a.relative_to) }) : null)
          const wallNode = wallId ? nodeForSource(wallId, 'wall') : undefined
          const type = a.opening_type === 'door' || a.opening_type === 'window' ? a.opening_type : undefined
          const openingNodes = Object.values(useScene.getState().nodes).filter((node) => (!type || node.type === type) && (node.type === 'door' || node.type === 'window') && (node.parentId === wallNode?.id || (node as AnyNode & { wallId?: string }).wallId === wallNode?.id)).sort((first, second) => {
            const aPosition = (first as AnyNode & { position: [number, number, number] }).position[0]
            const bPosition = (second as AnyNode & { position: [number, number, number] }).position[0]
            return aPosition - bPosition
          })
          const target = openingNodes[Number(a.index ?? 0)]
          if (!target) { results.push({ tool: call.name, ok: false, error: 'opening not found' }); break }
          if (call.name === 'remove_opening') useScene.getState().deleteNode(target.id)
          else {
            const opening = target as AnyNode & { position: [number, number, number]; width: number; height: number }
            const width = typeof a.width === 'number' ? a.width : opening.width
            const height = typeof a.height === 'number' ? a.height : opening.height
            const wall = current.walls.find((candidate) => candidate.id === wallId)
            const length = wall ? wallLength(wall) : 1
            const t = call.name === 'move_opening' && typeof a.position === 'number' ? a.position : opening.position[0] / length
            const sill = target.type === 'window' ? Number(a.sill ?? wrightMeta(target).sill ?? Math.max(0, opening.position[1] - opening.height / 2)) : 0
            if (!wall || !Number.isFinite(height) || !Number.isFinite(sill) || height < 0.3 || sill < 0 || sill + height > wall.height || !openingFits(wall, current.openings, { width, position: t }, sourceId(target))) {
              results.push({ tool: call.name, ok: false, error: 'the opening would collide with a wall end or another opening' }); break
            }
            useScene.getState().updateNode(target.id, { width, height, position: [t * length, target.type === 'window' ? sill + height / 2 : height / 2, 0], metadata: mergeMeta(target, target.type === 'window' ? { sill } : {}) } as Partial<AnyNode>)
          }
          results.push({ tool: call.name, ok: true, detail: `${call.name.replaceAll('_', ' ')} complete` })
          break
        }
        case 'place_object': {
          const asset = assets().get(String(a.asset_key ?? ''))
          if (!asset) { results.push({ tool: call.name, ok: false, error: `asset '${a.asset_key}' is not in the Wright catalog` }); break }
          const pose = parsePose(a, asset.dimensions.width, asset.dimensions.depth, registry)
          if ('error' in pose) { results.push({ tool: call.name, ok: false, error: pose.error }); break }
          const node = createItem(asset, pose.position, pose.heading)
          const parent = levelId()
          if (!parent) throw new Error('scene has no level')
          useScene.getState().createNode(node, parent)
          results.push({ tool: call.name, ok: true, detail: `${asset.name} ${pose.label}` })
          break
        }
        case 'move_object': {
          const target = findItem(String(a.item_ref ?? a.item_id ?? ''))
          if (!target || target.type !== 'item') { results.push({ tool: call.name, ok: false, error: 'item not found' }); break }
          if (isRetained(target) && !callbacks.protectedDecisionApproval) { results.push({ tool: call.name, ok: false, error: retainedError(target) }); break }
          const item = target as AnyNode & { position: [number, number, number]; rotation: [number, number, number]; asset: { dimensions: [number, number, number] } }
          const by = Array.isArray(a.by) && a.by.length === 2 ? a.by.map(Number) as [number, number] : null
          let position: Vec2
          let heading = pascalHeadingToWright(item.rotation[1])
          if (by) position = [item.position[0] + by[0], -item.position[2] + by[1]]
          else {
            const pose = parsePose(a, item.asset.dimensions[0], item.asset.dimensions[2], registry)
            if ('error' in pose) { results.push({ tool: call.name, ok: false, error: pose.error }); break }
            position = pose.position
            heading = pose.heading
          }
          useScene.getState().updateNode(target.id, { position: [position[0], item.position[1], -position[1]], rotation: [0, wrightHeadingToPascal(heading), 0] } as Partial<AnyNode>)
          results.push({ tool: call.name, ok: true, detail: `moved ${target.name ?? sourceId(target)}` })
          break
        }
        case 'rotate_object': {
          const target = findItem(String(a.item_ref ?? a.item_id ?? a.target ?? ''))
          if (!target || target.type !== 'item') { results.push({ tool: call.name, ok: false, error: 'item not found' }); break }
          if (isRetained(target) && !callbacks.protectedDecisionApproval) { results.push({ tool: call.name, ok: false, error: retainedError(target) }); break }
          const item = target as AnyNode & { position: [number, number, number]; rotation: [number, number, number] }
          const before = pascalHeadingToWright(item.rotation[1])
          let heading = typeof a.to_degrees === 'number' ? a.to_degrees : before + Number(a.degrees ?? 90)
          if (typeof a.face === 'string') {
            const destination = pointForRef(a.face, current, registry)
            if (!destination) { results.push({ tool: call.name, ok: false, error: `cannot resolve ${a.face}` }); break }
            heading = (Math.atan2(destination[0] - item.position[0], destination[1] + item.position[2]) * 180) / Math.PI
          }
          useScene.getState().updateNode(target.id, { rotation: [0, wrightHeadingToPascal(heading), 0] } as Partial<AnyNode>)
          results.push({ tool: call.name, ok: true, detail: `rotated ${target.name ?? sourceId(target)}` })
          break
        }
        case 'move_group': {
          const refs = Array.isArray(a.item_refs) ? a.item_refs.map(String) : []
          const by = Array.isArray(a.by) && a.by.length === 2 ? a.by.map(Number) as [number, number] : null
          const targets = refs.map(findItem).filter(Boolean) as AnyNode[]
          if (!by || !targets.length) { results.push({ tool: call.name, ok: false, error: 'move_group needs matching item_refs and by' }); break }
          const kept = targets.find(isRetained)
          if (kept && !callbacks.protectedDecisionApproval) { results.push({ tool: call.name, ok: false, error: retainedError(kept) }); break }
          for (const target of targets) {
            const item = target as AnyNode & { position: [number, number, number] }
            useScene.getState().updateNode(target.id, { position: [item.position[0] + by[0], item.position[1], item.position[2] - by[1]] } as Partial<AnyNode>)
          }
          results.push({ tool: call.name, ok: true, detail: `moved ${targets.length} items` })
          break
        }
        case 'delete_object': {
          const target = findItem(String(a.item_ref ?? a.item_id ?? ''))
          if (!target) { results.push({ tool: call.name, ok: false, error: 'item not found' }); break }
          if (isRetained(target)) { results.push({ tool: call.name, ok: false, error: retainedError(target) }); break }
          useScene.getState().deleteNode(target.id)
          results.push({ tool: call.name, ok: true, detail: `removed ${target.name ?? sourceId(target)}` })
          break
        }
        case 'swap_object': {
          const target = findItem(String(a.item_ref ?? a.item_id ?? ''))
          const asset = assets().get(String(a.new_asset_key ?? ''))
          if (!target || target.type !== 'item' || !asset) { results.push({ tool: call.name, ok: false, error: 'item or replacement asset not found' }); break }
          if (isRetained(target) && !callbacks.protectedDecisionApproval) { results.push({ tool: call.name, ok: false, error: retainedError(target) }); break }
          const item = target as AnyNode & { position: [number, number, number]; rotation: [number, number, number]; asset: unknown }
          const fresh = createItem(asset, [item.position[0], -item.position[2]], pascalHeadingToWright(item.rotation[1])) as AnyNode & { asset: unknown }
          useScene.getState().updateNode(target.id, { name: asset.name, asset: fresh.asset, metadata: mergeMeta(target, { assetKey: asset.key, product: wrightMeta(fresh).product }) } as Partial<AnyNode>)
          results.push({ tool: call.name, ok: true, detail: `swapped to ${asset.name}` })
          break
        }
        case 'duplicate_object': {
          const target = findItem(String(a.item_ref ?? a.item_id ?? ''))
          if (!target || target.type !== 'item') { results.push({ tool: call.name, ok: false, error: 'item not found' }); break }
          const item = target as AnyNode & { position: [number, number, number]; rotation: [number, number, number]; asset: { id: string; dimensions: [number, number, number] } }
          const asset = assets().get(String(wrightMeta(target).assetKey ?? item.asset.id))
          if (!asset) { results.push({ tool: call.name, ok: false, error: 'source asset not in catalog' }); break }
          let position: Vec2 = [item.position[0] + item.asset.dimensions[0] + 0.15, -item.position[2]]
          let heading = pascalHeadingToWright(item.rotation[1])
          if (a.at != null) {
            const pose = parsePose(a, item.asset.dimensions[0], item.asset.dimensions[2], registry)
            if ('error' in pose) { results.push({ tool: call.name, ok: false, error: pose.error }); break }
            position = pose.position; heading = pose.heading
          }
          const copy = createItem(asset, position, heading, item.position[1], target)
          useScene.getState().createNode(copy, levelId() ?? undefined)
          results.push({ tool: call.name, ok: true, detail: `duplicated ${target.name ?? sourceId(target)}` })
          break
        }
        case 'scale_object': {
          const target = findItem(String(a.item_ref ?? a.item_id ?? ''))
          if (!target || target.type !== 'item') { results.push({ tool: call.name, ok: false, error: 'item not found' }); break }
          if (isRetained(target) && !callbacks.protectedDecisionApproval) { results.push({ tool: call.name, ok: false, error: retainedError(target) }); break }
          const factor = Number(a.factor)
          if (!Number.isFinite(factor) || factor < 0.25 || factor > 4) { results.push({ tool: call.name, ok: false, error: 'scale factor must be 0.25–4' }); break }
          const item = target as AnyNode & { scale: [number, number, number] }
          useScene.getState().updateNode(target.id, { scale: item.scale.map((value) => value * factor) as [number, number, number] } as Partial<AnyNode>)
          results.push({ tool: call.name, ok: true, detail: `scaled ${target.name ?? sourceId(target)} ×${factor}` })
          break
        }
        case 'clear_region': {
          const zoneId = resolveRegion(registry, String(a.region ?? a.zone_waypoint ?? ''))
          const zone = current.zones.find((candidate) => candidate.id === zoneId)
          if (!zone) { results.push({ tool: call.name, ok: false, error: 'room not found' }); break }
          const roomNodes = current.items.filter((item) => zoneContains(zone, item.position)).map((item) => nodeForSource(item.id, 'item')).filter(Boolean) as AnyNode[]
          const targets = roomNodes.filter((node) => !isRetained(node))
          const kept = roomNodes.length - targets.length
          useScene.getState().deleteNodes(targets.map((node) => node.id))
          results.push({ tool: call.name, ok: true, detail: `cleared ${targets.length} items from ${zone.name}${kept ? `; kept ${kept} retained` : ''}` })
          break
        }
        case 'set_item_retained': {
          const target = findItem(String(a.item_ref ?? a.item_id ?? ''))
          if (!target || target.type !== 'item') { results.push({ tool: call.name, ok: false, error: 'item not found' }); break }
          const retained = a.retained !== false
          useScene.getState().updateNode(target.id, { metadata: mergeMeta(target, { retained }) } as Partial<AnyNode>)
          results.push({ tool: call.name, ok: true, detail: `${target.name ?? sourceId(target)} ${retained ? 'will be kept' : 'can now be changed'}` })
          break
        }
        case 'furnish_room': {
          const nested = furnishGroups(String(a.region ?? a.zone_waypoint ?? ''), Array.isArray(a.groups) ? a.groups : [], callbacks)
          const good = nested.filter((result) => result.ok)
          results.push({ tool: call.name, ok: good.length > 0, detail: `placed ${good.length} furnishings`, error: good.length ? undefined : nested[0]?.error ?? 'no furnishings placed' })
          break
        }
        case 'design_apartment': {
          const palette = record(a.palette)
          const wallMaterial = record(palette.walls)
          const floorMaterial = record(palette.floors)
          if (Object.keys(wallMaterial).length) for (const wall of current.walls) dispatchTools([{ name: 'set_wall_material', arguments: { wall_waypoint: `wall:${wall.id}`, material_spec: wallMaterial } }], callbacks)
          if (Object.keys(floorMaterial).length) for (const zone of current.zones) dispatchTools([{ name: 'set_floor_material', arguments: { zone_waypoint: `region:${zone.id}`, material_spec: floorMaterial } }], callbacks)
          let placed = 0
          for (const room of Array.isArray(a.rooms) ? a.rooms : []) {
            const spec = record(room)
            placed += furnishGroups(String(spec.region ?? ''), Array.isArray(spec.groups) ? spec.groups : [], callbacks).filter((result) => result.ok).length
          }
          results.push({ tool: call.name, ok: placed > 0 || Object.keys(wallMaterial).length > 0 || Object.keys(floorMaterial).length > 0, detail: `applied palette and placed ${placed} items` })
          break
        }
        case 'layout_kitchen': {
          const zoneRef = String(a.zone_waypoint ?? 'region:kitchen')
          const cabinets = catalog.filter((asset) => /cabinet|base_unit|wall_unit|sink/.test(`${asset.category} ${asset.key}`)).slice(0, 6)
          const nested = cabinets.flatMap((asset, index) => dispatchTools([{ name: 'place_object', arguments: { asset_key: asset.key, at: { ref: zoneRef, relation: undefined }, orientation: index % 2 ? 90 : 0 } }], callbacks))
          results.push({ tool: call.name, ok: nested.some((result) => result.ok), detail: `placed ${nested.filter((result) => result.ok).length} kitchen units`, error: nested.length ? undefined : 'no kitchen assets in catalog' })
          break
        }
        case 'annotate_construction': {
          const kind = String(a.kind ?? '') as AnnotationKind
          if (!(kind in annotationHeights)) { results.push({ tool: call.name, ok: false, error: `unknown annotation ${kind}` }); break }
          const annotation = annotationAt(kind, a.at, typeof a.note === 'string' ? a.note : undefined)
          const node = annotation ? createAnnotation(annotation) : null
          if (!node) { results.push({ tool: call.name, ok: false, error: 'annotation location could not be resolved' }); break }
          useScene.getState().createNode(node, levelId() ?? undefined)
          results.push({ tool: call.name, ok: true, detail: `${kind.replaceAll('_', ' ')} added${kind === 'remove_wall' ? ' · structural verification required' : ''}` })
          break
        }
        case 'remove_annotation': {
          const ref = String(a.annotation_ref ?? a.annotation_id ?? '')
          const annotations = Object.values(useScene.getState().nodes).filter((node) => wrightMeta(node).kind === 'annotation')
          const target = annotations.find((node) => sourceId(node) === ref) ?? [...annotations].reverse().find((node) => record(wrightMeta(node).annotation).kind === ref) ?? annotations.at(-1)
          if (!target) { results.push({ tool: call.name, ok: false, error: 'annotation not found' }); break }
          useScene.getState().deleteNode(target.id)
          results.push({ tool: call.name, ok: true, detail: 'annotation removed' })
          break
        }
        case 'design_services': {
          let count = 0
          for (const zone of current.zones) {
            const hasExterior = current.walls.some((wall) => wall.exterior && zone.polygon.some((point) => Math.hypot(point[0] - wall.start[0], point[1] - wall.start[1]) < 0.08))
            const needs = servicesFor(zone.category, polygonArea(zone.polygon), hasExterior)
            for (const need of needs) for (let index = 0; index < need.count; index += 1) {
              const outcome = dispatchTools([{ name: 'annotate_construction', arguments: { kind: need.kind, at: { ref: `region:${zone.id}`, align: (index + 1) / (need.count + 1) }, note: need.why } }], callbacks)
              if (outcome[0]?.ok) count += 1
            }
          }
          results.push({ tool: call.name, ok: count > 0, detail: `${count} service points added`, error: count ? undefined : 'no service points could be placed' })
          break
        }
        case 'measure': {
          const from = pointForRef(String(a.from ?? ''), current, registry)
          const to = pointForRef(String(a.to ?? ''), current, registry)
          if (!from || !to) { results.push({ tool: call.name, ok: false, error: 'both measurement targets must resolve' }); break }
          results.push({ tool: call.name, ok: true, detail: `${Math.hypot(to[0] - from[0], to[1] - from[1]).toFixed(2)} m centre-to-centre` })
          break
        }
        case 'set_lighting': setSceneMetadata({ lighting: String(a.preset) }); results.push({ tool: call.name, ok: true, detail: String(a.preset) }); break
        case 'set_lighting_intensity': {
          const level = Math.max(0, Math.min(1, Number(a.level)))
          setSceneMetadata({ lightingIntensity: level }); results.push({ tool: call.name, ok: Number.isFinite(level), detail: `${Math.round(level * 100)}%` }); break
        }
        case 'set_time_of_day': {
          const hour = ((Number(a.hour) % 24) + 24) % 24
          setSceneMetadata({ timeOfDay: hour }); results.push({ tool: call.name, ok: Number.isFinite(hour), detail: `${hour.toFixed(0)}:00` }); break
        }
        case 'set_budget': {
          const amount = Number(a.amount_egp)
          const value = Number.isFinite(amount) && amount > 0 ? Math.round(amount) : null
          callbacks.onBudget?.(value)
          results.push({ tool: call.name, ok: Number.isFinite(amount), detail: value == null ? 'budget cleared' : `EGP ${value.toLocaleString()}` }); break
        }
        case 'apply_style_profile': {
          const profileId = String(a.profile_id ?? '')
          if (!profileId.trim()) { results.push({ tool: call.name, ok: false, error: 'profile_id is required' }); break }
          callbacks.onProfile?.(profileId)
          if (!callbacks.onProfile) localStorage.setItem('wright.pascal.profile', profileId)
          results.push({ tool: call.name, ok: true, detail: profileId }); break
        }
        case 'undo': {
          const n = Math.max(1, Number(a.n ?? 1)); for (let index = 0; index < n; index += 1) useScene.temporal.getState().undo()
          results.push({ tool: call.name, ok: true, detail: `undid ${n} step${n === 1 ? '' : 's'}` }); break
        }
        case 'redo': {
          const n = Math.max(1, Number(a.n ?? 1)); for (let index = 0; index < n; index += 1) useScene.temporal.getState().redo()
          results.push({ tool: call.name, ok: true, detail: `redid ${n} step${n === 1 ? '' : 's'}` }); break
        }
        case 'save_state': {
          const name = String(a.name ?? '').trim()
          if (!name) { results.push({ tool: call.name, ok: false, error: 'checkpoint name is required' }); break }
          const savedGraph = graph()
          callbacks.onCheckpoint?.(name, savedGraph)
          if (!callbacks.onCheckpoint) localStorage.setItem(`wright.pascal.checkpoint:${name}`, JSON.stringify(savedGraph))
          results.push({ tool: call.name, ok: true, detail: `saved ${name}` }); break
        }
        case 'restore_state': {
          const raw = localStorage.getItem(`wright.pascal.checkpoint:${String(a.name)}`)
          if (!raw) { results.push({ tool: call.name, ok: false, error: `no checkpoint ${a.name}` }); break }
          const saved = JSON.parse(raw) as SceneGraph
          useScene.getState().setScene(saved.nodes, saved.rootNodeIds, { collections: saved.collections, materials: saved.materials, installedPlugins: saved.installedPlugins })
          results.push({ tool: call.name, ok: true, detail: `restored ${a.name}` }); break
        }
        case 'peek_room': {
          const zoneId = resolveRegion(registry, String(a.region ?? ''))
          const zone = current.zones.find((candidate) => candidate.id === zoneId)
          if (!zone) { results.push({ tool: call.name, ok: false, error: 'room not found' }); break }
          callbacks.onLook?.(zone.id, zone.name); results.push({ tool: call.name, ok: true, detail: `looking at ${zone.name}`, lookedAtZone: zone.id }); break
        }
        case 'render_view': callbacks.onRender?.(typeof a.view_waypoint === 'string' ? a.view_waypoint : null); results.push({ tool: call.name, ok: true, detail: String(a.view_waypoint ?? 'current view'), renderViewWaypoint: typeof a.view_waypoint === 'string' ? a.view_waypoint : null }); break
        case 'query_region': {
          const match = queryRegion(registry, String(a.description ?? '')); results.push({ tool: call.name, ok: !!match, detail: match ?? undefined, error: match ? undefined : 'no region matched' }); break
        }
        case 'describe_scene': results.push({ tool: call.name, ok: true, detail: describeScene(current) }); break
        case 'list_scene': results.push({ tool: call.name, ok: true, detail: JSON.stringify({ zones: current.zones.map((zone) => zone.name), items: current.items.map((item) => `${item.id}:${item.assetKey}`), annotations: current.annotations?.map((annotation) => `${annotation.id}:${annotation.kind}`) }) }); break
        default: results.push({ tool: call.name, ok: false, error: `unknown tool: ${call.name}` })
      }
    } catch (error) {
      results.push({ tool: call.name, ok: false, error: error instanceof Error ? error.message : String(error) })
    }
  }
  return results
}

/**
 * Apply one resolver round as one Pascal history checkpoint. Tool handlers stay synchronous so
 * later calls in the round can read earlier results, while the user still gets a single Undo.
 * History tools keep their native behavior and are never wrapped in another checkpoint.
 */
export function dispatchToolsAsTurn(calls: ToolCall[], callbacks: ToolCallbacks = {}): DispatchResult[] {
  if (!calls.length || calls.some((call) => call.name === 'undo' || call.name === 'redo' || call.name === 'restore_state')) {
    return dispatchTools(calls, callbacks)
  }
  const temporal = useScene.temporal.getState()
  if (temporal.isTracking === false) return dispatchTools(calls, callbacks)

  const before = graph()
  temporal.pause()
  try {
    const results = dispatchTools(calls, callbacks)
    const after = graph()
    if (JSON.stringify(before) === JSON.stringify(after)) return results

    // Restore the pre-turn graph while tracking is paused, then make the final graph the one
    // tracked transition. React batches these synchronous writes, so the canvas never flashes.
    useScene.getState().setScene(before.nodes, before.rootNodeIds, {
      collections: before.collections,
      materials: before.materials,
      installedPlugins: before.installedPlugins,
    })
    temporal.resume()
    useScene.getState().setScene(after.nodes, after.rootNodeIds, {
      collections: after.collections,
      materials: after.materials,
      installedPlugins: after.installedPlugins,
    })
    return results
  } finally {
    if (useScene.temporal.getState().isTracking === false) useScene.temporal.getState().resume()
  }
}

export function currentExperimentScene(): WrightScene { return scene() }
