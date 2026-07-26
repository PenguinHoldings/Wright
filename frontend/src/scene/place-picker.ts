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
import { useScene } from './store'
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
  arm: (armed) => set({ armed }),
  setRotation: (rotation) => set({ rotation: ((rotation % 360) + 360) % 360 }),
}))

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
 * The current furniture layout as TypeScript, ready to paste into demo-template.ts.
 *
 * Hand-composing a room and then losing it to a Reset is the failure mode this avoids: once
 * a layout is worth keeping it should live in the repo as the demo's starting state, not in
 * one browser's localStorage.
 */
export function exportItemsAsCode(): string {
  const items = useScene.getState().scene.items
  const lines = items.map((i) => {
    const d = i.dimensions
    return (
      `  { id: '${i.id}', type: 'item', assetKey: '${i.assetKey}', ` +
      `position: [${i.position[0].toFixed(2)}, ${i.position[1].toFixed(2)}], ` +
      `rotation: ${Math.round(i.rotation)}, ` +
      `dimensions: { width: ${d.width}, depth: ${d.depth}, height: ${d.height} } },`
    )
  })
  return `// ${items.length} items — exported from the asset picker\nitems: [\n${lines.join('\n')}\n],\n`
}
