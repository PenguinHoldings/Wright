/**
 * The Mutator (Stage 2) — dispatches typed tool calls from the Resolver into deterministic
 * edits of the Scene IR. No model in this loop, no regeneration: just state + a typed edit,
 * so nothing drifts (main.tex §3.2). Spatial references resolve through the waypoint index.
 */
import type { ItemNode, LightingPreset, Material, Vec2 } from './types'
import { useScene } from './store'
import { useSceneHistory } from './history'
import { buildWaypoints, resolveWall, resolveRegion, resolveAnchor, queryRegion, type WallRelation } from './waypoints'
import { resolveAgainst, type Alignment } from './placement'
import { findFreePosition, zoneForPoint } from './collision'
import { getMeasuredFootprint } from './asset-metrics'
import { resolveItemRef } from './item-ref'
import { getAsset } from './asset-catalog'
import { useStyleProfile } from '../studio/style-profile'
import { useEditMemory } from './edit-memory'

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
          const mat = a.material_spec as Material
          s.setWallMaterial(wallId, mat)
          useEditMemory.getState().record({ kind: 'wall_material', wall: wallId, material: mat?.name })
          results.push({ tool: call.name, ok: true, detail: `${label} → ${mat?.name}` })
          break
        }
        case 'set_floor_material': {
          const zoneId = resolveRegion(reg, String(a.zone_waypoint))
          if (!zoneId) { results.push({ tool: call.name, ok: false, error: `unknown region waypoint: ${a.zone_waypoint}` }); break }
          const mat = a.material_spec as Material
          s.setZoneFloor(zoneId, mat)
          useEditMemory.getState().record({ kind: 'floor_material', region: String(a.zone_waypoint), material: mat?.name })
          results.push({ tool: call.name, ok: true, detail: `${a.zone_waypoint} → ${mat?.name}` })
          break
        }
        case 'place_object': {
          const asset = getAsset(String(a.asset_key))
          const dims = asset?.dimensions ?? { width: 1, depth: 1, height: 1 }

          // Constraint path: object aligned to a surface (back-flush, clamped to fit).
          // Falls through to anchor path if the surface waypoint is unknown.
          let position: Vec2 | null = null
          let rotation: number | null = null
          let placementLabel = ''

          if (typeof a.against === 'string') {
            const pose = resolveAgainst(reg, { width: dims.width, depth: dims.depth }, {
              against: String(a.against),
              align: (a.align as Alignment | undefined) ?? 'center',
              clearance: typeof a.clearance === 'number' ? a.clearance : undefined,
            })
            if (pose) {
              position = pose.position
              rotation = pose.rotation
              const alignLabel = a.align != null ? String(a.align) : 'center'
              placementLabel = `against ${a.against} (${alignLabel})`
            } else {
              results.push({ tool: call.name, ok: false, error: `cannot place against ${a.against} (asset wider than wall, or unknown surface)` })
              break
            }
          } else if (typeof a.anchor_waypoint === 'string') {
            const anchor = resolveAnchor(reg, String(a.anchor_waypoint))
            if (!anchor) { results.push({ tool: call.name, ok: false, error: `unknown anchor: ${a.anchor_waypoint}` }); break }
            position = anchor.position
            rotation = anchor.rotation
            placementLabel = `@ ${a.anchor_waypoint}`
          } else {
            results.push({ tool: call.name, ok: false, error: 'place_object needs `against` (a surface) or `anchor_waypoint`' })
            break
          }

          // Nudge off any item already in the scene so placements don't stack. Slide along
          // the wall for wall-hugging pieces; back away along the facing direction otherwise.
          // Reads live store items so successive placements in one batch avoid each other.
          const finalRotation = typeof a.orientation === 'number' ? a.orientation : rotation!
          const surf = typeof a.against === 'string' ? reg.surfaces[String(a.against)] : undefined
          const slideDir: Vec2 = surf
            ? [surf.end[0] - surf.start[0], surf.end[1] - surf.start[1]]
            : [Math.sin((finalRotation * Math.PI) / 180), Math.cos((finalRotation * Math.PI) / 180)]
          // Prefer the GLB's measured footprint (real rendered size) over the catalog hint;
          // falls back to catalog dims for an asset not yet rendered this session.
          const measured = getMeasuredFootprint(String(a.asset_key))
          const footprint = { width: measured?.width ?? dims.width, depth: measured?.depth ?? dims.depth }
          const liveItems = useScene.getState().scene.items
          position = findFreePosition(
            liveItems,
            position!,
            footprint,
            finalRotation,
            slideDir,
            { zone: zoneForPoint(s.scene.zones, position!) },
          )

          const item: ItemNode = {
            id: `item_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            type: 'item',
            assetKey: String(a.asset_key),
            position: position!,
            rotation: finalRotation,
            dimensions: dims,
            placedBy: 'wright_ai',
          }
          s.addItem(item)
          useEditMemory.getState().record({
            kind: 'place_object',
            itemId: item.id,
            assetKey: String(a.asset_key),
            category: asset?.category ?? '',
            where: placementLabel,
          })
          results.push({ tool: call.name, ok: true, detail: `${asset?.name ?? a.asset_key} ${placementLabel}` })
          break
        }
        case 'move_object': {
          const anchor = resolveAnchor(reg, String(a.target_waypoint))
          if (!anchor) { results.push({ tool: call.name, ok: false, error: `unknown anchor: ${a.target_waypoint}` }); break }
          // Nudge off other items / out of walls, but ignore the item being moved itself.
          const moving = s.scene.items.find((it) => it.id === String(a.item_id))
          const movingFp = moving ? (getMeasuredFootprint(moving.assetKey) ?? moving.dimensions) : undefined
          const dest = moving && movingFp
            ? findFreePosition(s.scene.items, anchor.position, { width: movingFp.width, depth: movingFp.depth }, anchor.rotation, [Math.sin((anchor.rotation * Math.PI) / 180), Math.cos((anchor.rotation * Math.PI) / 180)], { ignoreId: moving.id, zone: zoneForPoint(s.scene.zones, anchor.position) })
            : anchor.position
          s.moveItem(String(a.item_id), dest, anchor.rotation)
          useEditMemory.getState().record({ kind: 'move_object', itemId: String(a.item_id), target: String(a.target_waypoint) })
          results.push({ tool: call.name, ok: true, detail: `${a.item_id} → ${a.target_waypoint}` })
          break
        }
        case 'rotate_object': {
          const ref = String(a.item_id ?? a.target ?? '').trim()
          const delta = typeof a.degrees === 'number' ? a.degrees : 90
          const target = resolveItemRef(useScene.getState().scene.items, ref)
          if (!target) { results.push({ tool: call.name, ok: false, error: `no item matches "${ref}"` }); break }
          s.rotateItem(target.id, delta)
          useEditMemory.getState().record({ kind: 'rotate_object', itemId: target.id, assetKey: target.assetKey, degrees: delta })
          results.push({ tool: call.name, ok: true, detail: `${target.assetKey} +${delta}°` })
          break
        }
        case 'delete_object': {
          const ref = String(a.item_ref ?? a.item_id ?? '').trim()
          const target = resolveItemRef(useScene.getState().scene.items, ref)
          if (!target) { results.push({ tool: call.name, ok: false, error: `no item matches "${ref}"` }); break }
          s.removeItem(target.id)
          useEditMemory.getState().record({ kind: 'delete_object', itemId: target.id, assetKey: target.assetKey })
          results.push({ tool: call.name, ok: true, detail: `removed ${target.assetKey}` })
          break
        }
        case 'swap_object': {
          const ref = String(a.item_ref ?? a.item_id ?? '').trim()
          const target = resolveItemRef(useScene.getState().scene.items, ref)
          if (!target) { results.push({ tool: call.name, ok: false, error: `no item matches "${ref}"` }); break }
          const newKey = String(a.new_asset_key)
          const newAsset = getAsset(newKey)
          if (!newAsset) { results.push({ tool: call.name, ok: false, error: `unknown asset: ${newKey}` }); break }
          const dims = newAsset.dimensions
          // Keep the pose; reflow off neighbours for the new footprint (ignoring itself).
          const fpSrc = getMeasuredFootprint(newKey) ?? dims
          const others = useScene.getState().scene.items.filter((it) => it.id !== target.id)
          const slide: Vec2 = [Math.sin((target.rotation * Math.PI) / 180), Math.cos((target.rotation * Math.PI) / 180)]
          const pos = findFreePosition(others, target.position, { width: fpSrc.width, depth: fpSrc.depth }, target.rotation, slide, { zone: zoneForPoint(s.scene.zones, target.position) })
          s.updateItem(target.id, { assetKey: newKey, dimensions: dims, position: pos })
          useEditMemory.getState().record({ kind: 'swap_object', itemId: target.id, fromAsset: target.assetKey, toAsset: newKey })
          results.push({ tool: call.name, ok: true, detail: `${target.assetKey} → ${newKey}` })
          break
        }
        case 'duplicate_object': {
          const ref = String(a.item_ref ?? a.item_id ?? '').trim()
          const src = resolveItemRef(useScene.getState().scene.items, ref)
          if (!src) { results.push({ tool: call.name, ok: false, error: `no item matches "${ref}"` }); break }
          const fpSrc = getMeasuredFootprint(src.assetKey) ?? src.dimensions
          // Place the copy beside the original, nudged off everything (incl. the original).
          const slide: Vec2 = [Math.cos((src.rotation * Math.PI) / 180), -Math.sin((src.rotation * Math.PI) / 180)]
          const seed: Vec2 = [src.position[0] + slide[0] * fpSrc.width, src.position[1] + slide[1] * fpSrc.width]
          const pos = findFreePosition(useScene.getState().scene.items, seed, { width: fpSrc.width, depth: fpSrc.depth }, src.rotation, slide, { zone: zoneForPoint(s.scene.zones, src.position) })
          const copy: ItemNode = {
            ...src,
            id: `item_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            position: pos,
          }
          s.addItem(copy)
          useEditMemory.getState().record({ kind: 'duplicate_object', itemId: copy.id, assetKey: copy.assetKey })
          results.push({ tool: call.name, ok: true, detail: `duplicated ${src.assetKey}` })
          break
        }
        case 'clear_region': {
          const zoneId = resolveRegion(reg, String(a.region ?? a.zone_waypoint))
          const zone = s.scene.zones.find((z) => z.id === zoneId)
          if (!zone) { results.push({ tool: call.name, ok: false, error: `unknown region: ${a.region ?? a.zone_waypoint}` }); break }
          const inside = s.scene.items.filter((it) => zoneForPoint([zone], it.position))
          s.removeItems(inside.map((it) => it.id))
          useEditMemory.getState().record({ kind: 'clear_region', region: String(a.region ?? a.zone_waypoint), count: inside.length })
          results.push({ tool: call.name, ok: true, detail: `cleared ${inside.length} item${inside.length === 1 ? '' : 's'} from ${zone.name}` })
          break
        }
        case 'set_lighting': {
          const preset = String(a.preset) as LightingPreset
          if (!LIGHTING.includes(preset)) { results.push({ tool: call.name, ok: false, error: `unknown preset: ${a.preset}` }); break }
          s.setLighting(preset)
          useEditMemory.getState().record({ kind: 'lighting', preset })
          results.push({ tool: call.name, ok: true, detail: preset })
          break
        }
        case 'apply_style_profile': {
          useStyleProfile.getState().setActive(String(a.profile_id))
          useEditMemory.getState().record({ kind: 'profile', profileId: String(a.profile_id) })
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
