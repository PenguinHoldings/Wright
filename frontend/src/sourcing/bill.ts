/**
 * Bill — the one place the project's running total is computed. Subscribes to the live
 * scene (W4.3): any item/material change reprices finishes (measured quantities) and
 * furniture (best buyable match per placed item), so the Shop button can carry an ambient
 * total and the drawer/spec-sheet totals can never disagree with it.
 */
import { useMemo, useState, useEffect } from 'react'
import { useScene } from '../scene/store'
import { getAsset } from '../scene/asset-catalog'
import type { ItemNode } from '../scene/types'
import { finishLines, type FinishLine } from './quantities'
import { loadFinishes, finishesReady, priceLine, linesTotal, type Grade, type PricedLine } from './finishes'
import { allocateBudget, type Allocation } from './allocator'
import { useShopDrawer } from './shop-drawer-store'

/**
 * One furniture line, priced EXACTLY (pillar B): the price comes from the real product bound to
 * the item, else from the asset when the asset itself IS a real product (batch-generated), else
 * it is honestly unpriced — never a fuzzy guess. `unpriced` items carry a real price the moment
 * the user picks a product for them.
 */
export interface FurnitureLine {
  item: ItemNode
  name: string
  /** Exact EGP amount, or null when nothing buyable is bound yet. */
  price: number | null
  /** The bound product's page, when there is one. */
  productUrl?: string
  retailer?: string
  /** True when no real product is bound and the asset carries no price — needs a pick. */
  unpriced: boolean
}

/** Resolve a single item's exact price + commerce facts. No network, no guessing. */
export function priceItem(item: ItemNode): FurnitureLine {
  const asset = getAsset(item.assetKey)
  const bound = item.product
  const price = bound?.price_egp ?? asset?.price_egp ?? null
  const name = bound?.title ?? asset?.name ?? item.assetKey
  const productUrl = bound?.url ?? asset?.product_url
  const retailer = bound?.retailer ?? asset?.retailer
  return { item, name, price, productUrl, retailer, unpriced: price == null }
}

export interface Bill {
  finishes: PricedLine[]
  finishesTotal: number
  furniture: FurnitureLine[]
  furnitureTotal: number
  total: number
  /** True when any line is an estimate, unpriced, or still resolving — render with a ~. */
  approx: boolean
  /** Present when a target budget is set — the grade mix fitted to it. When active, `finishes`
   *  are priced per the allocated (per-line) grade, not the uniform grade switch. */
  allocation?: Allocation
}

/** Price the scene's finishes. With a target budget, run the allocator (per-line grade fit);
 *  otherwise price every line at the uniform grade. Shared by the live hook and the snapshot
 *  so the ambient total, the drawer, and the resolver's bill figure never disagree. */
function priceFinishes(
  scene: Parameters<typeof finishLines>[0],
  grade: Grade,
  furnitureTotal: number,
  targetBudget: number | null,
): { finishes: PricedLine[]; allocation?: Allocation } {
  const lines = finishLines(scene)
  if (targetBudget && targetBudget > 0) {
    const allocation = allocateBudget(lines, (l: FinishLine, g) => priceLine(l, g).cost ?? null, furnitureTotal, targetBudget)
    const byMaterial = new Map(allocation.lines.map((a) => [`${a.line.surfaces}:${a.line.material}`, a.grade]))
    const finishes = lines.map((l) => priceLine(l, byMaterial.get(`${l.surfaces}:${l.material}`) ?? grade))
    return { finishes, allocation }
  }
  return { finishes: lines.map((l) => priceLine(l, grade)) }
}

/** Non-reactive total — same math as useBill, read straight off the stores. Used by the
 *  chat's checkpoint cards to compute a before/after delta around a turn's mutations. */
export function billTotalSnapshot(): number {
  const scene = useScene.getState().scene
  const grade = useShopDrawer.getState().grade
  const targetBudget = useShopDrawer.getState().targetBudget
  const furnitureTotal = scene.items.reduce((sum, it) => sum + (priceItem(it).price ?? 0), 0)
  const finishesTotal = linesTotal(priceFinishes(scene, grade, furnitureTotal, targetBudget).finishes)
  return finishesTotal + furnitureTotal
}

/** The live bill. Recomputes on any scene mutation or grade switch — no network, exact by build. */
export function useBill(): Bill {
  const scene = useScene((s) => s.scene)
  const grade = useShopDrawer((s) => s.grade)
  const targetBudget = useShopDrawer((s) => s.targetBudget)
  // The finishes price catalog lands async once; this state invalidates the memo when it does.
  const [catalogReady, setCatalogReady] = useState(finishesReady())
  useEffect(() => { loadFinishes().then(() => setCatalogReady(finishesReady())) }, [])

  return useMemo(() => {
    const furniture: FurnitureLine[] = scene.items.map(priceItem)
    const furnitureTotal = furniture.reduce((sum, f) => sum + (f.price ?? 0), 0)

    // Finishes price against the budget allocation when a target is set, else the uniform grade.
    const { finishes, allocation } = priceFinishes(scene, grade, furnitureTotal, targetBudget)
    const finishesTotal = linesTotal(finishes)

    // Approximate only when something is genuinely not exact: a finish estimate, or a piece with
    // no product bound yet. A bound/known price is never approximate.
    const approx =
      finishes.some((l) => l.estimate || l.cost == null) ||
      furniture.some((f) => f.unpriced)

    return { finishes, finishesTotal, furniture, furnitureTotal, total: finishesTotal + furnitureTotal, approx, allocation }
    // catalogReady isn't read directly but must invalidate the memo so prices appear once the
    // async finish catalog lands.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, grade, targetBudget, catalogReady])
}
