import type { Vec2, WrightScene } from './wright-types'

export interface SurfaceWaypoint {
  wallId: string
  start: Vec2
  end: Vec2
  center: Vec2
  normal: Vec2
  direction: string
  description: string
  adjacentContent: string[]
}
export interface RegionWaypoint { zoneId: string; bounds: [Vec2, Vec2]; description: string }
export interface AnchorWaypoint { position: Vec2; rotation: number; description: string }
export interface ViewWaypoint { position: [number, number, number]; target: [number, number, number]; description: string }
export interface WaypointRegistry {
  surfaces: Record<string, SurfaceWaypoint>
  regions: Record<string, RegionWaypoint>
  anchors: Record<string, AnchorWaypoint>
  views: Record<string, ViewWaypoint>
  focalPoints: Record<string, { position: Vec2; description: string; source: string; wallId?: string }>
}
export type WallRelation = 'opposite' | 'adjacent' | 'left_of' | 'right_of'
export interface AtSpec { ref?: string; relation?: WallRelation; relative_to?: string; align?: 'left' | 'center' | 'right' | number; position?: Vec2; rotation?: number }

const slug = (value: string) => value.toLowerCase().trim().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')
const unit = ([x, y]: Vec2): Vec2 => { const length = Math.hypot(x, y) || 1; return [x / length, y / length] }
const dot = (a: Vec2, b: Vec2) => a[0] * b[0] + a[1] * b[1]
const heading = (normal: Vec2) => ((Math.atan2(normal[0], normal[1]) * 180) / Math.PI + 360) % 360

function sceneBounds(scene: WrightScene): [Vec2, Vec2] {
  const points = scene.walls.flatMap((wall) => [wall.start, wall.end])
  if (!points.length) return [[-5, -5], [5, 5]]
  return [[Math.min(...points.map((point) => point[0])), Math.min(...points.map((point) => point[1]))], [Math.max(...points.map((point) => point[0])), Math.max(...points.map((point) => point[1]))]]
}

