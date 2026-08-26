/**
 * KitchenActions (pillar C) — shown inside MaterialPicker when a kitchen floor is selected.
 * "Lay out kitchen" materializes the baked run into real, editable cabinet items; quick-add
 * chips drop appliances/island you then move with the gizmo. Everything is a normal item, so
 * it moves, swaps, deletes and prices like the rest of the design.
 */
import { useScene } from '../scene/store'
import { useUndoStack } from '../scene/undo-stack'
import { getAsset } from '../scene/asset-catalog'
import { isCabinetItem } from '../scene/kitchen-assets'
import { kitchenItemsFromRun, zoneHasCabinets, pointInPolygon } from '../scene/kitchen-layout'
import type { ItemNode, Vec2 } from '../scene/types'

const QUICK_ADD: { key: string; label: string }[] = [
  { key: 'appliance.fridge', label: 'Fridge' },
  { key: 'appliance.cooker', label: 'Cooker' },
  { key: 'appliance.dishwasher', label: 'Dishwasher' },
  { key: 'cabinet.island', label: 'Island' },
  { key: 'cabinet.tall', label: 'Tall unit' },
]

export default function KitchenActions({ zoneId }: { zoneId: string }) {
  const scene = useScene((s) => s.scene)
  const zone = scene.zones.find((z) => z.id === zoneId)
  if (!zone || zone.category !== 'kitchen') return null

  const hasCabinets = zoneHasCabinets(scene, zone)
  const withUndo = (fn: () => void) => {
    useUndoStack.getState().begin()
    fn()
    useUndoStack.getState().commit()
  }

  const centroid = (): Vec2 => {
    const xs = zone.polygon.map((p) => p[0])
    const ys = zone.polygon.map((p) => p[1])
    return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]
  }

  const layout = () =>
    withUndo(() => {
      const s = useScene.getState()
      const z = s.scene.zones.find((zz) => zz.id === zoneId)
      if (!z) return
      const existing = s.scene.items.filter((it) => isCabinetItem(it.assetKey) && pointInPolygon(it.position, z.polygon))
      if (existing.length) s.removeItems(existing.map((it) => it.id))
      for (const it of kitchenItemsFromRun(z, s.scene.walls, s.scene.openings)) s.addItem(it)
    })

  const clearCabinets = () =>
    withUndo(() => {
      const s = useScene.getState()
      const z = s.scene.zones.find((zz) => zz.id === zoneId)!
      const drop = s.scene.items.filter((it) => isCabinetItem(it.assetKey) && pointInPolygon(it.position, z.polygon))
      if (drop.length) s.removeItems(drop.map((it) => it.id))
    })

  const quickAdd = (key: string) =>
    withUndo(() => {
      const asset = getAsset(key)
      if (!asset) return
      const [cx, cy] = centroid()
      // A small spread so successive adds don't stack exactly.
      const jitter = (Math.random() - 0.5) * 0.6
      const item: ItemNode = {
        id: `kit_${key.split('.')[1]}_${Date.now().toString(36)}`,
        type: 'item',
        assetKey: key,
        position: [cx + jitter, cy + jitter],
        rotation: 0,
        dimensions: asset.dimensions,
        placedBy: 'user',
      }
      useScene.getState().addItem(item)
    })

  const canLayout = kitchenItemsFromRun(zone, scene.walls, scene.openings).length > 0

  return (
    <div className="mt-3 border-t border-hairline pt-3">
      <span className="mb-2 block text-[12px] font-medium text-ink-soft">Kitchen</span>

      <div className="mb-2 flex gap-1.5">
        <button
          onClick={layout}
          disabled={!canLayout}
          title={canLayout ? 'Place editable cabinets along the best wall' : 'No wall here has a long enough clear run'}
          className="flex-1 rounded-md bg-ink px-2 py-1.5 text-[11.5px] text-white transition-opacity hover:opacity-85 disabled:cursor-not-allowed disabled:bg-inset disabled:text-mute"
        >
          {hasCabinets ? 'Re-lay out cabinets' : 'Lay out kitchen'}
        </button>
        {hasCabinets && (
          <button
            onClick={clearCabinets}
            title="Remove the cabinets (back to the default run)"
            className="rounded-md border border-line px-2.5 py-1.5 text-[11.5px] text-ink-soft transition-colors hover:border-brass hover:text-ink"
          >
            Clear
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-1.5">
        {QUICK_ADD.map((q) => (
          <button
            key={q.key}
            onClick={() => quickAdd(q.key)}
            className="rounded-md border border-line bg-panel px-2 py-1 text-[11px] text-ink-soft transition-colors hover:border-brass hover:text-ink"
          >
            + {q.label}
          </button>
        ))}
      </div>
      <p className="mt-2 text-[11px] leading-relaxed text-mute">
        Added pieces drop in the middle — drag them into place, or ask Wright to arrange them.
      </p>
    </div>
  )
}
