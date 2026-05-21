/**
 * The Mutator (Stage 2) — dispatches typed tool calls from the Resolver into deterministic
 * edits of the Scene IR. No model in this loop, no regeneration: just state + a typed edit,
 * so nothing drifts (main.tex §3.2). Spatial references resolve through the waypoint index.
 */
import type { ItemNode, LightingPreset, Material } from './types'
import { useScene } from './store'
import { useSceneHistory } from './history'
import { buildWaypoints, resolveWall, resolveRegion, resolveAnchor, queryRegion, type WallRelation } from './waypoints'
import { getAsset } from './asset-catalog'
import { useStyleProfile } from '../studio/style-profile'

export interface ToolCall {
  name: string
  arguments: Record<string, unknown>
}

export interface DispatchResult {
  tool: string
  ok: boolean
  detail?: string
  error?: string
  renderViewWaypoint?: string | null
}

const LIGHTING: LightingPreset[] = ['golden_hour', 'midday', 'evening', 'soft_diffuse']

/** Apply tool calls in order. `onRender` fires when a render_view tool is dispatched. */
export function dispatch(calls: ToolCall[], onRender?: (viewWaypoint?: string | null) => void): DispatchResult[] {
  const reg = buildWaypoints(useScene.getState().scene)
  const s = useScene.getState()
  const results: DispatchResult[] = []

  for (const call of calls) {
    const a = call.arguments ?? {}
    try {
      switch (call.name) {
        case 'set_wall_material': {
          const relation = a.relation ? (String(a.relation) as WallRelation) : undefined
          const relativeTo = a.relative_to ? String(a.relative_to) : undefined
          const ref = relation && relativeTo ? { relation, relativeTo } : { name: String(a.wall_waypoint) }
          const wallId = resolveWall(reg, ref)
          const label = relation ? `${relation} ${relativeTo}` : String(a.wall_waypoint)
          if (!wallId) { results.push({ tool: call.name, ok: false, error: `could not resolve wall: ${label}` }); break }
          s.setWallMaterial(wallId, a.material_spec as Material)
          results.push({ tool: call.name, ok: true, detail: `${label} → ${(a.material_spec as Material)?.name}` })
          break
        }
        case 'set_floor_material': {
          const zoneId = resolveRegion(reg, String(a.zone_waypoint))
          if (!zoneId) { results.push({ tool: call.name, ok: false, error: `unknown region waypoint: ${a.zone_waypoint}` }); break }
          s.setZoneFloor(zoneId, a.material_spec as Material)
          results.push({ tool: call.name, ok: true, detail: `${a.zone_waypoint} → ${(a.material_spec as Material)?.name}` })
          break
        }
        case 'place_object': {
          const anchor = resolveAnchor(reg, String(a.anchor_waypoint))
          if (!anchor) { results.push({ tool: call.name, ok: false, error: `unknown anchor: ${a.anchor_waypoint}` }); break }
          const asset = getAsset(String(a.asset_key))
          const item: ItemNode = {
            id: `item_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            type: 'item',
            assetKey: String(a.asset_key),
            position: anchor.position,
            rotation: typeof a.orientation === 'number' ? a.orientation : anchor.rotation,
            dimensions: asset?.dimensions ?? { width: 1, depth: 1, height: 1 },
            placedBy: 'wright_ai',
          }
          s.addItem(item)
          results.push({ tool: call.name, ok: true, detail: `${asset?.name ?? a.asset_key} @ ${a.anchor_waypoint}` })
          break
        }
        case 'move_object': {
          const anchor = resolveAnchor(reg, String(a.target_waypoint))
          if (!anchor) { results.push({ tool: call.name, ok: false, error: `unknown anchor: ${a.target_waypoint}` }); break }
          s.moveItem(String(a.item_id), anchor.position, anchor.rotation)
          results.push({ tool: call.name, ok: true, detail: `${a.item_id} → ${a.target_waypoint}` })
          break
        }
        case 'set_lighting': {
          const preset = String(a.preset) as LightingPreset
          if (!LIGHTING.includes(preset)) { results.push({ tool: call.name, ok: false, error: `unknown preset: ${a.preset}` }); break }
          s.setLighting(preset)
          results.push({ tool: call.name, ok: true, detail: preset })
          break
        }
        case 'apply_style_profile': {
          useStyleProfile.getState().setActive(String(a.profile_id))
          results.push({ tool: call.name, ok: true, detail: String(a.profile_id) })
          break
        }
        case 'save_state': {
          useSceneHistory.getState().save(String(a.name))
          results.push({ tool: call.name, ok: true, detail: `saved "${a.name}"` })
          break
        }
        case 'restore_state': {
          const ok = useSceneHistory.getState().restore(String(a.name))
          results.push({ tool: call.name, ok, detail: ok ? `restored "${a.name}"` : undefined, error: ok ? undefined : `no saved state "${a.name}"` })
          break
        }
        case 'render_view': {
          const vw = (a.view_waypoint as string) ?? null
          onRender?.(vw)
          results.push({ tool: call.name, ok: true, detail: vw ?? 'current view', renderViewWaypoint: vw })
          break
        }
        case 'query_region': {
          const match = queryRegion(reg, String(a.description))
          results.push({ tool: call.name, ok: !!match, detail: match ?? undefined, error: match ? undefined : 'no match' })
          break
        }
        case 'list_scene':
          results.push({ tool: call.name, ok: true })
          break
        default:
          results.push({ tool: call.name, ok: false, error: `unknown tool: ${call.name}` })
      }
    } catch (err) {
      results.push({ tool: call.name, ok: false, error: err instanceof Error ? err.message : String(err) })
    }
  }
  return results
}