export function buildWaypoints(scene: WrightScene): WaypointRegistry {
  const surfaces: Record<string, SurfaceWaypoint> = {}
  const regions: Record<string, RegionWaypoint> = {}
  const anchors: Record<string, AnchorWaypoint> = {}
  const views: Record<string, ViewWaypoint> = {}
  const focalPoints: WaypointRegistry['focalPoints'] = {}
  const [min, max] = sceneBounds(scene)
  const roomCenter: Vec2 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2]

  for (const wall of scene.walls) {
    const center: Vec2 = [(wall.start[0] + wall.end[0]) / 2, (wall.start[1] + wall.end[1]) / 2]
    const along = unit([wall.end[0] - wall.start[0], wall.end[1] - wall.start[1]])
    const normals: [Vec2, Vec2] = [[-along[1], along[0]], [along[1], -along[0]]]
    const towardCenter = unit([roomCenter[0] - center[0], roomCenter[1] - center[1]])
    const normal = dot(normals[0], towardCenter) >= dot(normals[1], towardCenter) ? normals[0] : normals[1]
    const distances = { back: Math.abs(center[1] - max[1]), front: Math.abs(center[1] - min[1]), left: Math.abs(center[0] - min[0]), right: Math.abs(center[0] - max[0]) }
    const direction = Object.entries(distances).sort((left, right) => left[1] - right[1])[0]![0]
    const adjacent = scene.openings.filter((opening) => opening.wallId === wall.id).map((opening) => opening.type)
    const waypoint: SurfaceWaypoint = { wallId: wall.id, start: wall.start, end: wall.end, center, normal, direction, adjacentContent: adjacent, description: `${direction} ${wall.exterior ? 'exterior' : 'interior'} wall${wall.semantic ? ` (${wall.semantic.replaceAll('_', ' ')})` : ''}${adjacent.length ? ` with ${adjacent.join(', ')}` : ''}` }
    const genericKeys = [`wall:${wall.id}`, `wall:${direction}`]
    if (adjacent.includes('window')) genericKeys.push('wall:window_wall')
    for (const key of genericKeys) if (!surfaces[key]) surfaces[key] = waypoint
    // A semantic label is an explicit authoring decision and must win over a
    // generic label inferred earlier from an opening on another wall.
    if (wall.semantic) surfaces[`wall:${slug(wall.semantic)}`] = waypoint
    anchors[`anchor:against_${slug(wall.semantic ?? direction)}`] = { position: [center[0] + normal[0] * 0.65, center[1] + normal[1] * 0.65], rotation: heading(normal), description: `against ${wall.semantic ?? direction} wall` }
  }

  for (const zone of scene.zones) {
    const xs = zone.polygon.map((point) => point[0]), ys = zone.polygon.map((point) => point[1])
    const bounds: [Vec2, Vec2] = [[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]]
    const center: Vec2 = [(bounds[0][0] + bounds[1][0]) / 2, (bounds[0][1] + bounds[1][1]) / 2]
    const waypoint = { zoneId: zone.id, bounds, description: `${zone.name}, ${zone.category}, ${((bounds[1][0] - bounds[0][0]) * (bounds[1][1] - bounds[0][1])).toFixed(1)} m² bounds` }
    for (const key of [`region:${zone.id}`, `region:${slug(zone.name)}`, `region:${slug(zone.category)}`]) if (!regions[key]) regions[key] = waypoint
    anchors[`anchor:center_${slug(zone.category)}`] = { position: center, rotation: 180, description: `center of ${zone.name}` }
    const corners: Vec2[] = [[bounds[0][0] + 0.45, bounds[0][1] + 0.45], [bounds[1][0] - 0.45, bounds[0][1] + 0.45], [bounds[1][0] - 0.45, bounds[1][1] - 0.45], [bounds[0][0] + 0.45, bounds[1][1] - 0.45]]
    corners.forEach((position, index) => { anchors[`anchor:corner_${slug(zone.category)}_${index + 1}`] = { position, rotation: heading(unit([center[0] - position[0], center[1] - position[1]])), description: `${zone.name} corner ${index + 1}` } })
  }

  views['view:hero_3q'] = { position: [min[0] - 2, 2.2, -(min[1] - 2)], target: [roomCenter[0], 1.2, -roomCenter[1]], description: 'three-quarter apartment view' }
  views['view:plan'] = { position: [roomCenter[0], Math.max(max[0] - min[0], max[1] - min[1]) + 4, -roomCenter[1]], target: [roomCenter[0], 0, -roomCenter[1]], description: 'top-down plan view' }
  return { surfaces, regions, anchors, views, focalPoints }
}

export function resolveRegion(registry: WaypointRegistry, name: string): string | null {
  return registry.regions[name]?.zoneId ?? registry.regions[`region:${slug(name.replace(/^region:/, ''))}`]?.zoneId ?? null
}
export function resolveAnchor(registry: WaypointRegistry, name: string): AnchorWaypoint | null { return registry.anchors[name] ?? null }
export function resolveWall(registry: WaypointRegistry, ref: { name?: string; relation?: WallRelation; relativeTo?: string }): string | null {
  if (ref.name && registry.surfaces[ref.name]) return registry.surfaces[ref.name]!.wallId
  if (ref.name && registry.surfaces[`wall:${slug(ref.name.replace(/^wall:/, ''))}`]) return registry.surfaces[`wall:${slug(ref.name.replace(/^wall:/, ''))}`]!.wallId
  if (!ref.relation || !ref.relativeTo) return null
  const base = registry.surfaces[ref.relativeTo]
  if (!base) return null
  const unique = [...new Map(Object.values(registry.surfaces).map((surface) => [surface.wallId, surface])).values()].filter((surface) => surface.wallId !== base.wallId)
  const cross = (surface: SurfaceWaypoint) => base.normal[0] * surface.normal[1] - base.normal[1] * surface.normal[0]
  const score = (surface: SurfaceWaypoint) => dot(base.normal, surface.normal)
  const candidates = ref.relation === 'opposite' ? unique.sort((a, b) => score(a) - score(b))
    : ref.relation === 'adjacent' ? unique.sort((a, b) => Math.abs(score(a)) - Math.abs(score(b)))
    : ref.relation === 'left_of' ? unique.filter((surface) => cross(surface) > 0).sort((a, b) => Math.abs(score(a)) - Math.abs(score(b)))
    : unique.filter((surface) => cross(surface) < 0).sort((a, b) => Math.abs(score(a)) - Math.abs(score(b)))
  return candidates[0]?.wallId ?? null
}
export function queryRegion(registry: WaypointRegistry, description: string): string | null {
  const needle = slug(description)
  return Object.keys(registry.regions).find((key) => slug(`${key} ${registry.regions[key]!.description}`).includes(needle)) ?? null
}

