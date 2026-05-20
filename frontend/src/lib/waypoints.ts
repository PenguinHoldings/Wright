import { useScene } from '@pascal-app/core'

export interface WallDef {
  nodeId: string
  start: [number, number]
  end: [number, number]
  direction: string
  description?: string
}

export interface RegionDef {
  nodeId: string
  bounds: [[number, number], [number, number]]  // [[minX, minY], [maxX, maxY]]
  description?: string
}

export interface AnchorDef {
  position: [number, number]
  rotation: number
  description?: string
}

export interface ViewDef {
  position: [number, number, number]
  target: [number, number, number]
  description?: string
}

export interface WaypointRegistry {
  walls: Record<string, WallDef>
  regions: Record<string, RegionDef>
  anchors: Record<string, AnchorDef>
  views: Record<string, ViewDef>
}

const EMPTY_REGISTRY: WaypointRegistry = { walls: {}, regions: {}, anchors: {}, views: {} }

export function getRegistry(): WaypointRegistry {
  const { nodes } = useScene.getState()
  for (const node of Object.values(nodes)) {
    if ((node as any).type === 'level') {
      return (node as any).metadata?.waypoints ?? EMPTY_REGISTRY
    }
  }
  return EMPTY_REGISTRY
}

/** Resolve wall:* or region:* waypoint to its Pascal node ID. */
export function resolveToNodeId(waypoint: string): string | null {
  const reg = getRegistry()
  if (waypoint.startsWith('wall:')) return reg.walls[waypoint]?.nodeId ?? null
  if (waypoint.startsWith('region:')) return reg.regions[waypoint]?.nodeId ?? null
  return null
}

/** Resolve wall:* waypoint to its geometry (start/end in metres). */
export function resolveWall(waypoint: string): WallDef | null {
  if (!waypoint.startsWith('wall:')) return null
  return getRegistry().walls[waypoint] ?? null
}

/** Resolve region:* waypoint to its bounding box. */
export function resolveRegion(waypoint: string): RegionDef | null {
  if (!waypoint.startsWith('region:')) return null
  return getRegistry().regions[waypoint] ?? null
}

/** Resolve anchor:* waypoint to floor-plan position [x, y] and rotation. */
export function resolveAnchor(waypoint: string): AnchorDef | null {
  if (!waypoint.startsWith('anchor:')) return null
  return getRegistry().anchors[waypoint] ?? null
}

/** Resolve view:* waypoint to camera position + look-at target. */
export function resolveView(waypoint: string): ViewDef | null {
  if (!waypoint.startsWith('view:')) return null
  return getRegistry().views[waypoint] ?? null
}

/** Keyword heuristic: natural-language description → waypoint name. */
export function guessWaypoint(description: string): string | null {
  const lower = description.toLowerCase()

  if (lower.includes('back') || lower.includes('north')) return 'wall:back'
  if (lower.includes('left') || lower.includes('west'))  return 'wall:left'
  if (lower.includes('right') || lower.includes('east')) return 'wall:right'
  if (lower.includes('kitchen back'))                    return 'wall:kitchen_back'

  if (lower.includes('window 1') || (lower.includes('window') && lower.includes('first'))) return 'anchor:facing_window_1'
  if (lower.includes('window 2') || (lower.includes('window') && lower.includes('second'))) return 'anchor:facing_window_2'
  if (lower.includes('window'))   return 'anchor:facing_window_1'
  if (lower.includes('center') || lower.includes('middle')) return 'anchor:center_living'
  if (lower.includes('entrance') || lower.includes('door') || lower.includes('hallway')) return 'anchor:near_entrance'
  if (lower.includes('sofa') || lower.includes('couch')) return 'anchor:opposite_sofa_1'
  if (lower.includes('kitchen'))  return 'anchor:kitchen_island'

  if (lower.includes('living'))   return 'region:living_room'
  if (lower.includes('kitchen'))  return 'region:kitchen'
  if (lower.includes('master') || lower.includes('main bedroom')) return 'region:master_bedroom'
  if (lower.includes('bathroom') || lower.includes('bath')) return 'region:bathroom'
  if (lower.includes('bedroom 2') || lower.includes('second bedroom')) return 'region:bedroom_2'
  if (lower.includes('hallway') || lower.includes('corridor')) return 'region:hallway'

  return null
}
