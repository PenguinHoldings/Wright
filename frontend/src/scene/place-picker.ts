/**
 * Manual placement — arm an asset in the picker, then click the floor to drop it there.
 *
 * This is the curation surface: the scheme compiler composes a room to a rule, and this is
 * how a human overrides it when they want a specific piece in a specific spot. Placements
 * land in the ordinary scene store, so they persist, undo, gizmo-drag and export exactly
 * like anything the resolver placed — the scene IR does not distinguish who put an item
 * there, which is precisely why hand-curation and agent placement can share one room.
 */
import { create } from 'zustand'
import { useGLTF } from '@react-three/drei'
import { useScene } from './store'
import { zoneNodeForPoint } from './collision'
import { useSelection } from './selection'
import { useUndoStack } from './undo-stack'
import { getAsset } from './asset-catalog'
import type { ItemNode, Vec2 } from './types'

interface PlacePickerState {
  /** Asset key waiting for a click on the floor, or null when the picker is idle. */
  armed: string | null
  /** Yaw applied to the next drop, degrees. Rotating before placing beats placing then rotating. */
  rotation: number
  arm: (assetKey: string | null) => void
  setRotation: (deg: number) => void
}

export const usePlacePicker = create<PlacePickerState>((set) => ({
  armed: null,
  rotation: 0,
  arm: (armed) => {
    // Start fetching the mesh the instant it is armed, not when the floor is clicked. The
    // GLB is the whole latency budget — several MB over the network, then decode — and doing
    // it after the click means every placement stalls with nothing on screen. Arming happens
    // seconds earlier, and by the time the click lands the mesh is usually already warm.
    if (armed) preloadAsset(armed)
    set({ armed })
  },
  setRotation: (rotation) => set({ rotation: ((rotation % 360) + 360) % 360 }),
}))

/** Warm drei's GLTF cache for an asset. Safe to call repeatedly — the cache dedupes, so
 *  hovering a row and then arming it costs one fetch, not two. */
export function preloadAsset(assetKey: string): void {
  const url = getAsset(assetKey)?.glb_url
  if (!url) return
  try {
    useGLTF.preload(url)
  } catch {
    /* a preload failure is never worth breaking placement over — the real load will retry */
  }
}

/** Delete a placed item. Undoable like any other edit, and clears the selection if it was
 *  the selected one, so the gizmo never points at something that no longer exists. */
export function deleteItem(itemId: string): void {
  useUndoStack.getState().begin()
  useScene.getState().removeItem(itemId)
  useUndoStack.getState().commit()
  const sel = useSelection.getState().selection
  if (sel?.kind === 'item' && sel.id === itemId) useSelection.getState().clear()
}

/**
 * Drop the armed asset at a scene-space point. Returns the new item, or null if nothing was
 * armed or the asset is unknown.
 *
 * Deliberately NOT collision-checked: this is a human saying "put it exactly there". The
 * agent's placement path checks fit because it is guessing; a person pointing at a spot is
 * not guessing, and silently nudging their piece somewhere else would make the tool useless
 * for composing a shot.
 */
export function dropArmedAt(point: Vec2): ItemNode | null {
  const { armed, rotation } = usePlacePicker.getState()
  if (!armed) return null
  const asset = getAsset(armed)
  if (!asset) return null

  useUndoStack.getState().begin()
  const item: ItemNode = {
    id: `item_${crypto.randomUUID().slice(0, 8)}`,
    type: 'item',
    assetKey: armed,
    position: point,
    rotation,
    dimensions: { ...asset.dimensions },
  }
  useScene.getState().addItem(item)
  useUndoStack.getState().commit()
  // Select what was just placed so the gizmo is immediately on it — the usual next action
  // is a nudge or a turn, and requiring a click to select first is a wasted step.
  useSelection.getState().select({ kind: 'item', id: item.id })
  return item
}

/**
 * The current layout as a CURATED block, grouped by room, ready to paste into
 * curated-layout.ts. Emitting the exact shape the consumer wants makes art-directing a room
 * copy-paste-done, rather than a hand-transcription step where coordinates get fat-fingered.
 *
 * Items that fall outside every zone are listed commented-out rather than dropped, so a
 * piece nudged off the floorplate is visible instead of silently missing from the export.
 */
export function exportItemsAsCode(): string {
  const scene = useScene.getState().scene
  const byZone = new Map<string, string[]>()

  for (const i of scene.items) {
    const key = zoneNodeForPoint(scene.zones, i.position)?.id ?? '__outside__'
    const line =
      `    { assetKey: '${i.assetKey}', ` +
      `position: [${i.position[0].toFixed(2)}, ${i.position[1].toFixed(2)}], ` +
      `rotation: ${Math.round(i.rotation)} },`
    const list = byZone.get(key)
    if (list) list.push(line)
    else byZone.set(key, [line])
  }

  const blocks: string[] = []
  // Iterate the scene's zones rather than the map, so rooms come out in plan order.
  for (const zone of scene.zones) {
    const lines = byZone.get(zone.id)
    if (!lines?.length) continue
    const n = lines.length
    blocks.push(
      `  // ${zone.name} — ${n} piece${n === 1 ? '' : 's'}\n  ${zone.id}: [\n${lines.join('\n')}\n  ],`,
    )
  }

  const orphans = byZone.get('__outside__')
  if (orphans?.length) {
    blocks.push(
      `  // WARNING: ${orphans.length} item(s) outside every room — reposition or delete:\n` +
        orphans.map((l) => `  // ${l.trim()}`).join('\n'),
    )
  }

  const header = '// Exported from the asset picker — paste into CURATED in scene/curated-layout.ts'
  return `${header}\n${blocks.join('\n')}\n`
}

