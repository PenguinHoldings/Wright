/**
 * Mutator — frontend tool dispatcher.
 *
 * Each function here corresponds to one LLM tool. It:
 *  1. Dereferences waypoints → concrete node IDs / positions
 *  2. Mutates the Pascal scene via useScene
 *  3. Appends a temporal checkpoint to useSceneHistory
 *
 * The ChatPanel calls dispatch() with the tool_calls array from /api/chat.
 */

import { useScene } from '@pascal-app/core'
import { resolveToNodeId, resolveAnchor } from './waypoints'
import { useSceneHistory } from './scene-history'
import { useStyleProfile } from './style-profile'
import { getAsset } from './asset-catalog'

export interface ToolCall {
  name: string
  arguments: Record<string, any>
}

export interface DispatchResult {
  ok: boolean
  error?: string
  renderTriggered?: boolean
  renderViewWaypoint?: string
  stateRestored?: boolean
  stateSaved?: string
}

/** Dispatch an array of tool calls from the Resolver, in order. */
export async function dispatch(
  toolCalls: ToolCall[],
  onRender?: (viewWaypoint?: string) => void,
  onStateChange?: () => void,
): Promise<DispatchResult[]> {
  const results: DispatchResult[] = []
  for (const tc of toolCalls) {
    results.push(await dispatchOne(tc, onRender, onStateChange))
  }
  return results
}

async function dispatchOne(
  tc: ToolCall,
  onRender?: (viewWaypoint?: string) => void,
  onStateChange?: () => void,
): Promise<DispatchResult> {
  const args = tc.arguments
  try {
    switch (tc.name) {
      case 'list_scene':
        return { ok: true }

      case 'query_region':
        return { ok: true }

      case 'set_wall_material': {
        const nodeId = resolveToNodeId(args.wall_waypoint)
        if (!nodeId) return { ok: false, error: `Unknown waypoint: ${args.wall_waypoint}` }
        const { updateNode } = useScene.getState()
        updateNode(nodeId, (node: any) => ({
          ...node,
          metadata: {
            ...node.metadata,
            material: args.material_spec,
          },
        }))
        useSceneHistory.getState().checkpoint()
        onStateChange?.()
        return { ok: true }
      }

      case 'set_floor_material': {
        const nodeId = resolveToNodeId(args.zone_waypoint)
        if (!nodeId) return { ok: false, error: `Unknown waypoint: ${args.zone_waypoint}` }
        const { updateNode } = useScene.getState()
        updateNode(nodeId, (node: any) => ({
          ...node,
          metadata: {
            ...node.metadata,
            floor_material: args.material_spec,
          },
          color: args.material_spec.color,
        }))
        useSceneHistory.getState().checkpoint()
        onStateChange?.()
        return { ok: true }
      }

      case 'place_object': {
        const anchor = resolveAnchor(args.anchor_waypoint)
        if (!anchor) return { ok: false, error: `Unknown anchor: ${args.anchor_waypoint}` }
        const asset = getAsset(args.asset_key)

        const scene = useScene.getState()
        // Find the level node to attach to
        const levelId = Object.values(scene.nodes).find((n: any) => n.type === 'level')?.id
        if (!levelId) return { ok: false, error: 'No level found in scene' }

        const itemId = `item_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
        const orientation = args.orientation ?? anchor.rotation

        const newNode: any = {
          object: 'node',
          id: itemId,
          type: 'item',
          parentId: levelId,
          visible: true,
          metadata: {
            asset_key: args.asset_key,
            anchor_waypoint: args.anchor_waypoint,
            placed_by: 'wright_ai',
          },
          asset: { src: asset?.glb_url ?? '' },
          position: [anchor.position[0], 0, anchor.position[1]],
          rotation: [0, (orientation * Math.PI) / 180, 0],
          scale: [1, 1, 1],
        }

        scene.setScene(
          { ...scene.nodes, [itemId]: newNode },
          scene.rootNodeIds,
        )
        useSceneHistory.getState().checkpoint()
        onStateChange?.()
        return { ok: true }
      }

      case 'move_object': {
        const anchor = resolveAnchor(args.target_waypoint)
        if (!anchor) return { ok: false, error: `Unknown anchor: ${args.target_waypoint}` }
        const { updateNode } = useScene.getState()
        updateNode(args.item_id, (node: any) => ({
          ...node,
          position: [anchor.position[0], 0, anchor.position[1]],
          metadata: { ...node.metadata, anchor_waypoint: args.target_waypoint },
        }))
        useSceneHistory.getState().checkpoint()
        onStateChange?.()
        return { ok: true }
      }

      case 'set_lighting': {
        const scene = useScene.getState()
        const levelNode = Object.values(scene.nodes).find((n: any) => n.type === 'level')
        if (levelNode) {
          const { updateNode } = scene
          updateNode((levelNode as any).id, (node: any) => ({
            ...node,
            metadata: { ...node.metadata, lighting: args.preset },
          }))
        }
        useSceneHistory.getState().checkpoint()
        onStateChange?.()
        return { ok: true }
      }

      case 'apply_style_profile': {
        useStyleProfile.getState().setActive(args.profile_id)
        useSceneHistory.getState().checkpoint()
        onStateChange?.()
        return { ok: true }
      }

      case 'save_state': {
        useSceneHistory.getState().save(args.name)
        return { ok: true, stateSaved: args.name }
      }

      case 'restore_state': {
        const ok = useSceneHistory.getState().restore(args.name)
        if (!ok) return { ok: false, error: `State "${args.name}" not found` }
        onStateChange?.()
        return { ok: true, stateRestored: true }
      }

      case 'render_view': {
        onRender?.(args.view_waypoint)
        return { ok: true, renderTriggered: true, renderViewWaypoint: args.view_waypoint }
      }

      default:
        return { ok: false, error: `Unknown tool: ${tc.name}` }
    }
  } catch (err: any) {
    return { ok: false, error: err?.message ?? String(err) }
  }
}