export function resolveAgainst(registry: WaypointRegistry, footprint: { width: number; depth: number }, constraint: { against: string; align?: 'left' | 'center' | 'right' | number; clearance?: number }): { position: Vec2; rotation: number } | null {
  const wall = registry.surfaces[constraint.against]
  if (!wall) return null
  const dx = wall.end[0] - wall.start[0], dy = wall.end[1] - wall.start[1]
  const length = Math.hypot(dx, dy)
  if (length < footprint.width + 0.12) return null
  const raw = typeof constraint.align === 'number' ? constraint.align : constraint.align === 'left' ? 0.15 : constraint.align === 'right' ? 0.85 : 0.5
  const half = footprint.width / (2 * length)
  const t = Math.max(half, Math.min(1 - half, raw))
  const offset = 0.075 + footprint.depth / 2 + (constraint.clearance ?? 0.05)
  return { position: [wall.start[0] + dx * t + wall.normal[0] * offset, wall.start[1] + dy * t + wall.normal[1] * offset], rotation: heading(wall.normal) }
}

export function resolveAt(registry: WaypointRegistry, footprint: { width: number; depth: number }, at: string | AtSpec): { pose: { position: Vec2; rotation: number }; label: string } | { error: string } {
  const spec = typeof at === 'string' ? { ref: at } : at
  if (spec.position) return { pose: { position: spec.position, rotation: spec.rotation ?? 0 }, label: 'by hand' }
  const ref = spec.ref ?? ''
  if (spec.relation && (spec.relative_to || ref.startsWith('wall:'))) {
    const wallId = resolveWall(registry, { relation: spec.relation, relativeTo: spec.relative_to ?? ref })
    const key = Object.keys(registry.surfaces).find((name) => registry.surfaces[name]!.wallId === wallId)
    const pose = key ? resolveAgainst(registry, footprint, { against: key, align: spec.align }) : null
    return pose ? { pose, label: `${spec.relation} ${spec.relative_to ?? ref}` } : { error: 'relational wall could not fit this item' }
  }
  if (ref.startsWith('wall:')) {
    const pose = resolveAgainst(registry, footprint, { against: ref, align: spec.align })
    return pose ? { pose, label: `against ${ref}` } : { error: `${ref} is unknown or too narrow` }
  }
  if (ref.startsWith('anchor:')) return registry.anchors[ref] ? { pose: registry.anchors[ref]!, label: ref } : { error: `unknown anchor ${ref}` }
  if (ref.startsWith('region:')) {
    const region = registry.regions[ref]
    if (!region) return { error: `unknown region ${ref}` }
    return { pose: { position: [(region.bounds[0][0] + region.bounds[1][0]) / 2, (region.bounds[0][1] + region.bounds[1][1]) / 2], rotation: 180 }, label: `center of ${ref}` }
  }
  return { error: `could not understand placement target '${ref}'` }
}
